import { RULE_REGISTRY } from '../rules/registry.js';
import type { FileSummary, Grade, ScoreResult, Violation } from '../types.js';

export const SCORING_VERSION = 's1';
export const FILE_DEDUCTION_K = 180;
export const MAX_FILE_DEDUCTION_BP = 7000;
export const CYCLE_PENALTY_BP = 800;
export const MAX_GRAPH_DEDUCTION_BP = 3000;
export const MAX_FILE_DEBT_PERMILLE = 1000;

export function formatScoreBp(bp: number): string {
  const clamped = Math.max(0, Math.min(10000, Math.trunc(bp)));
  const tenths = Math.floor((clamped + 5) / 10);
  const whole = Math.floor(tenths / 10);
  const frac = tenths % 10;
  return `${whole}.${frac}`;
}

export function gradeFromScoreBp(bp: number): Grade {
  const tenths = Math.floor((Math.max(0, Math.min(10000, Math.trunc(bp))) + 5) / 10);
  if (tenths >= 900) return 'A';
  if (tenths >= 750) return 'B';
  if (tenths >= 600) return 'C';
  if (tenths >= 400) return 'D';
  return 'F';
}

export function computeScore(
  summaries: FileSummary[],
  activeViolations: Violation[],
  options: { strict?: boolean } = {}
): ScoreResult {
  const strict = Boolean(options.strict);
  const componentFiles = summaries.filter((s) => s.components.length > 0);
  const componentFileCount = componentFiles.length;
  const componentFileSet = new Set(componentFiles.map((s) => s.filePath));

  const cycles = activeViolations.filter(
    (v) =>
      v.ruleId === 'circular-dependency' &&
      v.severity !== 'info' &&
      v.metrics.typeOnly !== true &&
      (v.confidence === 'high' || (strict && v.confidence === 'medium'))
  ).length;

  if (componentFileCount === 0) {
    return {
      applicable: false,
      bp: null,
      display: null,
      grade: null,
      componentFileCount: 0,
      cycleCount: cycles,
      fileDeductionBp: 0,
      graphDeductionBp: 0,
      fileDebtPermille: {},
    };
  }

  // Group component-scoped penalties by (filePath, symbol) so that if two rules fire
  // on the same component, only the higher-penalty one counts.
  const maxPenaltyPerComponent = new Map<string, number>();

  for (const v of activeViolations) {
    if (v.ruleId === 'circular-dependency') continue;
    if (v.severity === 'info') continue;
    if (!componentFileSet.has(v.filePath)) continue;

    if (v.confidence !== 'high' && !(strict && v.confidence === 'medium')) {
      continue;
    }

    const basePenalty = RULE_REGISTRY[v.ruleId].basePenalty;
    if (basePenalty <= 0) continue;

    const effectivePermille =
      v.confidence === 'high' ? 10 * basePenalty : 5 * basePenalty;
    const compKey = `${v.filePath}\0${v.symbol}`;
    const prev = maxPenaltyPerComponent.get(compKey) ?? 0;
    if (effectivePermille > prev) {
      maxPenaltyPerComponent.set(compKey, effectivePermille);
    }
  }

  const rawDebtByFile = new Map<string, number>();
  for (const [compKey, permille] of maxPenaltyPerComponent.entries()) {
    const filePath = compKey.slice(0, compKey.indexOf('\0'));
    rawDebtByFile.set(filePath, (rawDebtByFile.get(filePath) ?? 0) + permille);
  }

  const fileDebtPermille: Record<string, number> = {};
  let totalDebtPermille = 0;

  for (const file of componentFiles) {
    const capped = Math.min(MAX_FILE_DEBT_PERMILLE, rawDebtByFile.get(file.filePath) ?? 0);
    if (capped > 0) {
      fileDebtPermille[file.filePath] = capped;
    }
    totalDebtPermille += capped;
  }

  const fileDeductionBp = Math.min(
    MAX_FILE_DEDUCTION_BP,
    Math.floor((FILE_DEDUCTION_K * totalDebtPermille) / componentFileCount)
  );
  const graphDeductionBp = Math.min(MAX_GRAPH_DEDUCTION_BP, CYCLE_PENALTY_BP * cycles);
  const bp = Math.max(0, 10000 - fileDeductionBp - graphDeductionBp);

  return {
    applicable: true,
    bp,
    display: formatScoreBp(bp),
    grade: gradeFromScoreBp(bp),
    componentFileCount,
    cycleCount: cycles,
    fileDeductionBp,
    graphDeductionBp,
    fileDebtPermille,
  };
}
