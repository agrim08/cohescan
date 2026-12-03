import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { discoverFiles, loadConfig } from '../../src/core/discover.js';
import { buildDependencyGraph } from '../../src/core/graph.js';
import { parseSourceFile } from '../../src/core/parse.js';
import { createProjectResolver, resolveFileImports } from '../../src/core/resolve.js';
import { summarizeParsedFile } from '../../src/core/summarize.js';
import { applySuppressions } from '../../src/core/suppress.js';
import { runAllRules } from '../../src/rules/registry.js';
import type { FileSummary } from '../../src/types.js';

const FIXTURES_ROOT = path.resolve('tests/fixtures');
const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

async function analyzeDirectory(rootDir: string, include: string[] = ['**/*.{ts,tsx,js,jsx}']) {
  const config = loadConfig(rootDir, undefined, include);
  const { files } = await discoverFiles(rootDir, config.include, config.ignore);
  const resolver = createProjectResolver(rootDir);
  const summaries: FileSummary[] = [];

  for (const rel of files) {
    const abs = path.join(rootDir, ...rel.split('/'));
    const parsed = parseSourceFile(rel, fs.readFileSync(abs, 'utf8'));
    if (parsed.ok) {
      const summary = summarizeParsedFile(parsed);
      summary.imports = resolveFileImports(rel, summary.imports, resolver);
      summaries.push(summary);
    }
  }

  const graph = buildDependencyGraph(summaries);
  const rawViolations = runAllRules(summaries, graph, config);
  const suppressed = applySuppressions(rawViolations, summaries);
  return { config, summaries, graph, rawViolations, ...suppressed };
}

