import { ALL_RULE_IDS, compareDeterministic } from './discover.js';
import type {
  FileSummary,
  RuleId,
  SuppressedViolation,
  SuppressionWarning,
  Violation,
} from '../types.js';

const KNOWN_RULES = new Set<string>(ALL_RULE_IDS);

export interface SuppressionResult {
  active: Violation[];
  suppressed: SuppressedViolation[];
  warnings: SuppressionWarning[];
}

export function applySuppressions(
  violations: Violation[],
  summaries: FileSummary[]
): SuppressionResult {
  const warnings: SuppressionWarning[] = [];
  const fileSuppressions = new Map<string, Map<RuleId, number>>();
  const lineSuppressions = new Map<string, Map<RuleId, number[]>>();

  const sortedSummaries = [...summaries].sort((a, b) =>
    compareDeterministic(a.filePath, b.filePath)
  );

  for (const summary of sortedSummaries) {
    for (const dir of summary.suppressions) {
      if (!KNOWN_RULES.has(dir.ruleId)) {
        warnings.push({
          filePath: summary.filePath,
          line: dir.line,
          ruleId: dir.ruleId,
          message: `Unknown rule ID "${dir.ruleId}" in modulens-ignore-${dir.scope} directive.`,
        });
        continue;
      }

      const ruleId = dir.ruleId as RuleId;
      if (dir.scope === 'file') {
        let map = fileSuppressions.get(summary.filePath);
        if (!map) {
          map = new Map();
          fileSuppressions.set(summary.filePath, map);
        }
        if (!map.has(ruleId)) {
          map.set(ruleId, dir.line);
        }
      } else {
        let map = lineSuppressions.get(summary.filePath);
        if (!map) {
          map = new Map();
          lineSuppressions.set(summary.filePath, map);
        }
        const lines = map.get(ruleId) ?? [];
        lines.push(dir.line);
        map.set(ruleId, lines);
      }
    }
  }

  const active: Violation[] = [];
  const suppressed: SuppressedViolation[] = [];

  for (const v of violations) {
    const fileLine = fileSuppressions.get(v.filePath)?.get(v.ruleId);
    if (fileLine !== undefined) {
      suppressed.push({
        ...v,
        suppressedBy: 'file',
        suppressionLine: fileLine,
      });
      continue;
    }

    const nextLines = lineSuppressions.get(v.filePath)?.get(v.ruleId);
    const matchedLine = nextLines?.find((ln) => ln === v.startLine);
    if (matchedLine !== undefined) {
      suppressed.push({
        ...v,
        suppressedBy: 'next-line',
        suppressionLine: matchedLine,
      });
      continue;
    }

    active.push(v);
  }

  return { active, suppressed, warnings };
}
