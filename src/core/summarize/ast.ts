import { visitorKeys } from 'oxc-parser';
import type { HookCallSummary } from '../../types.js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AstNode = Record<string, any> & { type: string; start: number; end: number };

export const BUILTIN_STATE_HOOKS = new Set(['useState', 'useReducer']);
export const BUILTIN_EFFECT_HOOKS = new Set(['useEffect', 'useLayoutEffect']);
export const BUILTIN_DERIVED_HOOKS = new Set(['useMemo', 'useCallback']);
export const BUILTIN_REF_HOOKS = new Set(['useRef']);
export const OTHER_BUILTIN_HOOKS = new Set([
  'useContext',
  'useFormContext',
  'useId',
  'useTransition',
  'useDeferredValue',
  'useImperativeHandle',
  'useDebugValue',
  'useSyncExternalStore',
  'useInsertionEffect',
  'useActionState',
  'useOptimistic',
]);
export const DATA_LIBRARY_HOOKS = new Set([
  'useQuery',
  'useMutation',
  'useInfiniteQuery',
  'useSuspenseQuery',
  'useSuspenseInfiniteQuery',
  'useSWR',
  'useSWRImmutable',
  'useSWRMutation',
]);

export function isNode(value: unknown): value is AstNode {
  return (
    value !== null &&
    typeof value === 'object' &&
    typeof (value as { type?: unknown }).type === 'string' &&
    typeof (value as { start?: unknown }).start === 'number'
  );
}

export function getChildNodes(node: AstNode): AstNode[] {
  const keys = visitorKeys[node.type];
  if (!keys) return [];
  const children: AstNode[] = [];
  for (const key of keys) {
    const child = node[key];
    if (Array.isArray(child)) {
      for (const item of child) {
        if (isNode(item)) children.push(item);
      }
    } else if (isNode(child)) {
      children.push(child);
    }
  }
  return children;
}

export function walkAst(node: unknown, visitor: (n: AstNode) => boolean | void): void {
  if (!isNode(node)) return;
  const shouldDescend = visitor(node);
  if (shouldDescend === false) return;

  for (const child of getChildNodes(node)) {
    walkAst(child, visitor);
  }
}

export function unwrapExpression(node: AstNode | null | undefined): AstNode | null {
  let curr = node ?? null;
  while (
    curr &&
    (curr.type === 'ParenthesizedExpression' ||
      curr.type === 'TSAsExpression' ||
      curr.type === 'TSSatisfiesExpression' ||
      curr.type === 'TSNonNullExpression' ||
      curr.type === 'TSTypeAssertion')
  ) {
    curr = isNode(curr.expression) ? curr.expression : null;
  }
  return curr;
}

export function isFunctionNode(node: AstNode | null | undefined): boolean {
  return (
    !!node &&
    (node.type === 'FunctionDeclaration' ||
      node.type === 'FunctionExpression' ||
      node.type === 'ArrowFunctionExpression')
  );
}

export function getCalleeName(callee: AstNode | null | undefined): {
  full: string;
  root: string | null;
} {
  const expr = unwrapExpression(callee);
  if (!expr) return { full: '', root: null };

  if (expr.type === 'Identifier') {
    return { full: String(expr.name), root: String(expr.name) };
  }

  if (expr.type === 'MemberExpression' && !expr.computed) {
    const obj = getCalleeName(expr.object);
    const propName =
      isNode(expr.property) && expr.property.type === 'Identifier'
        ? String(expr.property.name)
        : '';
    if (obj.full && propName) {
      return { full: `${obj.full}.${propName}`, root: obj.root };
    }
  }

  return { full: '', root: null };
}

export function extractBindingIdentifiers(pattern: unknown, out: string[] = []): string[] {
  if (!isNode(pattern)) return out;
  switch (pattern.type) {
    case 'Identifier':
      out.push(String(pattern.name));
      break;
    case 'ObjectPattern':
      if (Array.isArray(pattern.properties)) {
        for (const prop of pattern.properties) {
          if (isNode(prop)) {
            if (prop.type === 'RestElement') {
              extractBindingIdentifiers(prop.argument, out);
            } else if (prop.type === 'Property') {
              extractBindingIdentifiers(prop.value, out);
            }
          }
        }
      }
      break;
    case 'ArrayPattern':
      if (Array.isArray(pattern.elements)) {
        for (const el of pattern.elements) {
          if (isNode(el)) {
            extractBindingIdentifiers(el, out);
          }
        }
      }
      break;
    case 'AssignmentPattern':
      extractBindingIdentifiers(pattern.left, out);
      break;
    case 'RestElement':
      extractBindingIdentifiers(pattern.argument, out);
      break;
  }
  return out;
}

export function collectReferencedIdentifiers(root: unknown): string[] {
  const refs = new Set<string>();
  walkAst(root, (node) => {
    if (
      node.type === 'TSTypeReference' ||
      node.type === 'TSInterfaceDeclaration' ||
      node.type === 'TSTypeAliasDeclaration' ||
      node.type === 'TSTypeAnnotation'
    ) {
      return false;
    }
    if (node.type === 'Identifier') {
      refs.add(String(node.name));
    } else if (node.type === 'JSXIdentifier') {
      const name = String(node.name);
      if (/^[A-Z]/.test(name)) {
        refs.add(name);
      }
    } else if (node.type === 'MemberExpression' && !node.computed) {
      walkAst(node.object, (inner) => {
        if (inner.type === 'Identifier') {
          refs.add(String(inner.name));
        }
      });
      return false;
    }
  });
  return Array.from(refs);
}

export function getHookBaseName(calleeName: string): string | null {
  const bare = calleeName.startsWith('React.') ? calleeName.slice(6) : calleeName;
  if (/^use[A-Z0-9_]/.test(bare)) {
    return bare;
  }
  return null;
}

export function classifyHookCategory(hookName: string): HookCallSummary['category'] {
  if (BUILTIN_STATE_HOOKS.has(hookName)) return 'state';
  if (BUILTIN_EFFECT_HOOKS.has(hookName)) return 'effect';
  if (BUILTIN_DERIVED_HOOKS.has(hookName)) return 'derived';
  if (BUILTIN_REF_HOOKS.has(hookName)) return 'ref';
  if (OTHER_BUILTIN_HOOKS.has(hookName)) return 'other';
  return 'custom';
}
