import type { CallSummary, FileSummary, Severity, Violation } from '../types.js';
import { computeFingerprint } from './fingerprint.js';

export const FETCH_IN_EFFECT_VERSION = '0.1.0';
export const FETCH_IN_EFFECT_PENALTY = 25;

const DIRECT_NETWORK_PACKAGES = new Set(['axios', 'ky', 'ofetch']);
const GLOBAL_FETCH_CALLEES = new Set(['fetch', 'window.fetch', 'globalThis.fetch']);

function isDirectNetworkCall(call: CallSummary): boolean {
  if (GLOBAL_FETCH_CALLEES.has(call.calleeText) && call.importedFrom === null) {
    return true;
  }
  if (call.importedFrom !== null && DIRECT_NETWORK_PACKAGES.has(call.importedFrom)) {
    return true;
  }
  if (
    call.importedFrom === null &&
    (call.rootIdentifier === 'axios' || call.rootIdentifier === 'ky' || call.rootIdentifier === 'ofetch')
  ) {
    return true;
  }
  return false;
}

export function runFetchInEffectRule(summary: FileSummary, severity: Severity): Violation[] {
  if (summary.isServerComponent) {
    return [];
  }

  const violations: Violation[] = [];

  for (const comp of summary.components) {
    if (!comp.returnsJsx) continue;

    const highMatches = comp.calls.filter(
      (c) =>
        isDirectNetworkCall(c) &&
        c.inEffect &&
        !c.inHookFunction &&
        !c.inEventHandler &&
        c.flowsToSetter !== null
    );

    if (highMatches.length > 0) {
      for (const call of highMatches) {
        const structureHash = `high:${call.calleeText}:${call.flowsToSetter}:${call.line}`;
        violations.push({
          ruleId: 'fetch-in-effect',
          ruleVersion: FETCH_IN_EFFECT_VERSION,
          filePath: summary.filePath,
          startLine: call.line,
          endLine: call.line,
          symbol: comp.name,
          severity,
          confidence: 'high',
          title: `Network call "${call.calleeText}" inside effect updates "${call.flowsToSetter}" in "${comp.name}"`,
          description: `Direct network call "${call.calleeText}" inside useEffect/useLayoutEffect flows into state setter "${call.flowsToSetter}".`,
          recommendation: `Extract the effect and "${call.flowsToSetter}" state into a custom use* hook, or switch to a data library (useQuery/useSWR) or Server Component fetch.`,
          metrics: {
            callee: call.calleeText,
            targetSetter: call.flowsToSetter ?? '',
            callSiteCount: highMatches.length,
          },
          fingerprint: computeFingerprint('fetch-in-effect', summary.filePath, comp.name, structureHash),
        });
      }
      continue;
    }

    const networkSites = comp.calls.filter((c) => isDirectNetworkCall(c) && !c.inHookFunction);
    const distinctLines = Array.from(new Set(networkSites.map((c) => c.line)));
    if (distinctLines.length >= 3) {
      const structureHash = `medium:${distinctLines.length}:${networkSites.map((c) => c.calleeText).join(',')}`;
      violations.push({
        ruleId: 'fetch-in-effect',
        ruleVersion: FETCH_IN_EFFECT_VERSION,
        filePath: summary.filePath,
        startLine: comp.startLine,
        endLine: comp.endLine,
        symbol: comp.name,
        severity,
        confidence: 'medium',
        title: `Component "${comp.name}" contains ${distinctLines.length} direct network call sites`,
        description: `${distinctLines.length} direct network call sites inside "${comp.name}" suggest data-fetching logic is coupled to UI.`,
        recommendation:
          'Move data-fetching calls into dedicated custom hooks or a data-fetching library (useQuery/useSWR).',
        metrics: {
          callSiteCount: distinctLines.length,
        },
        fingerprint: computeFingerprint('fetch-in-effect', summary.filePath, comp.name, structureHash),
      });
    }
  }

  return violations;
}
