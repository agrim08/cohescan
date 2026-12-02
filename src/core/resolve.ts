import fs from 'node:fs';
import path from 'node:path';
import { ResolverFactory } from 'oxc-resolver';
import { isInsideRoot, toPosixPath } from './discover.js';
import type { ImportEntry } from '../types.js';

export interface ProjectResolver {
  resolveImport(fromRelPosix: string, specifier: string): ResolvedImportTarget;
}

export interface ResolvedImportTarget {
  resolvedPath: string | null;
  isLocal: boolean;
  isExternal: boolean;
}

const SOURCE_EXTENSIONS = ['.tsx', '.ts', '.jsx', '.js', '.mjs', '.cjs', '.json'];

export function createProjectResolver(rootDir: string): ProjectResolver {
  const realRoot = fs.realpathSync(rootDir);
  const rootPkgName = readPackageName(path.join(realRoot, 'package.json'));

  const factory = new ResolverFactory({
    tsconfig: 'auto',
    extensions: SOURCE_EXTENSIONS,
    extensionAlias: {
      '.js': ['.ts', '.tsx', '.js', '.jsx'],
      '.jsx': ['.tsx', '.jsx'],
      '.mjs': ['.mts', '.mjs'],
      '.cjs': ['.cts', '.cjs'],
    },
    conditionNames: ['import', 'require', 'types', 'browser', 'node', 'default'],
    mainFields: ['module', 'main'],
    mainFiles: ['index'],
    builtinModules: true,
  });

  function isWorkspaceExternalPackage(
    specifier: string,
    realTarget: string,
    packageJsonPath?: string
  ): boolean {
    if (specifier.startsWith('.') || specifier.startsWith('/')) {
      return false;
    }
    const normalizedTarget = toPosixPath(realTarget);
    if (normalizedTarget.includes('/node_modules/')) {
      return true;
    }
    if (!packageJsonPath) {
      return false;
    }
    let realPkgDir: string;
    try {
      realPkgDir = path.dirname(fs.realpathSync(packageJsonPath));
    } catch {
      return false;
    }
    if (realPkgDir === realRoot) {
      return false;
    }
    const pkgName = readPackageName(packageJsonPath);
    if (!pkgName || pkgName === rootPkgName) {
      return false;
    }
    return specifier === pkgName || specifier.startsWith(`${pkgName}/`);
  }

  return {
    resolveImport(fromRelPosix: string, specifier: string): ResolvedImportTarget {
      if (specifier.startsWith('node:')) {
        return { resolvedPath: null, isLocal: false, isExternal: true };
      }

      const absFromFile = path.join(realRoot, ...fromRelPosix.split('/'));
      const res = factory.resolveFileSync(absFromFile, specifier);

      if (res.builtin) {
        return { resolvedPath: null, isLocal: false, isExternal: true };
      }

      if (!res.path) {
        // Unresolved non-relative specifiers are treated as external packages.
        const isRelative = specifier.startsWith('.') || specifier.startsWith('/');
        return {
          resolvedPath: null,
          isLocal: false,
          isExternal: !isRelative,
        };
      }

      let realTarget: string;
      try {
        realTarget = fs.realpathSync(res.path);
      } catch {
        return { resolvedPath: null, isLocal: false, isExternal: false };
      }

      if (!isInsideRoot(realRoot, realTarget)) {
        return { resolvedPath: null, isLocal: false, isExternal: true };
      }

      const relTarget = toPosixPath(path.relative(realRoot, realTarget));
      if (relTarget.startsWith('node_modules/') || relTarget.includes('/node_modules/')) {
        return { resolvedPath: null, isLocal: false, isExternal: true };
      }

      if (isWorkspaceExternalPackage(specifier, realTarget, res.packageJsonPath)) {
        return { resolvedPath: relTarget, isLocal: false, isExternal: true };
      }

      return {
        resolvedPath: relTarget,
        isLocal: true,
        isExternal: false,
      };
    },
  };
}

function readPackageName(pkgPath: string): string | null {
  try {
    if (!fs.existsSync(pkgPath)) return null;
    const raw = fs.readFileSync(pkgPath, 'utf8');
    const parsed = JSON.parse(raw) as { name?: unknown };
    return typeof parsed.name === 'string' ? parsed.name : null;
  } catch {
    return null;
  }
}

export function resolveFileImports(
  filePath: string,
  imports: ImportEntry[],
  resolver: ProjectResolver
): ImportEntry[] {
  return imports.map((imp) => {
    const target = resolver.resolveImport(filePath, imp.specifier);
    return {
      ...imp,
      resolvedPath: target.resolvedPath,
      isLocal: target.isLocal,
      isExternal: target.isExternal,
    };
  });
}
