import fs from 'node:fs';
import path from 'node:path';
import { ConfigError, discoverFiles, isInsideRoot, loadConfig } from '../core/discover.js';
import { buildDependencyGraph } from '../core/graph.js';
import { parseSourceFile } from '../core/parse.js';
import { createProjectResolver, resolveFileImports } from '../core/resolve.js';
import { summarizeParsedFile } from '../core/summarize.js';
import { applySuppressions } from '../core/suppress.js';
import { detectFramework } from '../frameworks/detect.js';
import { buildAuditReport, formatJsonReport } from '../reporters/json.js';
import { formatTerminalReport } from '../reporters/terminal.js';
import { runAllRules } from '../rules/registry.js';
import { computeScore } from '../scoring/score.js';
import type { FileSummary, SkippedFile } from '../types.js';

export interface AuditCliOptions {
  dir: string;
  format: string;
  top: number;
  ci: boolean;
  minScore: number;
  strict: boolean;
  config?: string;
  verbose: boolean;
}

export interface AuditRunResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

function readProjectName(rootDir: string): string {
  const pkgPath = path.join(rootDir, 'package.json');
  try {
    if (fs.existsSync(pkgPath)) {
      const realRoot = fs.realpathSync(rootDir);
      const realPkg = fs.realpathSync(pkgPath);
      if (isInsideRoot(realRoot, realPkg)) {
        const parsed = JSON.parse(fs.readFileSync(realPkg, 'utf8')) as { name?: unknown };
        if (typeof parsed.name === 'string' && parsed.name.trim().length > 0) {
          return parsed.name.trim();
        }
      }
    }
  } catch {
    // Fall back to directory basename
  }
  return path.basename(rootDir);
}

export async function runAuditCommand(options: AuditCliOptions): Promise<AuditRunResult> {
  if (options.format !== 'terminal' && options.format !== 'json') {
    return {
      exitCode: 2,
      stdout: '',
      stderr: `Invalid --format "${options.format}": expected "terminal" or "json".\n`,
    };
  }

  if (!Number.isInteger(options.top) || options.top < 0) {
    return {
      exitCode: 2,
      stdout: '',
      stderr: `Invalid --top value "${options.top}": expected a non-negative integer.\n`,
    };
  }

  if (!Number.isFinite(options.minScore) || options.minScore < 0 || options.minScore > 100) {
    return {
      exitCode: 2,
      stdout: '',
      stderr: `Invalid --min-score value "${options.minScore}": expected a number between 0 and 100.\n`,
    };
  }

  const targetDir = path.resolve(options.dir);
  if (!fs.existsSync(targetDir) || !fs.statSync(targetDir).isDirectory()) {
    return {
      exitCode: 2,
      stdout: '',
      stderr: `Target directory does not exist or is not a directory: ${options.dir}\n`,
    };
  }

  const startMs = Date.now();

  try {
    const initialConfig = loadConfig(targetDir, options.config);
    const frameworkDetection = detectFramework(targetDir, initialConfig.framework);
    const config = loadConfig(targetDir, options.config, frameworkDetection.defaultInclude);

    const { files, skipped: discoverySkipped } = await discoverFiles(
      targetDir,
      config.include,
      config.ignore
    );

    const resolver = createProjectResolver(targetDir);
    const summaries: FileSummary[] = [];
    const skipped: SkippedFile[] = [...discoverySkipped];

    for (const relPath of files) {
      const absPath = path.join(targetDir, ...relPath.split('/'));
      let sourceText: string;
      try {
        sourceText = fs.readFileSync(absPath, 'utf8');
      } catch {
        skipped.push({ path: relPath, reason: 'unreadable file' });
        continue;
      }

      const parsed = parseSourceFile(relPath, sourceText);
      if (!parsed.ok) {
        skipped.push({ path: relPath, reason: parsed.reason });
        continue;
      }

      const summary = summarizeParsedFile(parsed);
      summary.imports = resolveFileImports(relPath, summary.imports, resolver);
      summaries.push(summary);
    }

    const graph = buildDependencyGraph(summaries);
    const rawViolations = runAllRules(summaries, graph, config);
    const { active, suppressed, warnings } = applySuppressions(rawViolations, summaries);
    const score = computeScore(summaries, active, { strict: options.strict });

    const report = buildAuditReport({
      framework: frameworkDetection.framework,
      configHash: config.configHash,
      auditedFiles: summaries.length,
      score,
      activeViolations: active,
      suppressed,
      skipped,
      warnings,
    });

    const elapsedMs = Date.now() - startMs;
    const stdout =
      options.format === 'json'
        ? formatJsonReport(report)
        : formatTerminalReport(report, {
            projectName: readProjectName(targetDir),
            top: options.top,
            verbose: options.verbose,
            elapsedMs,
            scoreDetail: score,
          });

    let exitCode = 0;
    if (options.ci) {
      const hasCritical = report.counts.critical > 0;
      const minScoreBp = Math.round(options.minScore * 100);
      const belowMin = score.applicable && score.bp !== null && score.bp < minScoreBp;
      if (hasCritical || belowMin) {
        exitCode = 1;
      }
    }

    return { exitCode, stdout, stderr: '' };
  } catch (err) {
    if (err instanceof ConfigError) {
      return {
        exitCode: 2,
        stdout: '',
        stderr: `Configuration error: ${err.message}\n`,
      };
    }
    const message = err instanceof Error ? err.message : String(err);
    return {
      exitCode: 3,
      stdout: '',
      stderr: `Internal error: ${message}\n`,
    };
  }
}
