import type { Confidence, FileSummary, ModuLensConfig, Severity, Violation } from '../types.js';
import { computeFingerprint } from './fingerprint.js';
import { computeStateIslands } from './state-islands.js';

export const HOOK_SOUP_VERSION = '0.1.0';
export const HOOK_SOUP_PENALTY = 30;

const PRIMITIVE_HOOK_NAMES = new Set(['useState', 'useReducer', 'useEffect', 'useLayoutEffect']);

function hasDisjointEffectPair(effectRefSets: Array<Set<string>>): boolean {
  const nonEmpty = effectRefSets.filter((s) => s.size > 0);
  for (let i = 0; i < nonEmpty.length; i++) {
    for (let j = i + 1; j < nonEmpty.length; j++) {
      const a = nonEmpty[i]!;
      const b = nonEmpty[j]!;
      let sharesAny = false;
      for (const item of a) {
        if (b.has(item)) {
          sharesAny = true;
          break;
        }
      }
      if (!sharesAny) {
        return true;
      }
    }
  }
  return false;
}

export function runHookSoupRule(
  summary: FileSummary,
  config: ModuLensConfig,
  severity: Severity
): Violation[] {
  const violations: Violation[] = [];
  const { hookSoupEffects, hookSoupTotalHooks } = config.thresholds;

  for (const comp of summary.components) {
    const effects = comp.hookCalls.filter((h) => h.category === 'effect');
    const primitiveHooks = comp.hookCalls.filter((h) => PRIMITIVE_HOOK_NAMES.has(h.name));
    const { islands } = computeStateIslands(comp);

    // Build state + prop + ref identifier vocabulary for disjointness check
    const trackedIds = new Set<string>([...comp.propNames, ...comp.refNames]);
    for (const b of comp.stateBindings) {
      for (const v of b.valueVars) trackedIds.add(v);
      for (const s of b.setterVars) trackedIds.add(s);
      for (const r of b.returnedVars) trackedIds.add(r);
    }

    const effectStatePropSets = effects.map((eff) => {
      const refs = new Set<string>();
      for (const id of [...eff.bodyRefs, ...eff.depsRefs, ...eff.setterCalls]) {
        if (trackedIds.has(id)) {
          refs.add(id);
        }
      }
      return refs;
    });

    const disjointEffects = hasDisjointEffectPair(effectStatePropSets);
    let confidence: Confidence | null = null;

    if (effects.length >= hookSoupEffects && disjointEffects) {
      confidence = 'high';
    } else if (
      effects.length >= 2 &&
      primitiveHooks.length >= hookSoupTotalHooks &&
      islands.length >= 2
    ) {
      confidence = 'medium';
    }

    if (!confidence) continue;

    const structureHash = `${effects.length}:${primitiveHooks.length}:${islands.length}:${disjointEffects}`;
    const islandWord = islands.length === 1 ? 'state island' : 'state islands';
    const title =
      islands.length === 0
        ? `Component "${comp.name}" bundles ${effects.length} effects across ${primitiveHooks.length} primitive hooks`
        : `Component "${comp.name}" bundles ${effects.length} effects across ${islands.length} ${islandWord}`;

    violations.push({
      ruleId: 'hook-soup',
      ruleVersion: HOOK_SOUP_VERSION,
      filePath: summary.filePath,
      startLine: comp.startLine,
      endLine: comp.endLine,
      symbol: comp.name,
      severity,
      confidence,
      title,
      description:
        confidence === 'high'
          ? `${effects.length} effect hooks touch disjoint state/prop sets across ${primitiveHooks.length} primitive hooks.`
          : `${primitiveHooks.length} primitive hooks span ${islands.length} independent ${islandWord}.`,
      recommendation:
        'Group each independent effect and its state bindings into a dedicated custom hook (e.g. useXxx) or split the component.',
      metrics: {
        effectCount: effects.length,
        primitiveHookCount: primitiveHooks.length,
        islandCount: islands.length,
        disjointEffects,
      },
      fingerprint: computeFingerprint('hook-soup', summary.filePath, comp.name, structureHash),
    });
  }

  return violations;
}
