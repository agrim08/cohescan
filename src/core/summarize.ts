import type { FileSummary } from '../types.js';
import type { ParsedFileSuccess } from './parse.js';
import type { AstNode } from './summarize/ast.js';
import { detectComponents, summarizeComponent } from './summarize/components.js';
import {
  extractDirectives,
  extractImportsAndBarrel,
  extractSuppressions,
} from './summarize/imports.js';

export function summarizeParsedFile(parsed: ParsedFileSuccess): FileSummary {
  const program = parsed.program as unknown as AstNode;
  const suppressions = extractSuppressions(parsed);
  const directives = extractDirectives(program);
  const { imports, isBarrel, importBindingMap } = extractImportsAndBarrel(parsed);
  const detectedComponents = detectComponents(program);

  const components = detectedComponents.map((comp) =>
    summarizeComponent(parsed, comp, importBindingMap)
  );

  const hasAsyncComponent = detectedComponents.some((c) => Boolean(c.fnNode.async));
  const isServerComponent =
    directives.includes('use server') || (!directives.includes('use client') && hasAsyncComponent);

  return {
    filePath: parsed.filePath,
    isBarrel,
    isServerComponent,
    directives,
    imports,
    components,
    suppressions,
  };
}
