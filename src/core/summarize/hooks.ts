import type {
  HookCallSummary,
  ScopeFunctionSummary,
  StateBinding,
} from '../../types.js';
import type { ParsedFileSuccess } from '../parse.js';
import {
  BUILTIN_DERIVED_HOOKS,
  BUILTIN_EFFECT_HOOKS,
  BUILTIN_REF_HOOKS,
  BUILTIN_STATE_HOOKS,
  DATA_LIBRARY_HOOKS,
  OTHER_BUILTIN_HOOKS,
  classifyHookCategory,
  collectReferencedIdentifiers,
  extractBindingIdentifiers,
  getCalleeName,
  getHookBaseName,
  isFunctionNode,
  isNode,
  unwrapExpression,
  walkAst,
  type AstNode,
} from './ast.js';

export interface HookCollectionResult {
  stateBindings: StateBinding[];
  hookCalls: HookCallSummary[];
  scopeFunctions: ScopeFunctionSummary[];
  knownSetters: Set<string>;
  refNames: string[];
}

export function collectSetterCalls(root: unknown, knownSetters: Set<string>): string[] {
  const called = new Set<string>();
  walkAst(root, (node) => {
    if (node.type === 'CallExpression') {
      const callee = unwrapExpression(node.callee);
      if (callee?.type === 'Identifier' && knownSetters.has(String(callee.name))) {
        called.add(String(callee.name));
      }
    }
  });
  return Array.from(called);
}