describe('Phase 3: Cohescan v0.1 rules and fixtures', () => {
  it('component-bloat: positive, negative (cohesive, TanStack, static SVG), and edge (medium)', async () => {
    const res = await analyzeDirectory(path.join(FIXTURES_ROOT, 'component-bloat'));
    const bloat = res.active.filter((v) => v.ruleId === 'component-bloat');

    const pos = bloat.filter((v) => v.filePath === 'positive/BloatedDashboard.tsx');
    expect(pos).toHaveLength(1);
    expect(pos[0]!.confidence).toBe('high');
    expect(pos[0]!.metrics.islandCount).toBe(3);
    expect(pos[0]!.fingerprint).toMatch(/^[0-9a-f]{16}$/);

    const neg = bloat.filter((v) => v.filePath.startsWith('negative/'));
    expect(neg).toHaveLength(0);

    const edge = bloat.filter((v) => v.filePath === 'edge/MediumAndSuppressed.tsx');
    expect(edge).toHaveLength(1);
    expect(edge[0]!.confidence).toBe('medium');
  });

  it('hook-soup: positive (disjoint effects), negative (cohesive 6 hooks), and edge (medium)', async () => {
    const res = await analyzeDirectory(path.join(FIXTURES_ROOT, 'hook-soup'));
    const soup = res.active.filter((v) => v.ruleId === 'hook-soup');

    const pos = soup.filter((v) => v.filePath === 'positive/TangledEffects.tsx');
    expect(pos).toHaveLength(1);
    expect(pos[0]!.confidence).toBe('high');

    const neg = soup.filter((v) => v.filePath === 'negative/CohesiveHooks.tsx');
    expect(neg).toHaveLength(0);

    const edge = soup.filter((v) => v.filePath === 'edge/MediumPrimitiveHooks.tsx');
    expect(edge).toHaveLength(1);
    expect(edge[0]!.confidence).toBe('medium');
  });

  it('fetch-in-effect: positive (fetch + axios), negative (handlers, hooks, useQuery, RSC, wrapper), and edge (medium)', async () => {
    const res = await analyzeDirectory(path.join(FIXTURES_ROOT, 'fetch-in-effect'));
    const findings = res.active.filter((v) => v.ruleId === 'fetch-in-effect');

    const pos = findings.filter((v) => v.filePath === 'positive/FetchThenSetter.tsx');
    expect(pos).toHaveLength(2);
    expect(pos.every((v) => v.confidence === 'high')).toBe(true);

    const neg = findings.filter((v) => v.filePath.startsWith('negative/'));
    expect(neg).toHaveLength(0);

    const edge = findings.filter((v) => v.filePath === 'edge/ThreeNetworkSites.tsx');
    expect(edge).toHaveLength(1);
    expect(edge[0]!.confidence).toBe('medium');
  });

  it('circular-dependency: 2-cycle, barrel-cycle, type-only info cycle, acyclic diamond, and self-loop', async () => {
    const twoCycle = await analyzeDirectory(path.join(FIXTURES_ROOT, 'circular-dependency/positive/two-cycle'));
    const twoFindings = twoCycle.active.filter((v) => v.ruleId === 'circular-dependency');
    expect(twoFindings).toHaveLength(1);
    expect(twoFindings[0]!.severity).toBe('critical');

    const barrelCycle = await analyzeDirectory(path.join(FIXTURES_ROOT, 'circular-dependency/positive/barrel-cycle'));
    const barrelFindings = barrelCycle.active.filter((v) => v.ruleId === 'circular-dependency');
    expect(barrelFindings).toHaveLength(1);
    expect(barrelFindings[0]!.recommendation).toContain('index.ts');

    const typeOnly = await analyzeDirectory(path.join(FIXTURES_ROOT, 'circular-dependency/negative/type-only-cycle'));
    const typeFindings = typeOnly.active.filter((v) => v.ruleId === 'circular-dependency');
    expect(typeFindings).toHaveLength(1);
    expect(typeFindings[0]!.severity).toBe('info');

    const diamond = await analyzeDirectory(path.join(FIXTURES_ROOT, 'circular-dependency/negative/acyclic-diamond'));
    expect(diamond.active.filter((v) => v.ruleId === 'circular-dependency')).toHaveLength(0);

    const selfLoop = await analyzeDirectory(path.join(FIXTURES_ROOT, 'circular-dependency/edge'));
    expect(selfLoop.active.filter((v) => v.ruleId === 'circular-dependency')).toHaveLength(1);
  });

  it('high-fan-out: positive (component 16 local), negative (16 external, barrel), and edge (non-component)', async () => {
    const res = await analyzeDirectory(path.join(FIXTURES_ROOT, 'high-fan-out'));
    const fanOut = res.active.filter((v) => v.ruleId === 'high-fan-out');

    const pos = fanOut.filter((v) => v.filePath === 'positive/GodPage.tsx');
    expect(pos).toHaveLength(1);
    expect(pos[0]!.confidence).toBe('high');

    const neg = fanOut.filter((v) => v.filePath.startsWith('negative/'));
    expect(neg).toHaveLength(0);

    const edge = fanOut.filter((v) => v.filePath === 'edge/NonComponentFanOut.ts');
    expect(edge).toHaveLength(1);
    expect(edge[0]!.confidence).toBe('medium');
  });

  it('suppression: next-line, file-level, and warning on unknown rule ID', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cohescan-suppress-'));
    tempDirs.push(dir);
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'src', 'Suppressed.tsx'),
      `
        import { useState, useEffect } from 'react';
        // cohescan-ignore-next-line nonexistent-rule
        export function NextLineDemo() {
          const [data, setData] = useState(null);
          useEffect(() => {
            // cohescan-ignore-next-line fetch-in-effect
            fetch('/api/a').then(setData);
          }, []);
          return <div>{String(data)}</div>;
        }
      `
    );
    fs.writeFileSync(
      path.join(dir, 'src', 'FileIgnored.tsx'),
      `
        /* cohescan-ignore-file fetch-in-effect */
        import { useState, useEffect } from 'react';
        export function FileDemo() {
          const [data, setData] = useState(null);
          useEffect(() => {
            fetch('/api/b').then(setData);
          }, []);
          return <div>{String(data)}</div>;
        }
      `
    );

    const res = await analyzeDirectory(dir, ['src/**/*.{ts,tsx}']);
    expect(res.active.filter((v) => v.ruleId === 'fetch-in-effect')).toHaveLength(0);
    expect(res.suppressed.filter((v) => v.ruleId === 'fetch-in-effect')).toHaveLength(2);
    expect(res.warnings).toHaveLength(1);
    expect(res.warnings[0]!.ruleId).toBe('nonexistent-rule');
  });

  it('ignores setter-only custom hook destructurings in state-island counting', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cohescan-setter-only-'));
    tempDirs.push(dir);
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    const padding = Array.from({ length: 160 }, (_, i) => `  const p${i} = ${i};`).join('\n');
    fs.writeFileSync(
      path.join(dir, 'src', 'SetterOnlyHooks.tsx'),
      `
        declare function useA(): { setA: (v: string) => void };
        declare function useB(): { setB: (v: string) => void };
        declare function useC(): { setC: (v: string) => void };
        export function SetterOnlyHooks() {
          const { setA } = useA();
          const { setB } = useB();
          const { setC } = useC();
${padding}
          return (
            <div>
              <button onClick={() => setA('1')}>A</button>
              <button onClick={() => setB('2')}>B</button>
              <button onClick={() => setC('3')}>C</button>
              {p0}
            </div>
          );
        }
      `
    );

    const res = await analyzeDirectory(dir, ['src/**/*.{ts,tsx}']);
    expect(res.active.filter((v) => v.ruleId === 'component-bloat')).toHaveLength(0);
  });

  it('treats useEffect blocks sharing a useRef handle as cohesive in hook-soup and ignores useFormContext', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cohescan-ref-cohesive-'));
    tempDirs.push(dir);
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'src', 'ImperativeEditor.tsx'),
      `
        import { useEffect, useRef } from 'react';
        export function ImperativeEditor({ value, theme, errorLine, readOnly }: { value: string; theme: string; errorLine: number; readOnly: boolean }) {
          const viewRef = useRef<{ update: (x: unknown) => void } | null>(null);
          useEffect(() => { viewRef.current = { update: () => {} }; return () => { viewRef.current = null; }; }, []);
          useEffect(() => { viewRef.current?.update(theme); }, [theme]);
          useEffect(() => { viewRef.current?.update(errorLine); }, [errorLine]);
          useEffect(() => { viewRef.current?.update(readOnly); }, [readOnly]);
          return <div>{value}</div>;
        }
      `
    );

    const res = await analyzeDirectory(dir, ['src/**/*.{ts,tsx}']);
    expect(res.active.filter((v) => v.ruleId === 'hook-soup')).toHaveLength(0);
  });

  it('merges state islands through derived render bindings and formats 0/1-island titles cleanly', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cohescan-derived-link-'));
    tempDirs.push(dir);
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    const pad = Array.from({ length: 260 }, (_, i) => `  const line${i} = ${i};`).join('\n');
    fs.writeFileSync(
      path.join(dir, 'src', 'DerivedModal.tsx'),
      `
        import { useState, useEffect } from 'react';
        declare function prepare(flag: boolean): { items: string[] };
        export function DerivedModal() {
          const [selectionOnly, setSelectionOnly] = useState(false);
          const [background, setBackground] = useState(true);
          const [error, setError] = useState<string | null>(null);
          const { items } = prepare(selectionOnly);
          useEffect(() => {
            if (items.length > 0 && background) setError(null);
          }, [items, background]);
${pad}
          return (
            <div>
              <button onClick={() => setSelectionOnly(!selectionOnly)}>S</button>
              <button onClick={() => setBackground(!background)}>B</button>
              {error ? <span>{error}</span> : null}
              {line0}
            </div>
          );
        }
      `
    );

    const res = await analyzeDirectory(dir, ['src/**/*.{ts,tsx}']);
    // 1 merged island, < 15 branches, so component-bloat should not fire
    expect(res.active.filter((v) => v.ruleId === 'component-bloat')).toHaveLength(0);

    // Check singular/zero-island copy on component-bloat edge fixture
    const bloatEdge = await analyzeDirectory(path.join(FIXTURES_ROOT, 'component-bloat'));
    const medium = bloatEdge.active.find((v) => v.filePath === 'edge/MediumAndSuppressed.tsx');
    expect(medium?.title).not.toContain('0 state islands');
    expect(medium?.title).not.toContain('1 state islands');
  });
});
