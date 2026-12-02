import fs from 'node:fs';
import path from 'node:path';
import type { ConfigFramework, FrameworkKind } from '../types.js';

export const DEFAULT_INCLUDE = [
  'src/**/*.{ts,tsx,js,jsx,mjs,cjs}',
  'app/**/*.{ts,tsx,js,jsx,mjs,cjs}',
  'pages/**/*.{ts,tsx,js,jsx,mjs,cjs}',
];

export const DEFAULT_IGNORE = [
  '**/node_modules/**',
  '**/.next/**',
  '**/dist/**',
  '**/build/**',
  '**/coverage/**',
  '**/*.d.ts',
  '**/*.test.*',
  '**/*.spec.*',
  '**/*.stories.*',
];

export interface FrameworkDetectionResult {
  framework: FrameworkKind;
  defaultInclude: string[];
  defaultIgnore: string[];
}

function readPackageJsonDeps(rootDir: string): Record<string, string> {
  const pkgPath = path.join(rootDir, 'package.json');
  if (!fs.existsSync(pkgPath)) {
    return {};
  }
  try {
    const stat = fs.lstatSync(pkgPath);
    if (stat.isSymbolicLink()) {
      const realRoot = fs.realpathSync(rootDir);
      const realPkg = fs.realpathSync(pkgPath);
      if (!isPathInside(realRoot, realPkg)) {
        return {};
      }
    }
    const raw = fs.readFileSync(pkgPath, 'utf8');
    const parsed = JSON.parse(raw) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
      peerDependencies?: Record<string, string>;
    };
    return {
      ...(parsed.dependencies ?? {}),
      ...(parsed.devDependencies ?? {}),
      ...(parsed.peerDependencies ?? {}),
    };
  } catch {
    return {};
  }
}

function isPathInside(parent: string, child: string): boolean {
  const rel = path.relative(parent, child);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function hasDir(rootDir: string, ...segments: string[]): boolean {
  const target = path.join(rootDir, ...segments);
  try {
    return fs.existsSync(target) && fs.statSync(target).isDirectory();
  } catch {
    return false;
  }
}

function hasAnyFile(rootDir: string, names: string[]): boolean {
  return names.some((name) => {
    const target = path.join(rootDir, name);
    try {
      return fs.existsSync(target) && fs.statSync(target).isFile();
    } catch {
      return false;
    }
  });
}

export function normalizeConfigFramework(framework: ConfigFramework): FrameworkKind | null {
  switch (framework) {
    case 'auto':
      return null;
    case 'nextjs-app':
      return 'next-app';
    case 'nextjs-pages':
      return 'next-pages';
    case 'vite':
      return 'vite';
    case 'spa':
      return 'spa';
  }
}

export function formatFrameworkLabel(framework: FrameworkKind): string {
  switch (framework) {
    case 'next-app':
      return 'Next.js (App Router)';
    case 'next-pages':
      return 'Next.js (Pages Router)';
    case 'vite':
      return 'Vite + React';
    case 'spa':
      return 'React SPA';
  }
}

export function detectFramework(
  rootDir: string,
  configured: ConfigFramework = 'auto'
): FrameworkDetectionResult {
  const explicit = normalizeConfigFramework(configured);
  if (explicit !== null) {
    return {
      framework: explicit,
      defaultInclude: getIncludeForFramework(explicit),
      defaultIgnore: [...DEFAULT_IGNORE],
    };
  }

  const deps = readPackageJsonDeps(rootDir);
  const hasNext = 'next' in deps || hasAnyFile(rootDir, ['next.config.js', 'next.config.mjs', 'next.config.ts']);
  const hasAppRouter = hasDir(rootDir, 'app') || hasDir(rootDir, 'src', 'app');
  const hasPagesRouter = hasDir(rootDir, 'pages') || hasDir(rootDir, 'src', 'pages');

  let framework: FrameworkKind = 'spa';
  if (hasNext) {
    framework = hasAppRouter ? 'next-app' : hasPagesRouter ? 'next-pages' : 'next-app';
  } else if (
    'vite' in deps ||
    hasAnyFile(rootDir, ['vite.config.ts', 'vite.config.js', 'vite.config.mts', 'vite.config.mjs'])
  ) {
    framework = 'vite';
  }

  return {
    framework,
    defaultInclude: getIncludeForFramework(framework),
    defaultIgnore: [...DEFAULT_IGNORE],
  };
}

function getIncludeForFramework(framework: FrameworkKind): string[] {
  switch (framework) {
    case 'next-app':
      return [
        'app/**/*.{ts,tsx,js,jsx,mjs,cjs}',
        'src/**/*.{ts,tsx,js,jsx,mjs,cjs}',
        'components/**/*.{ts,tsx,js,jsx,mjs,cjs}',
        'lib/**/*.{ts,tsx,js,jsx,mjs,cjs}',
      ];
    case 'next-pages':
      return [
        'pages/**/*.{ts,tsx,js,jsx,mjs,cjs}',
        'src/**/*.{ts,tsx,js,jsx,mjs,cjs}',
        'components/**/*.{ts,tsx,js,jsx,mjs,cjs}',
        'lib/**/*.{ts,tsx,js,jsx,mjs,cjs}',
      ];
    case 'vite':
    case 'spa':
      return [...DEFAULT_INCLUDE];
  }
}
