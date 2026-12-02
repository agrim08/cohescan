import { RULESET_VERSION } from '../rules/registry.js';
import { SCORING_VERSION } from '../scoring/score.js';
import type {
  AuditReport,
  FrameworkKind,
  ScoreResult,
  SkippedFile,
  SuppressedViolation,
  SuppressionWarning,
  Violation,
} from '../types.js';

export const PACKAGE_VERSION = '0.1.0';

export interface BuildReportInput {
  framework: FrameworkKind;
  configHash: string;
  auditedFiles: number;
  score: ScoreResult;
  activeViolations: Violation[];
  suppressed: SuppressedViolation[];
  skipped: SkippedFile[];
  warnings: SuppressionWarning[];
}

export function buildAuditReport(input: BuildReportInput): AuditReport {
  const violations = input.activeViolations.filter((v) => v.confidence === 'high');
  const advisories = input.activeViolations.filter((v) => v.confidence === 'medium');

  const critical = violations.filter((v) => v.severity === 'critical').length;
  const warning = violations.filter((v) => v.severity === 'warning').length;

  return {
    meta: {
      version: PACKAGE_VERSION,
      scoringVersion: SCORING_VERSION,
      rulesetVersion: RULESET_VERSION,
      framework: input.framework,
      configHash: input.configHash,
    },
    score: {
      bp: input.score.bp,
      display: input.score.display,
      grade: input.score.grade,
    },
    counts: {
      auditedFiles: input.auditedFiles,
      componentFiles: input.score.componentFileCount,
      critical,
      warning,
      advisory: advisories.length,
      suppressed: input.suppressed.length,
      skipped: input.skipped.length,
    },
    violations,
    advisories,
    suppressed: input.suppressed,
    skipped: input.skipped,
    warnings: input.warnings,
  };
}

export function formatJsonReport(report: AuditReport): string {
  return `${JSON.stringify(report, null, 2)}\n`;
}
