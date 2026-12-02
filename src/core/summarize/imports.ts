import type { ImportEntry, SuppressionDirective } from '../../types.js';
import type { ParsedFileSuccess } from '../parse.js';
import { isNode, type AstNode } from './ast.js';

export function extractSuppressions(parsed: ParsedFileSuccess): SuppressionDirective[] {
  const directives: SuppressionDirective[] = [];
  for (const comment of parsed.comments) {
    const text = comment.value.trim();
    const nextLineMatch = /^modulens-ignore-next-line\s+(.+)$/.exec(text);
    if (nextLineMatch) {
      const commentLine = parsed.getLine(comment.start);
      const tokens = nextLineMatch[1]!.split(/[\s,]+/).filter(Boolean);
      for (const token of tokens) {
        directives.push({
          line: commentLine + 1,
          scope: 'next-line',
          ruleId: token,
        });
      }
      continue;
    }

    const fileMatch = /^modulens-ignore-file\s+(.+)$/.exec(text);
    if (fileMatch) {
      const commentLine = parsed.getLine(comment.start);
      const tokens = fileMatch[1]!.split(/[\s,]+/).filter(Boolean);
      for (const token of tokens) {
        directives.push({
          line: commentLine,
          scope: 'file',
          ruleId: token,
        });
      }
    }
  }
  return directives;
}

export function isStringDirectiveStatement(stmt: AstNode): string | null {
  if (stmt.type !== 'ExpressionStatement') return null;
  if (typeof stmt.directive === 'string' && stmt.directive.length > 0) {
    return stmt.directive;
  }
  if (
    isNode(stmt.expression) &&
    (stmt.expression.type === 'Literal' || stmt.expression.type === 'StringLiteral') &&
    typeof stmt.expression.value === 'string'
  ) {
    return stmt.expression.value;
  }
  return null;
}

export function extractDirectives(program: AstNode): string[] {
  const result: string[] = [];
  if (Array.isArray(program.directives)) {
    for (const dir of program.directives) {
      if (isNode(dir) && typeof dir.directive === 'string') {
        result.push(dir.directive);
      } else if (isNode(dir) && isNode(dir.expression) && typeof dir.expression.value === 'string') {
        result.push(dir.expression.value);
      }
    }
  }
  if (result.length === 0 && Array.isArray(program.body)) {
    for (const stmt of program.body) {
      if (!isNode(stmt)) break;
      const value = isStringDirectiveStatement(stmt);
      if (value !== null) {
        result.push(value);
      } else {
        break;
      }
    }
  }
  return result;
}

export function extractImportsAndBarrel(parsed: ParsedFileSuccess): {
  imports: ImportEntry[];
  isBarrel: boolean;
  importBindingMap: Map<string, string>;
} {
  const program = parsed.program as unknown as AstNode;
  const body = Array.isArray(program.body) ? (program.body as AstNode[]) : [];
  const imports: ImportEntry[] = [];
  const importBindingMap = new Map<string, string>();
  const importedLocalNames = new Set<string>();

  let hasReExport = false;
  let hasRuntimeLogic = false;

  for (const stmt of body) {
    if (stmt.type === 'ImportDeclaration') {
      const specifier = String(stmt.source?.value ?? '');
      const specifiers = Array.isArray(stmt.specifiers) ? (stmt.specifiers as AstNode[]) : [];
      const isDeclTypeOnly = stmt.importKind === 'type';
      const allSpecifiersTypeOnly =
        specifiers.length > 0 && specifiers.every((s) => s.importKind === 'type');
      const typeOnly = isDeclTypeOnly || allSpecifiersTypeOnly;

      const importedNames: string[] = [];
      let defaultImport: string | undefined;
      let namespaceImport: string | undefined;

      for (const spec of specifiers) {
        const localName = isNode(spec.local) ? String(spec.local.name) : '';
        if (localName && !typeOnly && spec.importKind !== 'type') {
          importBindingMap.set(localName, specifier);
          importedLocalNames.add(localName);
        }
        if (spec.type === 'ImportDefaultSpecifier') {
          defaultImport = localName;
        } else if (spec.type === 'ImportNamespaceSpecifier') {
          namespaceImport = localName;
        } else if (spec.type === 'ImportSpecifier') {
          const importedName = isNode(spec.imported)
            ? String(spec.imported.name ?? spec.imported.value ?? '')
            : localName;
          if (importedName && (typeOnly || spec.importKind !== 'type')) {
            importedNames.push(importedName);
          }
        }
      }

      imports.push({
        specifier,
        resolvedPath: null,
        isLocal: false,
        isExternal: false,
        typeOnly,
        isReExport: false,
        importedNames,
        defaultImport,
        namespaceImport,
        line: parsed.getLine(stmt.start),
      });
      continue;
    }

    if (stmt.type === 'ExportAllDeclaration') {
      hasReExport = true;
      const specifier = String(stmt.source?.value ?? '');
      imports.push({
        specifier,
        resolvedPath: null,
        isLocal: false,
        isExternal: false,
        typeOnly: stmt.exportKind === 'type',
        isReExport: true,
        importedNames: ['*'],
        line: parsed.getLine(stmt.start),
      });
      continue;
    }

    if (stmt.type === 'ExportNamedDeclaration') {
      if (isNode(stmt.source)) {
        hasReExport = true;
        const specifier = String(stmt.source.value ?? '');
        const specifiers = Array.isArray(stmt.specifiers) ? (stmt.specifiers as AstNode[]) : [];
        const allType =
          stmt.exportKind === 'type' ||
          (specifiers.length > 0 && specifiers.every((s) => s.exportKind === 'type'));
        const importedNames = specifiers
          .map((s) => (isNode(s.local) ? String(s.local.name ?? s.local.value ?? '') : ''))
          .filter(Boolean);
        imports.push({
          specifier,
          resolvedPath: null,
          isLocal: false,
          isExternal: false,
          typeOnly: allType,
          isReExport: true,
          importedNames,
          line: parsed.getLine(stmt.start),
        });
        continue;
      }

      if (stmt.exportKind === 'type') continue;

      if (!stmt.declaration && Array.isArray(stmt.specifiers)) {
        const allFromImports = (stmt.specifiers as AstNode[]).every(
          (s) => isNode(s.local) && importedLocalNames.has(String(s.local.name))
        );
        if (allFromImports) {
          hasReExport = true;
          continue;
        }
      }

      hasRuntimeLogic = true;
      continue;
    }

    if (
      stmt.type === 'TSTypeAliasDeclaration' ||
      stmt.type === 'TSInterfaceDeclaration' ||
      stmt.type === 'EmptyStatement' ||
      isStringDirectiveStatement(stmt) !== null
    ) {
      continue;
    }

    hasRuntimeLogic = true;
  }

  for (const dyn of parsed.module.dynamicImports) {
    const raw = parsed.sourceText.slice(dyn.moduleRequest.start, dyn.moduleRequest.end);
    const cleaned = raw.replace(/^['"`]|['"`]$/g, '');
    if (cleaned && !raw.includes('${')) {
      imports.push({
        specifier: cleaned,
        resolvedPath: null,
        isLocal: false,
        isExternal: false,
        typeOnly: false,
        isReExport: false,
        importedNames: [],
        line: parsed.getLine(dyn.start),
      });
    }
  }

  return {
    imports,
    isBarrel: hasReExport && !hasRuntimeLogic,
    importBindingMap,
  };
}
