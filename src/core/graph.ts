import { compareDeterministic } from './discover.js';
import type { DependencyGraph, FileSummary } from '../types.js';

export function buildDependencyGraph(summaries: FileSummary[]): DependencyGraph {
  const sortedSummaries = [...summaries].sort((a, b) =>
    compareDeterministic(a.filePath, b.filePath)
  );

  const nodes = sortedSummaries.map((s) => s.filePath);
  const nodeSet = new Set(nodes);
  const runtimeEdges = new Map<string, string[]>();
  const typeOnlyEdges = new Map<string, string[]>();
  const barrelNodes = new Set<string>();

  for (const summary of sortedSummaries) {
    if (summary.isBarrel) {
      barrelNodes.add(summary.filePath);
    }

    const runtimeTargets = new Set<string>();
    const typeOnlyTargets = new Set<string>();

    for (const imp of summary.imports) {
      if (!imp.isLocal || !imp.resolvedPath) continue;
      if (!nodeSet.has(imp.resolvedPath)) continue;

      if (imp.typeOnly) {
        typeOnlyTargets.add(imp.resolvedPath);
      } else {
        runtimeTargets.add(imp.resolvedPath);
      }
    }

    // If a module has both runtime and type-only imports of the same target,
    // keep it in runtimeEdges only.
    for (const target of runtimeTargets) {
      typeOnlyTargets.delete(target);
    }

    runtimeEdges.set(summary.filePath, Array.from(runtimeTargets).sort(compareDeterministic));
    typeOnlyEdges.set(summary.filePath, Array.from(typeOnlyTargets).sort(compareDeterministic));
  }

  return {
    nodes,
    runtimeEdges,
    typeOnlyEdges,
    barrelNodes,
  };
}
