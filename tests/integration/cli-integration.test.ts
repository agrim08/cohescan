import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it } from 'vitest';
import type { AuditReport } from '../../src/types.js';

const execFileAsync = promisify(execFile);
const CLI_ENTRY = path.resolve('dist/cli/index.js');
const tempDirs: string[] = [];

function makeTempProject(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cohescan-int-'));
  tempDirs.push(dir);
  return dir;
}

async function runCli(args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, [CLI_ENTRY, ...args], {
      cwd: path.resolve('.'),
    });
    return { code: 0, stdout, stderr };
  } catch (err) {
    const e = err as { code?: number; stdout?: string; stderr?: string };
    return {
      code: typeof e.code === 'number' ? e.code : 1,
      stdout: e.stdout ?? '',
      stderr: e.stderr ?? '',
    };
  }
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('Phase 5: built CLI subprocess integration', () => {
  it('audits Next.js App Router, Next.js Pages Router, and Vite fixtures via built CLI', async () => {
    // 1. Next.js App Router
    const nextApp = makeTempProject();
    fs.mkdirSync(path.join(nextApp, 'app'), { recursive: true });
    fs.writeFileSync(
      path.join(nextApp, 'package.json'),
      JSON.stringify({ name: 'next-app-fixture', dependencies: { next: '15.0.0', react: '19.0.0' } })
    );
    fs.writeFileSync(path.join(nextApp, 'app', 'page.tsx'), 'export default function Page() { return <main>hi</main>; }');

    const appRes = await runCli(['audit', nextApp, '--format', 'json']);
    expect(appRes.code).toBe(0);
    const appJson = JSON.parse(appRes.stdout) as AuditReport;
    expect(appJson.meta.framework).toBe('next-app');
    expect(appJson.score.display).toBe('100.0');

    // 2. Next.js Pages Router
    const nextPages = makeTempProject();
    fs.mkdirSync(path.join(nextPages, 'pages'), { recursive: true });
    fs.writeFileSync(
      path.join(nextPages, 'package.json'),
      JSON.stringify({ name: 'next-pages-fixture', dependencies: { next: '15.0.0', react: '19.0.0' } })
    );
    fs.writeFileSync(path.join(nextPages, 'pages', 'index.tsx'), 'export default function Home() { return <div />; }');

    const pagesRes = await runCli(['audit', nextPages, '--format', 'json']);
    expect(pagesRes.code).toBe(0);
    const pagesJson = JSON.parse(pagesRes.stdout) as AuditReport;
    expect(pagesJson.meta.framework).toBe('next-pages');

    // 3. Vite + React
    const viteApp = makeTempProject();
    fs.mkdirSync(path.join(viteApp, 'src'), { recursive: true });
    fs.writeFileSync(
      path.join(viteApp, 'package.json'),
      JSON.stringify({ name: 'vite-fixture', dependencies: { react: '19.0.0' }, devDependencies: { vite: '6.0.0' } })
    );
    fs.writeFileSync(path.join(viteApp, 'vite.config.ts'), 'export default {};');
    fs.writeFileSync(path.join(viteApp, 'src', 'App.tsx'), 'export function App() { return <div>vite</div>; }');

    const viteRes = await runCli(['audit', viteApp, '--format', 'json']);
    expect(viteRes.code).toBe(0);
    const viteJson = JSON.parse(viteRes.stdout) as AuditReport;
    expect(viteJson.meta.framework).toBe('vite');
  });

  it('enforces CI exit code 1 on score below min-score or critical cycle, and exit code 2 on invalid usage/config', async () => {
    const dir = makeTempProject();
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'ci-fail' }));
    fs.writeFileSync(path.join(dir, 'src', 'a.ts'), "import { b } from './b'; export const a = () => b();");
    fs.writeFileSync(path.join(dir, 'src', 'b.ts'), "import { a } from './a'; export const b = () => a();");
    fs.writeFileSync(path.join(dir, 'src', 'Comp.tsx'), 'export function Comp() { return <div />; }');

    const ciFail = await runCli(['audit', dir, '--ci', '--min-score', '95']);
    expect(ciFail.code).toBe(1);

    const invalidFormat = await runCli(['audit', dir, '--format', 'xml']);
    expect(invalidFormat.code).toBe(2);

    const explainOk = await runCli(['explain', 'fetch-in-effect']);
    expect(explainOk.code).toBe(0);
    expect(explainOk.stdout).toContain('fetch-in-effect');

    const explainBad = await runCli(['explain', 'non-existent-rule']);
    expect(explainBad.code).toBe(2);
  });
});
