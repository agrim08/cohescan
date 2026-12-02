import fs from 'node:fs';
import path from 'node:path';
import { glob } from 'tinyglobby';
import type { SkippedFile } from '../types.js';
import { compareDeterministic, isInsideRoot, toPosixPath } from './discover/config.js';

export {
  ALL_RULE_IDS,
  ConfigError,
  compareDeterministic,
  computeConfigHash,
  isInsideRoot,
  loadConfig,
  toPosixPath,
} from './discover/config.js';

export function hasGeneratedHeader(content: string): boolean {
  const head = content.slice(0, 1024);
  return /(^|\r?\n)\s*(?:\/\/|\/\*|\*).*@generated\b/.test(head);
}

export interface DiscoveryResult {
  files: string[];
  skipped: SkippedFile[];
}

export async function discoverFiles(
  rootDir: string,
  include: string[],
  ignore: string[]
): Promise<DiscoveryResult> {
  const realRoot = fs.realpathSync(rootDir);
  const matched = await glob(include, {
    cwd: realRoot,
    ignore,
    onlyFiles: true,
    followSymbolicLinks: false,
  });

  const uniquePosix = Array.from(
    new Set(matched.map((p) => toPosixPath(p).replace(/^\.\//, '')))
  ).sort(compareDeterministic);

  const files: string[] = [];
  const skipped: SkippedFile[] = [];

  for (const relPosix of uniquePosix) {
    const fullPath = path.join(realRoot, ...relPosix.split('/'));
    let lstat: fs.Stats;
    try {
      lstat = fs.lstatSync(fullPath);
    } catch {
      skipped.push({ path: relPosix, reason: 'unreadable file' });
      continue;
    }

    if (lstat.isSymbolicLink()) {
      let realTarget: string;
      try {
        realTarget = fs.realpathSync(fullPath);
      } catch {
        skipped.push({ path: relPosix, reason: 'broken symlink' });
        continue;
      }
      if (!isInsideRoot(realRoot, realTarget)) {
        skipped.push({ path: relPosix, reason: 'symlink outside root' });
        continue;
      }
    }

    try {
      const fd = fs.openSync(fullPath, 'r');
      try {
        const buffer = Buffer.alloc(1024);
        const bytesRead = fs.readSync(fd, buffer, 0, 1024, 0);
        const head = buffer.toString('utf8', 0, bytesRead);
        if (hasGeneratedHeader(head)) {
          skipped.push({ path: relPosix, reason: '@generated header' });
          continue;
        }
      } finally {
        fs.closeSync(fd);
      }
    } catch {
      skipped.push({ path: relPosix, reason: 'unreadable file' });
      continue;
    }

    files.push(relPosix);
  }

  scanExternalSymlinks(realRoot, realRoot, ignore, skipped, new Set(files));

  files.sort(compareDeterministic);
  skipped.sort((a, b) => compareDeterministic(a.path, b.path));

  return { files, skipped };
}

function scanExternalSymlinks(
  realRoot: string,
  currentDir: string,
  ignore: string[],
  skipped: SkippedFile[],
  alreadyIncluded: Set<string>
): void {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(currentDir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    if (
      entry.name === 'node_modules' ||
      entry.name === '.git' ||
      entry.name === '.next' ||
      entry.name === 'dist'
    ) {
      continue;
    }
    const fullPath = path.join(currentDir, entry.name);
    const relPosix = toPosixPath(path.relative(realRoot, fullPath));

    if (entry.isSymbolicLink()) {
      let realTarget: string | null = null;
      try {
        realTarget = fs.realpathSync(fullPath);
      } catch {
        realTarget = null;
      }
      if (!realTarget || !isInsideRoot(realRoot, realTarget)) {
        if (!alreadyIncluded.has(relPosix) && !skipped.some((s) => s.path === relPosix)) {
          skipped.push({
            path: relPosix,
            reason: realTarget ? 'symlink outside root' : 'broken symlink',
          });
        }
      }
      continue;
    }

    if (entry.isDirectory()) {
      const dirIgnored = ignore.some(
        (pat) => pat.includes(`/${entry.name}/`) || pat === `**/${entry.name}/**`
      );
      if (!dirIgnored) {
        scanExternalSymlinks(realRoot, fullPath, ignore, skipped, alreadyIncluded);
      }
    }
  }
}
