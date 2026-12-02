import { describe, expect, it } from 'vitest';
import { parseSourceFile } from '../../src/core/parse.js';
import { summarizeParsedFile } from '../../src/core/summarize.js';

describe('Phase 2: parse robustness and per-file summary', () => {
  it('parses TS generics, decorators, JSX namespaces, satisfies, and .mjs/.cjs without crashing', () => {
    const tsx = `
      'use client';
      function identity<T>(x: T): T { return x; }
      function logClass(target: unknown) { return target; }
      @logClass
      class Helper {}
      const config = { a: 1 } satisfies Record<string, number>;
      export function Widget<T extends string>({ label }: { label: T }) {
        return <svg:svg><svg:path d="M0 0" /></svg:svg>;
      }
    `;
    const parsedTsx = parseSourceFile('src/Widget.tsx', tsx);
    expect(parsedTsx.ok).toBe(true);
    if (parsedTsx.ok) {
      const summary = summarizeParsedFile(parsedTsx);
      expect(summary.directives).toContain('use client');
      expect(summary.components).toHaveLength(1);
      expect(summary.components[0]?.name).toBe('Widget');
    }

    const mjs = parseSourceFile('src/util.mjs', 'export const add = (a, b) => a + b;');
    expect(mjs.ok).toBe(true);

    const cjs = parseSourceFile('src/legacy.cjs', 'module.exports = { ok: true };');
    expect(cjs.ok).toBe(true);
  });

  it('returns failure reason on syntax-error files and never crashes', () => {
    const broken = parseSourceFile('src/Broken.tsx', 'export function Broken( { return <div>; }');
    expect(broken.ok).toBe(false);
    if (!broken.ok) {
      expect(broken.reason).toContain('syntax error');
    }
  });

  it('extracts state bindings, effects, derived scopes, suppressions, and eLOC exemptions', () => {
    const code = `
      // modulens-ignore-next-line component-bloat
      /* modulens-ignore-file hook-soup */
      import { useState, useEffect, useMemo, useRef } from 'react';
      import type { User } from './types';
      import { apiClient } from './api';

      export const Dashboard = React.memo(function Dashboard({ orgId }: { orgId: string }) {
        type LocalCfg = {
          a: string;
          b: string;
          c: string;
        };
        const [query, setQuery] = useState('');
        const [page, setPage] = useState(1);
        const timerRef = useRef<number | null>(null);
        const [items, setItems] = useState<User[]>([]);

        const summary = useMemo(() => query + ':' + page, [query, page]);

        useEffect(() => {
          async function load() {
            const res = await fetch('/api/items');
            const json = await res.json();
            setItems(json);
          }
          load();
        }, [orgId]);

        const onReset = () => {
          setQuery('');
          setPage(1);
        };

        return (
          <div>
            <svg width="10" height="10">
              <path d="M0 0" />
              <circle cx="5" cy="5" r="2" />
              <rect width="10" height="10" />
            </svg>
            {items.length > 0 ? <span>{summary}</span> : null}
            <button onClick={onReset}>Reset</button>
          </div>
        );
      });
    `;
    const parsed = parseSourceFile('src/Dashboard.tsx', code);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const summary = summarizeParsedFile(parsed);
    expect(summary.isBarrel).toBe(false);
    expect(summary.suppressions).toEqual([
      { line: 3, scope: 'next-line', ruleId: 'component-bloat' },
      { line: 3, scope: 'file', ruleId: 'hook-soup' },
    ]);
    expect(summary.imports.find((i) => i.specifier === './types')?.typeOnly).toBe(true);
    expect(summary.imports.find((i) => i.specifier === './api')?.typeOnly).toBe(false);

    expect(summary.components).toHaveLength(1);
    const comp = summary.components[0]!;
    expect(comp.name).toBe('Dashboard');
    expect(comp.kind).toBe('memo');
    expect(comp.propNames).toContain('orgId');
    expect(comp.stateBindings.map((b) => b.valueVars[0])).toEqual(['query', 'page', 'items']);
    expect(comp.hookCalls.some((h) => h.category === 'ref' && h.name === 'useRef')).toBe(true);
    expect(comp.jsxBranchCount).toBeGreaterThanOrEqual(1);
    expect(comp.calls.some((c) => c.calleeText === 'fetch' && c.inEffect && c.flowsToSetter === 'setItems')).toBe(true);
    // eLOC excludes 5-line type block and collapses 5-line static svg to 1
    expect(comp.eLoc).toBeLessThan(35);
  });

  it('detects re-export-only barrel files and static data-dominated components', () => {
    const barrel = parseSourceFile(
      'src/components/index.ts',
      `
        export { Button } from './Button';
        export * from './Card';
        export type { ButtonProps } from './Button';
      `
    );
    expect(barrel.ok).toBe(true);
    if (barrel.ok) {
      const s = summarizeParsedFile(barrel);
      expect(s.isBarrel).toBe(true);
      expect(s.imports).toHaveLength(3);
      expect(s.imports[2]?.typeOnly).toBe(true);
    }

    const columnsLines = Array.from({ length: 25 }, (_, i) => `  { accessorKey: 'col${i}', header: 'Col ${i}' },`).join('\n');
    const tableCode = `
      import { useMemo } from 'react';
      export function UsersTable() {
        const columns = useMemo(() => [
${columnsLines}
        ], []);
        return <table><tbody>{columns.length}</tbody></table>;
      }
    `;
    const tableParsed = parseSourceFile('src/UsersTable.tsx', tableCode);
    expect(tableParsed.ok).toBe(true);
    if (tableParsed.ok) {
      const s = summarizeParsedFile(tableParsed);
      expect(s.components[0]?.isStaticDataDominated).toBe(true);
    }
  });
});
