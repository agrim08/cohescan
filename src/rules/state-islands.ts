import { compareDeterministic } from '../core/discover.js';
import type { ComponentSummary, StateBinding, StateIsland } from '../types.js';

export interface IslandAnalysisResult {
  eligibleBindings: StateBinding[];
  islands: StateIsland[];
  mediumEdges: Array<[string, string]>;
}

function getAllBindingNames(binding: StateBinding): string[] {
  return Array.from(
    new Set([...binding.valueVars, ...binding.setterVars, ...binding.returnedVars])
  );
}

function isBindingRead(binding: StateBinding, comp: ComponentSummary, allOtherBindings: StateBinding[]): boolean {
  const readNames = new Set(binding.valueVars);
  if (readNames.size === 0) return false;

  for (const fn of comp.scopeFunctions) {
    if (fn.referencedIds.some((id) => readNames.has(id))) return true;
  }
  for (const hook of comp.hookCalls) {
    if (
      hook.bodyRefs.some((id) => readNames.has(id)) ||
      hook.depsRefs.some((id) => readNames.has(id))
    ) {
      return true;
    }
  }
  for (const jsx of comp.jsxSubtrees) {
    if (jsx.referencedIds.some((id) => readNames.has(id))) return true;
  }
  for (const other of allOtherBindings) {
    if (other.id !== binding.id && other.initializerRefs.some((id) => readNames.has(id))) {
      return true;
    }
  }
  return false;
}

function isBindingWritten(binding: StateBinding, comp: ComponentSummary): boolean {
  if (binding.setterVars.length === 0) return false;
  const setterSet = new Set(binding.setterVars);

  for (const fn of comp.scopeFunctions) {
    if (fn.setterCalls.some((s) => setterSet.has(s))) return true;
  }
  for (const hook of comp.hookCalls) {
    if (hook.setterCalls.some((s) => setterSet.has(s))) return true;
  }
  for (const call of comp.calls) {
    if (call.flowsToSetter && setterSet.has(call.flowsToSetter)) return true;
  }
  return false;
}

function getBindingDisplayLabel(binding: StateBinding): string {
  if (binding.valueVars.length > 0) return binding.valueVars[0]!;
  if (binding.returnedVars.length > 0) return binding.returnedVars[0]!;
  return binding.hookName;
}

