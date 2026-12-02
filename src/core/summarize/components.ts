import type { CallSummary, ComponentSummary, JsxSubtreeRefs } from '../../types.js';
import type { ParsedFileSuccess } from '../parse.js';
import {
  collectReferencedIdentifiers,
  extractBindingIdentifiers,
  getCalleeName,
  isFunctionNode,
  isNode,
  unwrapExpression,
  walkAst,
  type AstNode,
} from './ast.js';
import { collectCallsWithContext } from './calls.js';
import { computeComponentElocAndStaticData } from './eloc.js';
import { collectHooksAndScopes, collectSetterCalls } from './hooks.js';

export interface DetectedComponentNode {
  name: string;
  kind: ComponentSummary['kind'];
  fnNode: AstNode;
  outerNode: AstNode;
}

function unwrapReactHoc(expr: AstNode | null): {
  kind: 'memo' | 'forwardRef' | null;
  fnNode: AstNode | null;
} {
  const unwrapped = unwrapExpression(expr);
  if (!unwrapped || unwrapped.type !== 'CallExpression') {
    return { kind: null, fnNode: null };
  }
  const callee = getCalleeName(unwrapped.callee).full;
  let kind: 'memo' | 'forwardRef' | null = null;
  if (callee === 'memo' || callee === 'React.memo') kind = 'memo';
  if (callee === 'forwardRef' || callee === 'React.forwardRef') kind = 'forwardRef';
  if (!kind) return { kind: null, fnNode: null };

  const firstArg = Array.isArray(unwrapped.arguments) ? unwrapExpression(unwrapped.arguments[0]) : null;
  if (isFunctionNode(firstArg)) {
    return { kind, fnNode: firstArg };
  }
  const inner = unwrapReactHoc(firstArg);
  if (inner.fnNode) {
    return { kind, fnNode: inner.fnNode };
  }
  return { kind: null, fnNode: null };
}

function functionReturnsJsx(fnNode: AstNode): boolean {
  if (fnNode.type === 'ArrowFunctionExpression' && fnNode.expression && isNode(fnNode.body)) {
    let found = false;
    walkAst(fnNode.body, (n) => {
      if (n.type === 'JSXElement' || n.type === 'JSXFragment') {
        found = true;
        return false;
      }
      if (isFunctionNode(n) && n !== fnNode) return false;
    });
    return found;
  }

  if (!isNode(fnNode.body)) return false;
  let found = false;
  walkAst(fnNode.body, (n) => {
    if (isFunctionNode(n) && n !== fnNode) return false;
    if (n.type === 'ReturnStatement' && isNode(n.argument)) {
      walkAst(n.argument, (retNode) => {
        if (retNode.type === 'JSXElement' || retNode.type === 'JSXFragment') {
          found = true;
          return false;
        }
      });
    }
  });
  return found;
}

export function detectComponents(program: AstNode): DetectedComponentNode[] {
  const components: DetectedComponentNode[] = [];
  const body = Array.isArray(program.body) ? (program.body as AstNode[]) : [];

  function inspectDecl(decl: AstNode, outerNode: AstNode): void {
    if (decl.type === 'FunctionDeclaration') {
      const name = isNode(decl.id) ? String(decl.id.name) : 'DefaultComponent';
      if ((/^[A-Z]/.test(name) || outerNode.type === 'ExportDefaultDeclaration') && functionReturnsJsx(decl)) {
        components.push({ name, kind: 'function', fnNode: decl, outerNode });
      }
      return;
    }

    if (decl.type === 'VariableDeclaration' && Array.isArray(decl.declarations)) {
      for (const v of decl.declarations as AstNode[]) {
        if (!isNode(v.id) || v.id.type !== 'Identifier') continue;
        const name = String(v.id.name);
        if (!/^[A-Z]/.test(name)) continue;
        const init = unwrapExpression(v.init);
        if (!init) continue;

        if (isFunctionNode(init) && functionReturnsJsx(init)) {
          components.push({
            name,
            kind: init.type === 'ArrowFunctionExpression' ? 'arrow' : 'function',
            fnNode: init,
            outerNode,
          });
          continue;
        }

        const hoc = unwrapReactHoc(init);
        if (hoc.kind && hoc.fnNode && functionReturnsJsx(hoc.fnNode)) {
          components.push({ name, kind: hoc.kind, fnNode: hoc.fnNode, outerNode });
        }
      }
    }
  }

  for (const stmt of body) {
    if (stmt.type === 'FunctionDeclaration' || stmt.type === 'VariableDeclaration') {
      inspectDecl(stmt, stmt);
    } else if (stmt.type === 'ExportNamedDeclaration' && isNode(stmt.declaration)) {
      inspectDecl(stmt.declaration, stmt);
    } else if (stmt.type === 'ExportDefaultDeclaration' && isNode(stmt.declaration)) {
      const inner = unwrapExpression(stmt.declaration);
      if (!inner) continue;
      if (isFunctionNode(inner) && functionReturnsJsx(inner)) {
        const name = isNode(inner.id) ? String(inner.id.name) : 'DefaultComponent';
        components.push({
          name,
          kind: inner.type === 'ArrowFunctionExpression' ? 'arrow' : 'function',
          fnNode: inner,
          outerNode: stmt,
        });
      } else {
        const hoc = unwrapReactHoc(inner);
        if (hoc.kind && hoc.fnNode && functionReturnsJsx(hoc.fnNode)) {
          const name = isNode(hoc.fnNode.id) ? String(hoc.fnNode.id.name) : 'DefaultComponent';
          components.push({ name, kind: hoc.kind, fnNode: hoc.fnNode, outerNode: stmt });
        }
      }
    }
  }

  return components;
}

