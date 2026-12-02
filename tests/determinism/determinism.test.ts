import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runAuditCommand } from '../../src/cli/audit.js';
import { loadConfig } from '../../src/core/discover.js';
import { buildDependencyGraph } from '../../src/core/graph.js';
import { parseSourceFile } from '../../src/core/parse.js';
import { createProjectResolver, resolveFileImports } from '../../src/core/resolve.js';
import { summarizeParsedFile } from '../../src/core/summarize.js';
import { applySuppressions } from '../../src/core/suppress.js';
import { buildAuditReport, formatJsonReport } from '../../src/reporters/json.js';
import { runAllRules } from '../../src/rules/registry.js';
import { computeScore } from '../../src/scoring/score.js';
import type { FileSummary } from '../../src/types.js';

const tempDirs: string[] = [];

function createSampleRepo(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'modulens-det-'));
  tempDirs.push(dir);
  fs.mkdirSync(path.join(dir, 'src', 'features'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'det-app', dependencies: { react: '19.0.0', vite: '6.0.0' } }));
  fs.writeFileSync(path.join(dir, 'src', 'features', 'a.ts'), "import { b } from './b'; export const a = () => b();");
  fs.writeFileSync(path.join(dir, 'src', 'features', 'b.ts'), "import { a } from './a'; export const b = () => a();");
  fs.writeFileSync(
    path.join(dir, 'src', 'App.tsx'),
    `
      import { useState, useEffect } from 'react';
      export function App() {
        const [users, setUsers] = useState([]);
        useEffect(() => {
          fetch('/api/users').then(r => r.json()).then(setUsers);
        }, []);
        return <div>{users.length}</div>;
      }
    `
  );
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('Phase 5: determinism guarantees', () => {
  it('produces byte-identical JSON across repeated runs and path styles without absolute paths or timestamps', async () => {
    const dir = createSampleRepo();
    const posixDir = dir.split(path.sep).join('/');
    const winDir = dir.split('/').join('\\');

    const r1 = await runAuditCommand({
      dir: posixDir,
      format: 'json',
      top: 5,
      ci: false,
      minScore: 0,
      strict: false,
      verbose: true,
    });
    const r2 = await runAuditCommand({
      dir: winDir,
      format: 'json',
      top: 5,
      ci: false,
      minScore: 0,
      strict: false,
      verbose: true,
    });

    expect(r1.exitCode).toBe(0);
    expect(r2.exitCode).toBe(0);
    expect(r1.stdout).toBe(r2.stdout);
    expect(r1.stdout).not.toContain(dir);
    expect(r1.stdout).not.toContain(posixDir);
    expect(r1.stdout).not.toContain('elapsed');
    expect(r1.stdout).not.toContain('timestamp');
  });

  it('produces byte-identical JSON when input file discovery order is shuffled', () => {
    const dir = createSampleRepo();
    const config = loadConfig(dir);
    const resolver = createProjectResolver(dir);
    const ordered = ['src/App.tsx', 'src/features/a.ts', 'src/features/b.ts'];
    const reversed = [...ordered].reverse();

    function runFromList(list: string[]): string {
      const summaries: FileSummary[] = list.map((rel) => {
        const parsed = parseSourceFile(rel, fs.readFileSync(path.join(dir, ...rel.split('/')), 'utf8'));
        if (!parsed.ok) throw new Error(parsed.reason);
        const s = summarizeParsedFile(parsed);
        s.imports = resolveFileImports(rel, s.imports, resolver);
        return s;
      });
      const graph = buildDependencyGraph(summaries);
      const raw = runAllRules(summaries, graph, config);
      const { active, suppressed, warnings } = applySuppressions(raw, summaries);
      const score = computeScore(summaries, active);
      return formatJsonReport(
        buildAuditReport({
          framework: 'vite',
          configHash: config.configHash,
          auditedFiles: summaries.length,
          score,
          activeViolations: active,
          suppressed,
          skipped: [],
          warnings,
        })
      );
    }

    expect(runFromList(ordered)).toBe(runFromList(reversed));
  });
});
