import { parseSync, type Comment, type EcmaScriptModule, type Program } from 'oxc-parser';
import path from 'node:path';

export interface ParsedFileSuccess {
  ok: true;
  filePath: string;
  sourceText: string;
  program: Program;
  module: EcmaScriptModule;
  comments: Comment[];
  getLine: (offset: number) => number;
}

export interface ParsedFileFailure {
  ok: false;
  filePath: string;
  reason: string;
}

export type ParsedFileResult = ParsedFileSuccess | ParsedFileFailure;

function inferParserOptions(filePath: string) {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.tsx':
      return { lang: 'tsx' as const, sourceType: 'module' as const };
    case '.ts':
    case '.mts':
    case '.cts':
      return { lang: 'ts' as const, sourceType: 'module' as const };
    case '.jsx':
      return { lang: 'jsx' as const, sourceType: 'module' as const };
    case '.mjs':
      return { lang: 'js' as const, sourceType: 'module' as const };
    case '.cjs':
      return { lang: 'js' as const, sourceType: 'commonjs' as const };
    default:
      return { lang: 'js' as const, sourceType: 'unambiguous' as const };
  }
}

export function computeLineStarts(sourceText: string): number[] {
  const starts = [0];
  for (let i = 0; i < sourceText.length; i++) {
    if (sourceText.charCodeAt(i) === 10 /* \n */) {
      starts.push(i + 1);
    }
  }
  return starts;
}

export function offsetToLine(lineStarts: number[], offset: number): number {
  let lo = 0;
  let hi = lineStarts.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (lineStarts[mid]! <= offset) {
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return Math.max(1, hi + 1);
}

export function parseSourceFile(filePath: string, sourceText: string): ParsedFileResult {
  const options = inferParserOptions(filePath);
  try {
    const result = parseSync(filePath, sourceText, {
      ...options,
      preserveParens: true,
    });

    const fatalError = result.errors.find((err) => err.severity === 'Error');
    if (fatalError) {
      return {
        ok: false,
        filePath,
        reason: `syntax error: ${fatalError.message}`,
      };
    }

    const lineStarts = computeLineStarts(sourceText);
    return {
      ok: true,
      filePath,
      sourceText,
      program: result.program,
      module: result.module,
      comments: result.comments,
      getLine: (offset: number) => offsetToLine(lineStarts, offset),
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      filePath,
      reason: `parse failure: ${message}`,
    };
  }
}