export function computeStateIslands(comp: ComponentSummary): IslandAnalysisResult {
  const eligibleBindings = comp.stateBindings.filter(
    (b) => isBindingRead(b, comp, comp.stateBindings) && isBindingWritten(b, comp)
  );

  if (eligibleBindings.length === 0) {
    return { eligibleBindings: [], islands: [], mediumEdges: [] };
  }

  const adj = new Map<string, Set<string>>();
  const lineSpans = new Map<string, { min: number; max: number }>();
  const bindingNames = new Map<string, Set<string>>();
  const bindingSetters = new Map<string, Set<string>>();

  for (const b of eligibleBindings) {
    adj.set(b.id, new Set());
    lineSpans.set(b.id, { min: b.line, max: b.line });
    bindingNames.set(b.id, new Set(getAllBindingNames(b)));
    bindingSetters.set(b.id, new Set(b.setterVars));
  }

  const ids = eligibleBindings.map((b) => b.id).sort(compareDeterministic);

  // Propagate derived render variables (e.g. `const { derived } = helper(stateA)`)
  // so effects/memos referencing `derived` link back to `stateA`.
  const effectiveNames = new Map<string, Set<string>>();
  for (const id of ids) {
    effectiveNames.set(id, new Set(bindingNames.get(id)!));
  }
  const derivedScopes = comp.scopeFunctions.filter((fn) => fn.kind === 'derived');
  for (let pass = 0; pass < 2; pass++) {
    for (const fn of derivedScopes) {
      const targets = fn.definedIds && fn.definedIds.length > 0 ? fn.definedIds : [fn.name];
      if (targets.length === 0) continue;
      const refs = new Set(fn.referencedIds);
      for (const id of ids) {
        const names = effectiveNames.get(id)!;
        if (Array.from(names).some((n) => refs.has(n))) {
          for (const t of targets) {
            if (t && t !== 'derived') names.add(t);
          }
        }
      }
    }
  }

  function addHighEdge(a: string, b: string, touchStart?: number, touchEnd?: number): void {
    if (a === b) return;
    adj.get(a)?.add(b);
    adj.get(b)?.add(a);
    if (touchStart !== undefined && touchEnd !== undefined) {
      for (const id of [a, b]) {
        const span = lineSpans.get(id)!;
        span.min = Math.min(span.min, touchStart);
        span.max = Math.max(span.max, touchEnd);
      }
    }
  }

  // Rule 1: Setters of both nodes called inside the same function (handler, effect, callback)
  for (const fn of comp.scopeFunctions) {
    const calledSet = new Set(fn.setterCalls);
    const touching = ids.filter((id) =>
      Array.from(bindingSetters.get(id)!).some((s) => calledSet.has(s))
    );
    for (let i = 0; i < touching.length; i++) {
      for (let j = i + 1; j < touching.length; j++) {
        addHighEdge(touching[i]!, touching[j]!, fn.startLine, fn.endLine);
      }
    }
  }

  // Rule 2: Both nodes referenced in the same effect body or dependency array
  for (const hook of comp.hookCalls) {
    if (hook.category !== 'effect') continue;
    const refs = new Set([...hook.bodyRefs, ...hook.depsRefs, ...hook.setterCalls]);
    const touching = ids.filter((id) =>
      Array.from(effectiveNames.get(id)!).some((n) => refs.has(n))
    );
    for (let i = 0; i < touching.length; i++) {
      for (let j = i + 1; j < touching.length; j++) {
        addHighEdge(touching[i]!, touching[j]!, hook.line, hook.endLine);
      }
    }
  }

  // Rule 3: Both nodes referenced in the same derived expression (useMemo, useCallback, render const)
  for (const fn of comp.scopeFunctions) {
    if (fn.kind !== 'derived') continue;
    const refs = new Set(fn.referencedIds);
    const touching = ids.filter((id) =>
      Array.from(effectiveNames.get(id)!).some((n) => refs.has(n))
    );
    for (let i = 0; i < touching.length; i++) {
      for (let j = i + 1; j < touching.length; j++) {
        addHighEdge(touching[i]!, touching[j]!, fn.startLine, fn.endLine);
      }
    }
  }

  // Rule 4: One node's value is used in another node's initializer
  for (const target of eligibleBindings) {
    const initSet = new Set(target.initializerRefs);
    for (const source of eligibleBindings) {
      if (source.id === target.id) continue;
      const sourceNames = bindingNames.get(source.id)!;
      if (Array.from(sourceNames).some((n) => initSet.has(n))) {
        addHighEdge(source.id, target.id, Math.min(source.line, target.line), Math.max(source.line, target.line));
      }
    }
  }

  // Medium edges (recorded only, do NOT merge islands)
  const mediumEdges: Array<[string, string]> = [];
  for (const jsx of comp.jsxSubtrees) {
    const refs = new Set(jsx.referencedIds);
    const touching = ids.filter((id) =>
      Array.from(bindingNames.get(id)!).some((n) => refs.has(n))
    );
    for (let i = 0; i < touching.length; i++) {
      for (let j = i + 1; j < touching.length; j++) {
        mediumEdges.push([touching[i]!, touching[j]!]);
      }
    }
  }

  // Connected components via deterministic BFS
  const byId = new Map(eligibleBindings.map((b) => [b.id, b]));
  const visited = new Set<string>();
  const islands: StateIsland[] = [];

  for (const startId of ids) {
    if (visited.has(startId)) continue;
    const queue = [startId];
    visited.add(startId);
    const memberIds: string[] = [];

    while (queue.length > 0) {
      const curr = queue.shift()!;
      memberIds.push(curr);
      const neighbors = Array.from(adj.get(curr) ?? []).sort(compareDeterministic);
      for (const next of neighbors) {
        if (!visited.has(next)) {
          visited.add(next);
          queue.push(next);
        }
      }
    }

    let minLine = Number.MAX_SAFE_INTEGER;
    let maxLine = 0;
    const nodeNames: string[] = [];
    for (const id of memberIds) {
      const span = lineSpans.get(id)!;
      minLine = Math.min(minLine, span.min);
      maxLine = Math.max(maxLine, span.max);
      nodeNames.push(getBindingDisplayLabel(byId.get(id)!));
    }

    islands.push({
      id: 0,
      nodes: nodeNames.sort(compareDeterministic),
      startLine: minLine,
      endLine: maxLine,
    });
  }

  islands.sort((a, b) => a.startLine - b.startLine || compareDeterministic(a.nodes.join(','), b.nodes.join(',')));
  islands.forEach((isl, idx) => {
    isl.id = idx + 1;
  });

  return { eligibleBindings, islands, mediumEdges };
}
