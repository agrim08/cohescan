import type { ParsedFileSuccess } from '../parse.js';
import { getCalleeName, isNode, walkAst, type AstNode } from './ast.js';

function isStaticSvgElement(node: AstNode): boolean {
  if (node.type !== 'JSXElement') return false;
  const opening = node.openingElement;
  if (!isNode(opening) || !isNode(opening.name)) return false;
  const tagName = opening.name.type === 'JSXIdentifier' ? String(opening.name.name) : '';
  if (tagName !== 'svg') return false;

  let hasDynamicHookOrCall = false;
  walkAst(node, (inner) => {
    if (inner.type === 'CallExpression') {
      hasDynamicHookOrCall = true;
      return false;
    }
  });
  return !hasDynamicHookOrCall;
}

export function computeComponentElocAndStaticData(
  parsed: ParsedFileSuccess,
  fnNode: AstNode
): { eLoc: number; isStaticDataDominated: boolean } {
  const startLine = parsed.getLine(fnNode.start);
  const endLine = parsed.getLine(fnNode.end);

  const sliceLen = fnNode.end - fnNode.start;
  const chars = parsed.sourceText.slice(fnNode.start, fnNode.end).split('');
  for (const comment of parsed.comments) {
    if (comment.end <= fnNode.start || comment.start >= fnNode.end) continue;
    const from = Math.max(0, comment.start - fnNode.start);
    const to = Math.min(sliceLen, comment.end - fnNode.start);
    for (let i = from; i < to; i++) {
      if (chars[i] !== '\n' && chars[i] !== '\r') {
        chars[i] = ' ';
      }
    }
  }

  const maskedSlice = chars.join('');
  const lines = maskedSlice.split(/\r?\n/);
  const activeLines = new Set<number>();
  for (let i = 0; i < lines.length; i++) {
    if (lines[i]!.trim().length > 0) {
      activeLines.add(startLine + i);
    }
  }

  const excludedLines = new Set<number>();
  const svgExtraLines = new Set<number>();
  const dataLiteralLines = new Set<number>();

  walkAst(fnNode, (node) => {
    if (
      node.type === 'TSTypeAliasDeclaration' ||
      node.type === 'TSInterfaceDeclaration' ||
      node.type === 'TSEnumDeclaration'
    ) {
      const s = parsed.getLine(node.start);
      const e = parsed.getLine(node.end);
      for (let ln = s; ln <= e; ln++) excludedLines.add(ln);
      return false;
    }

    if (isStaticSvgElement(node)) {
      const s = parsed.getLine(node.start);
      const e = parsed.getLine(node.end);
      for (let ln = s + 1; ln <= e; ln++) svgExtraLines.add(ln);
      return false;
    }

    if (node.type === 'ArrayExpression' || node.type === 'ObjectExpression') {
      const s = parsed.getLine(node.start);
      const e = parsed.getLine(node.end);
      if (e - s + 1 >= 8) {
        let hasHookCall = false;
        walkAst(node, (inner) => {
          if (inner.type === 'CallExpression') {
            const name = getCalleeName(inner.callee).full;
            if (/^use[A-Z0-9]/.test(name)) {
              hasHookCall = true;
              return false;
            }
          }
        });
        if (!hasHookCall) {
          for (let ln = s; ln <= e; ln++) {
            if (activeLines.has(ln)) dataLiteralLines.add(ln);
          }
          return false;
        }
      }
    }
  });

  let eLoc = 0;
  for (const ln of activeLines) {
    if (ln >= startLine && ln <= endLine && !excludedLines.has(ln) && !svgExtraLines.has(ln)) {
      eLoc++;
    }
  }

  const dataLineCount = Array.from(dataLiteralLines).filter(
    (ln) => !excludedLines.has(ln) && !svgExtraLines.has(ln)
  ).length;

  const isStaticDataDominated =
    eLoc > 0 && (dataLineCount * 100 >= eLoc * 55 || (dataLineCount >= 20 && eLoc - dataLineCount < 60));

  return { eLoc, isStaticDataDominated };
}
