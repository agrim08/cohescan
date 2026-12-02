import pc from 'picocolors';
import { formatFrameworkLabel } from '../frameworks/detect.js';
import type { AuditReport, ScoreResult, Severity, Violation } from '../types.js';

export interface TerminalFormatOptions {
  projectName: string;
  top: number;
  verbose: boolean;
  elapsedMs?: number;
  scoreDetail?: ScoreResult;
}

function formatSeverityBadge(severity: Severity): string {
  switch (severity) {
    case 'critical':
      return pc.red(`[${severity}]`);
    case 'warning':
      return pc.yellow(`[${severity}]`);
    case 'info':
      return pc.cyan(`[${severity}]`);
  }
}

function formatFindingLocation(v: Violation): string {
  if (v.ruleId === 'circular-dependency' && Array.isArray(v.metrics.members)) {
    return (v.metrics.members as string[]).join(' <-> ');
  }
  return `${v.filePath}:${v.startLine}-${v.endLine}`;
}

function renderFindingBlock(v: Violation, isAdvisory = false): string[] {
  const badge = isAdvisory ? pc.dim('[advisory]') : formatSeverityBadge(v.severity);
  const loc = formatFindingLocation(v);
  return [
    `  ${badge} ${pc.bold(v.ruleId)}   ${pc.dim(loc)}`,
    `    ${v.description}`,
    `    ${pc.green('->')} ${v.recommendation}`,
  ];
}

export function formatTerminalReport(
  report: AuditReport,
  options: TerminalFormatOptions
): string {
  const lines: string[] = [];
  const fwLabel = formatFrameworkLabel(report.meta.framework);

  lines.push('');
  lines.push(`  ${pc.bold(pc.cyan('ModuLens'))}  v${report.meta.version}`);
  lines.push(`  Project   ${options.projectName}   Framework  ${fwLabel}`);
  lines.push(
    `  Files     ${report.counts.auditedFiles} audited / ${report.counts.componentFiles} component files`
  );
  lines.push('');

  if (report.score.display === null || report.score.grade === null) {
    lines.push(`  ${pc.yellow('Not enough React components to score')}`);
  } else {
    const gradeColor =
      report.score.grade === 'A' || report.score.grade === 'B'
        ? pc.green
        : report.score.grade === 'C'
          ? pc.yellow
          : pc.red;
    lines.push(
      `  Score     ${pc.bold(`${report.score.display} / 100`)}   ${gradeColor(`Grade ${report.score.grade}`)}`
    );
  }

  lines.push('');
  lines.push(
    `  Findings  critical ${report.counts.critical}   warning ${report.counts.warning}   advisory ${report.counts.advisory}`
  );

  const displayedViolations = options.verbose
    ? report.violations
    : report.violations.slice(0, options.top);

  if (displayedViolations.length > 0) {
    lines.push('');
    lines.push(options.verbose ? '  All high-confidence findings' : '  Top findings');
    for (const v of displayedViolations) {
      lines.push(...renderFindingBlock(v, false));
      lines.push('');
    }
  } else if (report.advisories.length === 0) {
    lines.push('');
    lines.push(`  ${pc.green('No structural issues detected.')}`);
  }

  if (options.verbose && report.advisories.length > 0) {
    lines.push('  Advisories (medium confidence)');
    for (const adv of report.advisories) {
      lines.push(...renderFindingBlock(adv, true));
      lines.push('');
    }
  }

  if (options.verbose && report.suppressed.length > 0) {
    lines.push(`  Suppressed findings (${report.suppressed.length})`);
    for (const sup of report.suppressed) {
      lines.push(
        `    ${pc.dim(`[${sup.suppressedBy}:${sup.suppressionLine}]`)} ${sup.ruleId} at ${sup.filePath}:${sup.startLine}`
      );
    }
    lines.push('');
  }

  if (options.verbose && report.skipped.length > 0) {
    lines.push(`  Skipped files (${report.skipped.length})`);
    for (const sk of report.skipped) {
      lines.push(`    ${sk.path} (${sk.reason})`);
    }
    lines.push('');
  }

  if (report.warnings.length > 0) {
    lines.push(`  Warnings (${report.warnings.length})`);
    for (const warn of report.warnings) {
      lines.push(`    ${pc.yellow('!')} ${warn.filePath}:${warn.line} ${warn.message}`);
    }
    lines.push('');
  }

  if (options.verbose && options.scoreDetail && options.scoreDetail.applicable) {
    lines.push('  Score breakdown');
    lines.push(
      `    fileDeduction: -${(options.scoreDetail.fileDeductionBp / 100).toFixed(2)} pts   graphDeduction: -${(options.scoreDetail.graphDeductionBp / 100).toFixed(2)} pts`
    );
    const debtEntries = Object.entries(options.scoreDetail.fileDebtPermille);
    for (const [file, permille] of debtEntries) {
      lines.push(`    debt ${file}: ${permille} permille`);
    }
    lines.push('');
  }

  const timing =
    options.elapsedMs !== undefined ? `in ${(options.elapsedMs / 1000).toFixed(1)}s   ` : '';
  lines.push(
    `  ${pc.dim(`Completed ${timing}(scoring ${report.meta.scoringVersion}, ruleset ${report.meta.rulesetVersion})`)}`
  );
  lines.push(
    `  ${pc.dim('Note: Score estimates structural health; it is not comparable across tools or an objective quality guarantee.')}`
  );
  lines.push('');

  return lines.join('\n');
}