export function summarizeComponent(
  parsed: ParsedFileSuccess,
  comp: DetectedComponentNode,
  importBindingMap: Map<string, string>
): ComponentSummary {
  const { fnNode, outerNode } = comp;
  const startLine = parsed.getLine(outerNode.start);
  const endLine = parsed.getLine(outerNode.end);
  const { eLoc, isStaticDataDominated } = computeComponentElocAndStaticData(parsed, fnNode);

  const propNames: string[] = [];
  if (Array.isArray(fnNode.params) && fnNode.params.length > 0) {
    extractBindingIdentifiers(fnNode.params[0], propNames);
  }

  const bodyStatements =
    isNode(fnNode.body) && Array.isArray(fnNode.body.body) ? (fnNode.body.body as AstNode[]) : [];
  const { stateBindings, hookCalls, scopeFunctions, knownSetters, refNames } = collectHooksAndScopes(
    parsed,
    bodyStatements
  );

  const jsxSubtrees: JsxSubtreeRefs[] = [];
  const calls: CallSummary[] = [];
  let jsxBranchCount = 0;

  walkAst(fnNode, (node) => {
    if (node.type === 'JSXElement' || node.type === 'JSXFragment') {
      if (node.type === 'JSXElement' && isNode(node.openingElement) && Array.isArray(node.openingElement.attributes)) {
        const attrRefs = collectReferencedIdentifiers(node.openingElement.attributes);
        if (attrRefs.length > 0) {
          jsxSubtrees.push({ line: parsed.getLine(node.start), referencedIds: attrRefs });
        }
      }
      const children = Array.isArray(node.children) ? (node.children as AstNode[]) : [];
      for (const child of children) {
        if (
          child.type === 'JSXElement' ||
          child.type === 'JSXFragment' ||
          child.type === 'JSXExpressionContainer'
        ) {
          const refs = collectReferencedIdentifiers(child);
          if (refs.length > 0) {
            jsxSubtrees.push({ line: parsed.getLine(child.start), referencedIds: refs });
          }
        }
      }

      walkAst(node, (jsxInner) => {
        if (jsxInner.type === 'ConditionalExpression') {
          jsxBranchCount++;
        } else if (
          jsxInner.type === 'LogicalExpression' &&
          (jsxInner.operator === '&&' || jsxInner.operator === '||' || jsxInner.operator === '??')
        ) {
          jsxBranchCount++;
        } else if (jsxInner.type === 'JSXAttribute' && isNode(jsxInner.name)) {
          const attrName = String(jsxInner.name.name ?? '');
          if (
            /^on[A-Z]/.test(attrName) &&
            isNode(jsxInner.value) &&
            jsxInner.value.type === 'JSXExpressionContainer'
          ) {
            const expr = unwrapExpression(jsxInner.value.expression);
            if (expr && isFunctionNode(expr)) {
              scopeFunctions.push({
                name: attrName,
                kind: 'handler',
                startLine: parsed.getLine(expr.start),
                endLine: parsed.getLine(expr.end),
                referencedIds: collectReferencedIdentifiers(expr),
                setterCalls: collectSetterCalls(expr, knownSetters),
              });
            }
          }
        }
      });
      return false;
    }
  });

  collectCallsWithContext(parsed, fnNode, importBindingMap, knownSetters, calls);

  return {
    name: comp.name,
    kind: comp.kind,
    startLine,
    endLine,
    eLoc,
    returnsJsx: true,
    isStaticDataDominated,
    jsxBranchCount,
    propNames,
    refNames,
    stateBindings,
    hookCalls,
    scopeFunctions,
    jsxSubtrees,
    calls,
  };
}