export function collectHooksAndScopes(
  parsed: ParsedFileSuccess,
  bodyStatements: AstNode[]
): HookCollectionResult {
  const stateBindings: StateBinding[] = [];
  const hookCalls: HookCallSummary[] = [];
  const scopeFunctions: ScopeFunctionSummary[] = [];
  const knownSetters = new Set<string>();
  const refNames: string[] = [];
  let bindingCounter = 0;
  let hookCounter = 0;

  function registerStateOrCustomHook(
    hookName: string,
    callNode: AstNode,
    boundPattern: AstNode | null
  ): void {
    const line = parsed.getLine(callNode.start);
    const category = classifyHookCategory(hookName);
    const hookId = `hook_${++hookCounter}`;

    if (category === 'state') {
      const vars = boundPattern ? extractBindingIdentifiers(boundPattern) : [];
      const valueVars = vars.length > 0 ? [vars[0]!] : [];
      const setterVars = vars.length > 1 ? [vars[1]!] : [];
      for (const s of setterVars) knownSetters.add(s);

      const initNode = Array.isArray(callNode.arguments) ? callNode.arguments[0] : null;
      const initializerRefs = initNode ? collectReferencedIdentifiers(initNode) : [];

      stateBindings.push({
        id: `state_${++bindingCounter}`,
        kind: hookName === 'useReducer' ? 'useReducer' : 'useState',
        hookName,
        valueVars,
        setterVars,
        returnedVars: vars,
        initializerRefs,
        line,
      });

      hookCalls.push({
        id: hookId,
        name: hookName,
        category: 'state',
        line,
        endLine: parsed.getLine(callNode.end),
        depsRefs: [],
        bodyRefs: initializerRefs,
        setterCalls: [],
        isDataLibrary: false,
      });
      return;
    }

    if (category === 'custom') {
      const returnedVars = boundPattern ? extractBindingIdentifiers(boundPattern) : [];
      const setterVars = returnedVars.filter((v) =>
        /^(set|update|toggle|reset|dispatch|add|remove|clear)([A-Z_].*)?$/.test(v)
      );
      if (setterVars.length === 0 && boundPattern?.type === 'ArrayPattern' && returnedVars.length >= 2) {
        setterVars.push(returnedVars[1]!);
      }
      for (const s of setterVars) knownSetters.add(s);

      const argRefs = Array.isArray(callNode.arguments)
        ? callNode.arguments.flatMap((a: unknown) => collectReferencedIdentifiers(a))
        : [];

      if (returnedVars.length > 0) {
        stateBindings.push({
          id: `state_${++bindingCounter}`,
          kind: 'customHook',
          hookName,
          valueVars: returnedVars.filter((v) => !setterVars.includes(v)),
          setterVars,
          returnedVars,
          initializerRefs: argRefs,
          line,
        });
      }

      hookCalls.push({
        id: hookId,
        name: hookName,
        category: 'custom',
        line,
        endLine: parsed.getLine(callNode.end),
        depsRefs: [],
        bodyRefs: argRefs,
        setterCalls: [],
        isDataLibrary: DATA_LIBRARY_HOOKS.has(hookName),
      });
    }
  }

  for (const stmt of bodyStatements) {
    if (stmt.type === 'VariableDeclaration' && Array.isArray(stmt.declarations)) {
      for (const decl of stmt.declarations as AstNode[]) {
        const init = unwrapExpression(decl.init);
        if (init && init.type === 'CallExpression') {
          const hookName = getHookBaseName(getCalleeName(init.callee).full);
          if (hookName && (BUILTIN_STATE_HOOKS.has(hookName) || classifyHookCategory(hookName) === 'custom')) {
            registerStateOrCustomHook(hookName, init, isNode(decl.id) ? decl.id : null);
          }
        }
      }
    } else if (stmt.type === 'ExpressionStatement') {
      const expr = unwrapExpression(stmt.expression);
      if (expr && expr.type === 'CallExpression') {
        const hookName = getHookBaseName(getCalleeName(expr.callee).full);
        if (hookName && classifyHookCategory(hookName) === 'custom') {
          registerStateOrCustomHook(hookName, expr, null);
        }
      }
    }
  }

  for (const stmt of bodyStatements) {
    if (stmt.type === 'ExpressionStatement') {
      const expr = unwrapExpression(stmt.expression);
      if (expr?.type === 'CallExpression') {
        const hookName = getHookBaseName(getCalleeName(expr.callee).full);
        if (hookName && BUILTIN_EFFECT_HOOKS.has(hookName)) {
          const cb = Array.isArray(expr.arguments) ? unwrapExpression(expr.arguments[0]) : null;
          const deps = Array.isArray(expr.arguments) ? expr.arguments[1] : null;
          const bodyRefs = cb ? collectReferencedIdentifiers(cb) : [];
          const depsRefs = deps ? collectReferencedIdentifiers(deps) : [];
          const setterCalls = cb ? collectSetterCalls(cb, knownSetters) : [];
          const sLine = parsed.getLine(expr.start);
          const eLine = parsed.getLine(expr.end);

          hookCalls.push({
            id: `hook_${++hookCounter}`,
            name: hookName,
            category: 'effect',
            line: sLine,
            endLine: eLine,
            depsRefs,
            bodyRefs,
            setterCalls,
            isDataLibrary: false,
          });
          scopeFunctions.push({
            name: hookName,
            kind: 'effect',
            startLine: sLine,
            endLine: eLine,
            referencedIds: Array.from(new Set([...bodyRefs, ...depsRefs])),
            setterCalls,
          });
        }
      }
      continue;
    }

    if (stmt.type === 'IfStatement') {
      const setterCalls = collectSetterCalls(stmt, knownSetters);
      if (setterCalls.length >= 2) {
        scopeFunctions.push({
          name: 'render-state-adjust',
          kind: 'callback',
          startLine: parsed.getLine(stmt.start),
          endLine: parsed.getLine(stmt.end),
          referencedIds: collectReferencedIdentifiers(stmt),
          setterCalls,
        });
      }
      continue;
    }

    if (stmt.type === 'FunctionDeclaration') {
      const name = isNode(stmt.id) ? String(stmt.id.name) : 'anonymous';
      scopeFunctions.push({
        name,
        kind: 'handler',
        startLine: parsed.getLine(stmt.start),
        endLine: parsed.getLine(stmt.end),
        referencedIds: collectReferencedIdentifiers(stmt),
        setterCalls: collectSetterCalls(stmt, knownSetters),
      });
      continue;
    }

    if (stmt.type === 'VariableDeclaration' && Array.isArray(stmt.declarations)) {
      for (const decl of stmt.declarations as AstNode[]) {
        const definedIds = isNode(decl.id) ? extractBindingIdentifiers(decl.id) : [];
        const varName =
          isNode(decl.id) && decl.id.type === 'Identifier'
            ? String(decl.id.name)
            : definedIds[0] ?? 'derived';
        const init = unwrapExpression(decl.init);
        if (!init) continue;

        if (isFunctionNode(init)) {
          scopeFunctions.push({
            name: varName,
            kind: 'handler',
            startLine: parsed.getLine(decl.start),
            endLine: parsed.getLine(decl.end),
            referencedIds: collectReferencedIdentifiers(init),
            setterCalls: collectSetterCalls(init, knownSetters),
          });
          continue;
        }

        if (init.type === 'CallExpression') {
          const hookName = getHookBaseName(getCalleeName(init.callee).full);
          if (hookName) {
            if (BUILTIN_DERIVED_HOOKS.has(hookName)) {
              const cb = Array.isArray(init.arguments) ? unwrapExpression(init.arguments[0]) : null;
              const deps = Array.isArray(init.arguments) ? init.arguments[1] : null;
              const bodyRefs = cb ? collectReferencedIdentifiers(cb) : [];
              const depsRefs = deps ? collectReferencedIdentifiers(deps) : [];
              const setterCalls = cb ? collectSetterCalls(cb, knownSetters) : [];
              const sLine = parsed.getLine(init.start);
              const eLine = parsed.getLine(init.end);

              hookCalls.push({
                id: `hook_${++hookCounter}`,
                name: hookName,
                category: 'derived',
                line: sLine,
                endLine: eLine,
                depsRefs,
                bodyRefs,
                setterCalls,
                isDataLibrary: false,
              });
              scopeFunctions.push({
                name: varName,
                kind: 'derived',
                startLine: sLine,
                endLine: eLine,
                referencedIds: Array.from(new Set([...bodyRefs, ...depsRefs])),
                setterCalls,
                definedIds,
              });
            } else if (BUILTIN_REF_HOOKS.has(hookName) || OTHER_BUILTIN_HOOKS.has(hookName)) {
              if (BUILTIN_REF_HOOKS.has(hookName) && varName !== 'derived') {
                refNames.push(varName);
              }
              hookCalls.push({
                id: `hook_${++hookCounter}`,
                name: hookName,
                category: BUILTIN_REF_HOOKS.has(hookName) ? 'ref' : 'other',
                line: parsed.getLine(init.start),
                endLine: parsed.getLine(init.end),
                depsRefs: [],
                bodyRefs: collectReferencedIdentifiers(init),
                setterCalls: [],
                isDataLibrary: false,
              });
            }
            continue;
          }
        }

        const refs = collectReferencedIdentifiers(init);
        if (refs.length > 0) {
          scopeFunctions.push({
            name: varName,
            kind: 'derived',
            startLine: parsed.getLine(decl.start),
            endLine: parsed.getLine(decl.end),
            referencedIds: refs,
            setterCalls: [],
            definedIds,
          });
        }
      }
    }
  }

  return { stateBindings, hookCalls, scopeFunctions, knownSetters, refNames };
}
