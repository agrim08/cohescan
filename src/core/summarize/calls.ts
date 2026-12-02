import type { CallSummary } from '../../types.js';
import type { ParsedFileSuccess } from '../parse.js';
import {
  BUILTIN_EFFECT_HOOKS,
  collectReferencedIdentifiers,
  getCalleeName,
  getChildNodes,
  getHookBaseName,
  isFunctionNode,
  isNode,
  unwrapExpression,
  walkAst,
  type AstNode,
} from './ast.js';

interface CallContext {
  inEffect: boolean;
  inHookFunction: boolean;
  inEventHandler: boolean;
  effectVarsToSetters: Map<string, string>;
}

function findSetterInChain(knownSetters: Set<string>, ancestors: AstNode[]): string | null {
  for (let i = ancestors.length - 1; i >= 0; i--) {
    const parent = ancestors[i]!;
    if (parent.type === 'CallExpression') {
      const callee = getCalleeName(parent.callee);
      if (knownSetters.has(callee.full)) {
        return callee.full;
      }
      if (parent.callee?.type === 'MemberExpression' && parent.callee.property?.name === 'then') {
        for (const arg of parent.arguments ?? []) {
          const u = unwrapExpression(arg);
          if (u?.type === 'Identifier' && knownSetters.has(String(u.name))) {
            return String(u.name);
          }
          if (u && isFunctionNode(u)) {
            let found: string | null = null;
            walkAst(u, (inner) => {
              if (inner.type === 'CallExpression') {
                const c = getCalleeName(inner.callee).full;
                if (knownSetters.has(c)) {
                  found = c;
                  return false;
                }
              }
            });
            if (found) return found;
          }
        }
      }
    }
    if (parent.type === 'BlockStatement' || parent.type === 'FunctionDeclaration') {
      break;
    }
  }
  return null;
}

function buildEffectVarFlowMap(effectBody: AstNode, knownSetters: Set<string>): Map<string, string> {
  const varFlow = new Map<string, string>();
  const aliases = new Map<string, string[]>();

  walkAst(effectBody, (node) => {
    if (
      node.type === 'VariableDeclarator' &&
      isNode(node.id) &&
      node.id.type === 'Identifier' &&
      isNode(node.init)
    ) {
      const targetVar = String(node.id.name);
      const refs = collectReferencedIdentifiers(node.init);
      if (refs.length > 0) {
        aliases.set(targetVar, refs);
      }
    } else if (node.type === 'CallExpression') {
      const calleeName = getCalleeName(node.callee).full;
      if (knownSetters.has(calleeName) && Array.isArray(node.arguments)) {
        for (const arg of node.arguments) {
          for (const ref of collectReferencedIdentifiers(arg)) {
            varFlow.set(ref, calleeName);
          }
        }
      }
    }
  });

  for (let pass = 0; pass < 3; pass++) {
    for (const [derived, sources] of aliases.entries()) {
      const setter = varFlow.get(derived);
      if (setter) {
        for (const src of sources) {
          if (!varFlow.has(src)) {
            varFlow.set(src, setter);
          }
        }
      }
    }
  }

  return varFlow;
}

export function collectCallsWithContext(
  parsed: ParsedFileSuccess,
  rootNode: AstNode,
  importBindingMap: Map<string, string>,
  knownSetters: Set<string>,
  out: CallSummary[]
): void {
  const ancestors: AstNode[] = [];
  const initialCtx: CallContext = {
    inEffect: false,
    inHookFunction: false,
    inEventHandler: false,
    effectVarsToSetters: new Map(),
  };

  function visit(node: AstNode, currentCtx: CallContext): void {
    ancestors.push(node);
    let nextCtx = currentCtx;

    if (node.type === 'JSXAttribute' && isNode(node.name)) {
      const attrName = String(node.name.name ?? '');
      if (/^on[A-Z]/.test(attrName)) {
        nextCtx = { ...currentCtx, inEventHandler: true };
      }
    } else if (node.type === 'FunctionDeclaration' && isNode(node.id)) {
      const fnName = String(node.id.name);
      if (/^use[A-Z0-9_]/.test(fnName)) {
        nextCtx = { ...currentCtx, inHookFunction: true };
      } else if (/^(handle|on)[A-Z]/.test(fnName)) {
        nextCtx = { ...currentCtx, inEventHandler: true };
      }
    } else if (
      node.type === 'VariableDeclarator' &&
      isNode(node.id) &&
      node.id.type === 'Identifier' &&
      isFunctionNode(unwrapExpression(node.init))
    ) {
      const varName = String(node.id.name);
      if (/^use[A-Z0-9_]/.test(varName)) {
        nextCtx = { ...currentCtx, inHookFunction: true };
      } else if (/^(handle|on)[A-Z]/.test(varName)) {
        nextCtx = { ...currentCtx, inEventHandler: true };
      }
    }

    if (node.type === 'CallExpression') {
      const { full, root } = getCalleeName(node.callee);
      const hookName = getHookBaseName(full);

      if (hookName && BUILTIN_EFFECT_HOOKS.has(hookName)) {
        const cb = Array.isArray(node.arguments) ? unwrapExpression(node.arguments[0]) : null;
        if (cb) {
          const effectVarFlow = buildEffectVarFlowMap(cb, knownSetters);
          visit(cb, {
            ...currentCtx,
            inEffect: true,
            effectVarsToSetters: effectVarFlow,
          });
        }
        ancestors.pop();
        return;
      }

      if (full) {
        let flowsToSetter = findSetterInChain(knownSetters, ancestors);
        if (!flowsToSetter && currentCtx.inEffect) {
          for (let i = ancestors.length - 2; i >= 0; i--) {
            const p = ancestors[i]!;
            if (p.type === 'VariableDeclarator' && isNode(p.id) && p.id.type === 'Identifier') {
              const target = currentCtx.effectVarsToSetters.get(String(p.id.name));
              if (target) flowsToSetter = target;
              break;
            }
            if (p.type === 'BlockStatement' || p.type === 'ExpressionStatement') {
              break;
            }
          }
        }

        out.push({
          calleeText: full,
          rootIdentifier: root,
          importedFrom: root ? (importBindingMap.get(root) ?? null) : null,
          line: parsed.getLine(node.start),
          inEffect: currentCtx.inEffect,
          inHookFunction: currentCtx.inHookFunction,
          inEventHandler: currentCtx.inEventHandler,
          flowsToSetter,
        });
      }
    }

    for (const child of getChildNodes(node)) {
      visit(child, nextCtx);
    }
    ancestors.pop();
  }

  visit(rootNode, initialCtx);
}
