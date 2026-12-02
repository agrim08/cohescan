import type { Confidence, FileSummary, ModuLensConfig, Severity, Violation } from '../types.js';
import { computeFingerprint } from './fingerprint.js';
import { computeStateIslands } from './state-islands.js';

export const COMPONENT_BLOAT_VERSION = '0.1.0';
export const COMPONENT_BLOAT_PENALTY = 40;

export function runComponentBloatRule(
  summary: FileSummary,
  config: ModuLensConfig,
  severity: Severity
): Violation[] {
  const violations: Violation[] = [];
  const { componentBloatEloc, componentBloatMediumEloc, componentBloatIslands } = config.thresholds;

  for (const comp of summary.components) {
    if (comp.isStaticDataDominated) {
      continue;
    }

    const { islands } = computeStateIslands(comp);
    let confidence: Confidence | null = null;

    if (comp.eLoc >= componentBloatEloc && islands.length >= componentBloatIslands) {
      confidence = 'high';
    } else if (
      comp.eLoc >= componentBloatMediumEloc &&
      (comp.jsxBranchCount >= 15 || islands.length === 2)
    ) {
      confidence = 'medium';
    }

    if (!confidence) continue;

    const islandLabels = islands.map((i) => `{${i.nodes.join(', ')}}`);
    const islandWord = islands.length === 1 ? 'state island' : 'state islands';
    const recommendation =
      islandLabels.length >= 2
        ? `Extract the ${islandLabels.slice(0, 2).join(' responsibility and the ')} responsibility into separate components or custom hooks.`
        : 'Extract cohesive sub-trees and derived logic into smaller child components.';

    const structureHash = `${comp.eLoc}:${islands.length}:${comp.jsxBranchCount}:${islandLabels.join('|')}`;
    const title =
      islands.length === 0
        ? `Component "${comp.name}" spans ${comp.eLoc} eLOC with ${comp.jsxBranchCount} JSX branches`
        : `Component "${comp.name}" mixes ${islands.length} ${islandWord} across ${comp.eLoc} eLOC`;

    violations.push({
      ruleId: 'component-bloat',
      ruleVersion: COMPONENT_BLOAT_VERSION,
      filePath: summary.filePath,
      startLine: comp.startLine,
      endLine: comp.endLine,
      symbol: comp.name,
      severity,
      confidence,
      title,
      description:
        islands.length > 0
          ? `${islands.length} ${islandWord}: ${islandLabels.join(', ')} (${comp.eLoc} eLOC, ${comp.jsxBranchCount} JSX branches).`
          : `Large component (${comp.eLoc} eLOC, ${comp.jsxBranchCount} JSX branches).`,
      recommendation,
      metrics: {
        eLoc: comp.eLoc,
        islandCount: islands.length,
        jsxBranchCount: comp.jsxBranchCount,
        islands: islandLabels,
      },
      fingerprint: computeFingerprint('component-bloat', summary.filePath, comp.name, structureHash),
    });
  }

  return violations;
}
