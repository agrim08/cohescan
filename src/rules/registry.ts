import { compareDeterministic } from '../core/discover.js';
import type {
  DependencyGraph,
  FileSummary,
  ModuLensConfig,
  RuleId,
  Severity,
  Violation,
} from '../types.js';
import { runCircularDependencyRule } from './circular-dependency.js';
import { COMPONENT_BLOAT_PENALTY, runComponentBloatRule } from './component-bloat.js';
import { FETCH_IN_EFFECT_PENALTY, runFetchInEffectRule } from './fetch-in-effect.js';
import { HIGH_FAN_OUT_PENALTY, runHighFanOutRule } from './high-fan-out.js';
import { HOOK_SOUP_PENALTY, runHookSoupRule } from './hook-soup.js';

export const RULESET_VERSION = '0.1.0';

export interface RuleMetadata {
  id: RuleId;
  version: string;
  defaultSeverity: Severity;
  basePenalty: number;
}

export const RULE_REGISTRY: Record<RuleId, RuleMetadata> = {
  'component-bloat': {
    id: 'component-bloat',
    version: '0.1.0',
    defaultSeverity: 'warning',
    basePenalty: COMPONENT_BLOAT_PENALTY,
  },
  'hook-soup': {
    id: 'hook-soup',
    version: '0.1.0',
    defaultSeverity: 'warning',
    basePenalty: HOOK_SOUP_PENALTY,
  },
  'fetch-in-effect': {
    id: 'fetch-in-effect',
    version: '0.1.0',
    defaultSeverity: 'warning',
    basePenalty: FETCH_IN_EFFECT_PENALTY,
  },
  'circular-dependency': {
    id: 'circular-dependency',
    version: '0.1.0',
    defaultSeverity: 'critical',
    basePenalty: 0,
  },
  'high-fan-out': {
    id: 'high-fan-out',
    version: '0.1.0',
    defaultSeverity: 'warning',
    basePenalty: HIGH_FAN_OUT_PENALTY,
  },
};

const SEVERITY_RANK: Record<Severity, number> = {
  critical: 0,
  warning: 1,
  info: 2,
};

export function sortViolationsDeterministically(violations: Violation[]): Violation[] {
  return [...violations].sort((a, b) => {
    const sevDiff = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
    if (sevDiff !== 0) return sevDiff;
    const pathDiff = compareDeterministic(a.filePath, b.filePath);
    if (pathDiff !== 0) return pathDiff;
    if (a.startLine !== b.startLine) return a.startLine - b.startLine;
    const ruleDiff = compareDeterministic(a.ruleId, b.ruleId);
    if (ruleDiff !== 0) return ruleDiff;
    return compareDeterministic(a.fingerprint, b.fingerprint);
  });
}

export function runAllRules(
  summaries: FileSummary[],
  graph: DependencyGraph,
  config: ModuLensConfig
): Violation[] {
  const sortedSummaries = [...summaries].sort((a, b) =>
    compareDeterministic(a.filePath, b.filePath)
  );
  const violations: Violation[] = [];

  for (const summary of sortedSummaries) {
    const bloatLevel = config.rules['component-bloat'];
    if (bloatLevel !== 'off') {
      violations.push(...runComponentBloatRule(summary, config, bloatLevel));
    }

    const hookSoupLevel = config.rules['hook-soup'];
    if (hookSoupLevel !== 'off') {
      violations.push(...runHookSoupRule(summary, config, hookSoupLevel));
    }

    const fetchLevel = config.rules['fetch-in-effect'];
    if (fetchLevel !== 'off') {
      violations.push(...runFetchInEffectRule(summary, fetchLevel));
    }

    const fanOutLevel = config.rules['high-fan-out'];
    if (fanOutLevel !== 'off') {
      violations.push(...runHighFanOutRule(summary, config, fanOutLevel));
    }
  }

  const cycleLevel = config.rules['circular-dependency'];
  if (cycleLevel !== 'off') {
    violations.push(...runCircularDependencyRule(graph, cycleLevel));
  }

  return sortViolationsDeterministically(violations);
}
