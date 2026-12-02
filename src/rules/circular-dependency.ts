import { compareDeterministic } from '../core/discover.js';
import type { DependencyGraph, Severity, Violation } from '../types.js';
import { computeFingerprint } from './fingerprint.js';

export const CIRCULAR_DEPENDENCY_VERSION = '0.1.0';

function findStronglyConnectedComponents(
  nodes: string[],
  edges: Map<string, string[]>
): string[][] {
  let index = 0;
  const indices = new Map<string, number>();
  const lowlink = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const sccs: string[][] = [];

  function strongConnect(v: string): void {
    indices.set(v, index);
    lowlink.set(v, index);
    index++;
    stack.push(v);
    onStack.add(v);

    const neighbors = edges.get(v) ?? [];
    for (const w of neighbors) {
      if (!indices.has(w)) {
        strongConnect(w);
        lowlink.set(v, Math.min(lowlink.get(v)!, lowlink.get(w)!));
      } else if (onStack.has(w)) {
        lowlink.set(v, Math.min(lowlink.get(v)!, indices.get(w)!));
      }
    }

    if (lowlink.get(v) === indices.get(v)) {
      const component: string[] = [];
      let w: string;
      do {
        w = stack.pop()!;
        onStack.delete(w);
        component.push(w);
      } while (w !== v);

      const isSelfLoop = component.length === 1 && neighbors.includes(v);
      if (component.length >= 2 || isSelfLoop) {
        component.sort(compareDeterministic);
        sccs.push(component);
      }
    }
  }

  for (const node of nodes) {
    if (!indices.has(node)) {
      strongConnect(node);
    }
  }

  sccs.sort((a, b) => compareDeterministic(a[0]!, b[0]!));
  return sccs;
}

function buildCombinedEdges(graph: DependencyGraph): Map<string, string[]> {
  const combined = new Map<string, string[]>();
  for (const node of graph.nodes) {
    const rt = graph.runtimeEdges.get(node) ?? [];
    const tp = graph.typeOnlyEdges.get(node) ?? [];
    combined.set(node, Array.from(new Set([...rt, ...tp])).sort(compareDeterministic));
  }
  return combined;
}

export function runCircularDependencyRule(
  graph: DependencyGraph,
  severity: Severity
): Violation[] {
  const violations: Violation[] = [];
  const runtimeSccs = findStronglyConnectedComponents(graph.nodes, graph.runtimeEdges);
  const runtimeKeys = new Set(runtimeSccs.map((c) => c.join('->')));

  for (const members of runtimeSccs) {
    const barrels = members.filter((m) => graph.barrelNodes.has(m));
    const cycleDisplay = members.join(' <-> ');
    const recommendation =
      barrels.length > 0
        ? `Break the cycle at the barrel file ${barrels[0]}.`
        : `Break the cycle by extracting shared code out of ${members[0]} and ${members[1] ?? members[0]}.`;

    violations.push({
      ruleId: 'circular-dependency',
      ruleVersion: CIRCULAR_DEPENDENCY_VERSION,
      filePath: members[0]!,
      startLine: 1,
      endLine: 1,
      symbol: 'module-graph',
      severity,
      confidence: 'high',
      title:
        barrels.length > 0
          ? `Circular dependency (${members.length} modules) passes through barrel ${barrels[0]}`
          : `Circular dependency across ${members.length} modules`,
      description: `Runtime import cycle: ${cycleDisplay}.`,
      recommendation,
      metrics: {
        cycleLength: members.length,
        members,
        barrels,
        typeOnly: false,
      },
      fingerprint: computeFingerprint('circular-dependency', members[0]!, 'module-graph', members.join('->')),
    });
  }

  // Type-only cycles (reported as info, zero score impact)
  const combinedSccs = findStronglyConnectedComponents(graph.nodes, buildCombinedEdges(graph));
  for (const members of combinedSccs) {
    const key = members.join('->');
    if (runtimeKeys.has(key)) continue;

    violations.push({
      ruleId: 'circular-dependency',
      ruleVersion: CIRCULAR_DEPENDENCY_VERSION,
      filePath: members[0]!,
      startLine: 1,
      endLine: 1,
      symbol: 'module-graph',
      severity: 'info',
      confidence: 'medium',
      title: `Type-only circular import across ${members.length} modules`,
      description: `Type-only import cycle (no runtime impact): ${members.join(' <-> ')}.`,
      recommendation: 'Move shared TypeScript types into a dedicated types module if clearer layering is desired.',
      metrics: {
        cycleLength: members.length,
        members,
        barrels: [],
        typeOnly: true,
      },
      fingerprint: computeFingerprint(
        'circular-dependency',
        members[0]!,
        'module-graph',
        `type:${key}`
      ),
    });
  }

  return violations;
}
