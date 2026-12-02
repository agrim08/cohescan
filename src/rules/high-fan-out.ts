import path from 'node:path';
import { compareDeterministic } from '../core/discover.js';
import type { FileSummary, ModuLensConfig, Severity, Violation } from '../types.js';
import { computeFingerprint } from './fingerprint.js';

export const HIGH_FAN_OUT_VERSION = '0.1.0';
export const HIGH_FAN_OUT_PENALTY = 25;

function isIndexFile(filePath: string): boolean {
  const base = path.posix.basename(filePath);
  return /^index\.(ts|tsx|js|jsx|mjs|cjs)$/.test(base);
}

export function runHighFanOutRule(
  summary: FileSummary,
  config: ModuLensConfig,
  severity: Severity
): Violation[] {
  if (summary.isBarrel || isIndexFile(summary.filePath)) {
    return [];
  }

  const localDeps = Array.from(
    new Set(
      summary.imports
        .filter((imp) => imp.isLocal && imp.resolvedPath && !imp.typeOnly && !imp.isReExport)
        .map((imp) => imp.resolvedPath!)
    )
  ).sort(compareDeterministic);

  const threshold = config.thresholds.highFanOutImports;
  if (localDeps.length < threshold) {
    return [];
  }

  const hasComponent = summary.components.length > 0;
  const symbol = hasComponent ? summary.components[0]!.name : path.posix.basename(summary.filePath);
  const startLine = hasComponent ? summary.components[0]!.startLine : 1;
  const endLine = hasComponent ? summary.components[0]!.endLine : 1;

  return [
    {
      ruleId: 'high-fan-out',
      ruleVersion: HIGH_FAN_OUT_VERSION,
      filePath: summary.filePath,
      startLine,
      endLine,
      symbol,
      severity,
      confidence: hasComponent ? 'high' : 'medium',
      title: `Module "${summary.filePath}" imports ${localDeps.length} local modules`,
      description: `Imports ${localDeps.length} distinct local project modules (threshold: ${threshold}).`,
      recommendation:
        'Split orchestration responsibilities or introduce a cohesive feature facade to reduce local coupling.',
      metrics: {
        localImportCount: localDeps.length,
        threshold,
        hasComponent,
      },
      fingerprint: computeFingerprint(
        'high-fan-out',
        summary.filePath,
        symbol,
        `${localDeps.length}:${localDeps.join('|')}`
      ),
    },
  ];
}
