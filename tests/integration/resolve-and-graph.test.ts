import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildDependencyGraph } from '../../src/core/graph.js';
import { parseSourceFile } from '../../src/core/parse.js';
import { createProjectResolver, resolveFileImports } from '../../src/core/resolve.js';
import { summarizeParsedFile } from '../../src/core/summarize.js';
import type { FileSummary } from '../../src/types.js';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'modulens-phase2-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('Phase 2: import resolution and dependency graph', () => {
  it('resolves tsconfig paths, baseUrl, @/ aliases, barrel index files, and treats workspace exports as external', () => {
    const dir = makeTempDir();
    fs.mkdirSync(path.join(dir, 'src', 'components', 'ui'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'src', 'lib'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'packages', 'shared', 'src'), { recursive: true });

    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({ name: 'web-app', private: true })
    );
    fs.writeFileSync(
      path.join(dir, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: {
          baseUrl: '.',
          paths: {
            '@/*': ['src/*'],
            '@ui': ['src/components/ui/index.ts'],
            '@acme/shared': ['packages/shared/src/index.ts'],
          },
        },
      })
    );
    fs.writeFileSync(
      path.join(dir, 'packages', 'shared', 'package.json'),
      JSON.stringify({
        name: '@acme/shared',
        exports: { '.': './src/index.ts' },
      })
    );
    fs.writeFileSync(path.join(dir, 'packages', 'shared', 'src', 'index.ts'), 'export const shared = 1;');
    fs.writeFileSync(path.join(dir, 'src', 'components', 'ui', 'Button.tsx'), 'export const Button = () => <button />;');
    fs.writeFileSync(path.join(dir, 'src', 'components', 'ui', 'index.ts'), "export { Button } from './Button';");
    fs.writeFileSync(path.join(dir, 'src', 'lib', 'types.ts'), 'export interface AppUser { id: string; }');
    fs.writeFileSync(path.join(dir, 'src', 'lib', 'api.ts'), 'export const fetchUser = () => null;');

    const appFile = 'src/App.tsx';
    const appCode = `
      import React from 'react';
      import { Button } from '@/components/ui';
      import { fetchUser } from 'src/lib/api';
      import type { AppUser } from '@/lib/types';
      import { shared } from '@acme/shared';
      export function App(_: { user?: AppUser }) {
        fetchUser();
        return <Button>{shared}</Button>;
      }
    `;
    fs.writeFileSync(path.join(dir, appFile), appCode);

    const resolver = createProjectResolver(dir);
    const parsedApp = parseSourceFile(appFile, appCode);
    expect(parsedApp.ok).toBe(true);
    if (!parsedApp.ok) return;

    const appSummary = summarizeParsedFile(parsedApp);
    appSummary.imports = resolveFileImports(appFile, appSummary.imports, resolver);

    const bySpec = new Map(appSummary.imports.map((i) => [i.specifier, i]));
    expect(bySpec.get('react')).toMatchObject({ isExternal: true, isLocal: false, resolvedPath: null });
    expect(bySpec.get('@/components/ui')).toMatchObject({
      isLocal: true,
      isExternal: false,
      resolvedPath: 'src/components/ui/index.ts',
    });
    expect(bySpec.get('src/lib/api')).toMatchObject({
      isLocal: true,
      isExternal: false,
      resolvedPath: 'src/lib/api.ts',
    });
    expect(bySpec.get('@/lib/types')).toMatchObject({
      isLocal: true,
      typeOnly: true,
      resolvedPath: 'src/lib/types.ts',
    });
    expect(bySpec.get('@acme/shared')).toMatchObject({
      isExternal: true,
      isLocal: false,
      resolvedPath: 'packages/shared/src/index.ts',
    });

    // Build graph with all local files
    const summaries: FileSummary[] = [appSummary];
    for (const rel of ['src/components/ui/index.ts', 'src/components/ui/Button.tsx', 'src/lib/api.ts', 'src/lib/types.ts']) {
      const p = parseSourceFile(rel, fs.readFileSync(path.join(dir, rel), 'utf8'));
      if (p.ok) {
        const s = summarizeParsedFile(p);
        s.imports = resolveFileImports(rel, s.imports, resolver);
        summaries.push(s);
      }
    }

    const graph = buildDependencyGraph(summaries);
    expect(graph.nodes).toEqual([
      'src/App.tsx',
      'src/components/ui/Button.tsx',
      'src/components/ui/index.ts',
      'src/lib/api.ts',
      'src/lib/types.ts',
    ]);
    expect(graph.barrelNodes.has('src/components/ui/index.ts')).toBe(true);
    expect(graph.runtimeEdges.get('src/App.tsx')).toEqual([
      'src/components/ui/index.ts',
      'src/lib/api.ts',
    ]);
    expect(graph.typeOnlyEdges.get('src/App.tsx')).toEqual(['src/lib/types.ts']);
  });
});
