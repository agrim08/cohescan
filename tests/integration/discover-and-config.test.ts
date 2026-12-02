import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ConfigError, discoverFiles, loadConfig } from '../../src/core/discover.js';
import { detectFramework } from '../../src/frameworks/detect.js';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'modulens-phase1-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Phase 1: framework detection, config loading, and discovery', () => {
  it('detects next-app, next-pages, vite, and spa frameworks without executing files', () => {
    const nextAppDir = makeTempDir();
    fs.writeFileSync(path.join(nextAppDir, 'package.json'), JSON.stringify({ dependencies: { next: '15.0.0' } }));
    fs.mkdirSync(path.join(nextAppDir, 'src', 'app'), { recursive: true });
    expect(detectFramework(nextAppDir).framework).toBe('next-app');

    const nextPagesDir = makeTempDir();
    fs.writeFileSync(path.join(nextPagesDir, 'package.json'), JSON.stringify({ dependencies: { next: '15.0.0' } }));
    fs.mkdirSync(path.join(nextPagesDir, 'pages'), { recursive: true });
    expect(detectFramework(nextPagesDir).framework).toBe('next-pages');

    const viteDir = makeTempDir();
    fs.writeFileSync(path.join(viteDir, 'package.json'), JSON.stringify({ devDependencies: { vite: '6.0.0' } }));
    expect(detectFramework(viteDir).framework).toBe('vite');

    const spaDir = makeTempDir();
    fs.writeFileSync(path.join(spaDir, 'package.json'), JSON.stringify({ dependencies: { react: '19.0.0' } }));
    expect(detectFramework(spaDir).framework).toBe('spa');
  });

  it('rejects non-JSON configs and invalid fields with ConfigError', () => {
    const dir = makeTempDir();
    fs.writeFileSync(path.join(dir, 'modulens.config.ts'), 'export default {}');

    expect(() => loadConfig(dir, 'modulens.config.ts')).toThrow(ConfigError);

    fs.writeFileSync(path.join(dir, 'modulens.config.json'), JSON.stringify({ framework: 'remix' }));
    expect(() => loadConfig(dir)).toThrow(ConfigError);

    fs.writeFileSync(
      path.join(dir, 'modulens.config.json'),
      JSON.stringify({ rules: { 'component-bloat': 'error' } })
    );
    expect(() => loadConfig(dir)).toThrow(ConfigError);
  });

  it('loads valid modulens.config.json or package.json modulens key', () => {
    const dir = makeTempDir();
    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({
        name: 'demo',
        modulens: {
          framework: 'vite',
          thresholds: { highFanOutImports: 20 },
          rules: { 'hook-soup': 'off' },
        },
      })
    );
    const cfg = loadConfig(dir);
    expect(cfg.framework).toBe('vite');
    expect(cfg.thresholds.highFanOutImports).toBe(20);
    expect(cfg.rules['hook-soup']).toBe('off');
    expect(cfg.configHash).toHaveLength(12);
  });

  it('discovers sorted POSIX files and skips @generated headers', async () => {
    const dir = makeTempDir();
    fs.mkdirSync(path.join(dir, 'src', 'b'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'src', 'a'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'src', 'b', 'Zed.tsx'), 'export const Zed = () => <div />;');
    fs.writeFileSync(path.join(dir, 'src', 'a', 'Alpha.tsx'), 'export const Alpha = () => <div />;');
    fs.writeFileSync(
      path.join(dir, 'src', 'a', 'Gen.ts'),
      '/* @generated */\nexport const x = 1;'
    );
    fs.writeFileSync(path.join(dir, 'src', 'a', 'Alpha.test.tsx'), 'test("x", () => {})');

    const res = await discoverFiles(dir, ['src/**/*.{ts,tsx}'], ['**/*.test.*']);
    expect(res.files).toEqual(['src/a/Alpha.tsx', 'src/b/Zed.tsx']);
    expect(res.skipped).toEqual([{ path: 'src/a/Gen.ts', reason: '@generated header' }]);
  });

  it('normalizes explicit framework overrides and rejects unknown config keys', () => {
    const dir = makeTempDir();
    expect(detectFramework(dir, 'nextjs-app').framework).toBe('next-app');
    expect(detectFramework(dir, 'nextjs-pages').framework).toBe('next-pages');

    fs.writeFileSync(path.join(dir, 'modulens.config.json'), JSON.stringify({ unknownKey: true }));
    expect(() => loadConfig(dir)).toThrow(ConfigError);

    fs.writeFileSync(
      path.join(dir, 'modulens.config.json'),
      JSON.stringify({ thresholds: { componentBloatEloc: -5 } })
    );
    expect(() => loadConfig(dir)).toThrow(ConfigError);
  });

  it('skips symlinks pointing outside the audited root when symlinks are supported', async () => {
    const dir = makeTempDir();
    const outsideDir = makeTempDir();
    const outsideFile = path.join(outsideDir, 'Secret.tsx');
    fs.writeFileSync(outsideFile, 'export const Secret = () => <div />;');
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'src', 'Safe.tsx'), 'export const Safe = () => <div />;');

    let symlinkCreated = false;
    try {
      fs.symlinkSync(outsideFile, path.join(dir, 'src', 'Escape.tsx'));
      symlinkCreated = true;
    } catch {
      // Unprivileged Windows environments may disallow file symlinks without Developer Mode.
    }

    if (symlinkCreated) {
      const res = await discoverFiles(dir, ['src/**/*.{ts,tsx}'], []);
      expect(res.files).toEqual(['src/Safe.tsx']);
      expect(res.skipped).toEqual([{ path: 'src/Escape.tsx', reason: 'symlink outside root' }]);
    }
  });
});
