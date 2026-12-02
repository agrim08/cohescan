import { describe, expect, it } from 'vitest';
import { computeScore, formatScoreBp, gradeFromScoreBp } from '../../src/scoring/score.js';
import type { FileSummary, Violation } from '../../src/types.js';

function makeSummary(filePath: string, componentsCount = 1): FileSummary {
  return {
    filePath,
    isBarrel: false,
    isServerComponent: false,
    directives: [],
    imports: [],
    suppressions: [],
    components: Array.from({ length: componentsCount }, (_, idx) => ({
      name: `Comp${idx}`,
      kind: 'function',
      startLine: 1,
      endLine: 10,
      eLoc: 10,
      returnsJsx: true,
      isStaticDataDominated: false,
      jsxBranchCount: 0,
      propNames: [],
      refNames: [],
      stateBindings: [],
      hookCalls: [],
      scopeFunctions: [],
      jsxSubtrees: [],
      calls: [],
    })),
  };
}

function makeViolation(overrides: Partial<Violation>): Violation {
  return {
    ruleId: 'component-bloat',
    ruleVersion: '0.1.0',
    filePath: 'src/A.tsx',
    startLine: 1,
    endLine: 10,
    symbol: 'Comp0',
    severity: 'warning',
    confidence: 'high',
    title: 't',
    description: 'd',
    recommendation: 'r',
    metrics: {},
    fingerprint: '0123456789abcdef',
    ...overrides,
  };
}

describe('Phase 4: integer scoring (s1)', () => {
  it('returns not applicable when N === 0 component files', () => {
    const nonComp = makeSummary('src/util.ts', 0);
    const res = computeScore([nonComp], []);
    expect(res.applicable).toBe(false);
    expect(res.bp).toBeNull();
    expect(res.display).toBeNull();
    expect(res.grade).toBeNull();
  });

  it('deduplicates multiple rules on the same component by taking only the highest penalty', () => {
    const summaries = [makeSummary('src/A.tsx')];
    const violations = [
      makeViolation({ ruleId: 'component-bloat', symbol: 'Comp0' }), // penalty 40 -> 400 permille
      makeViolation({ ruleId: 'hook-soup', symbol: 'Comp0' }), // penalty 30 -> ignored for same Comp0
      makeViolation({ ruleId: 'fetch-in-effect', symbol: 'Comp0' }), // penalty 25 -> ignored for same Comp0
    ];

    const res = computeScore(summaries, violations);
    expect(res.fileDebtPermille['src/A.tsx']).toBe(400);
    // fileDeduction = floor(30 * 400 / 1) = 12000 -> capped at 7000
    expect(res.fileDeductionBp).toBe(7000);
    expect(res.bp).toBe(3000);
    expect(res.display).toBe('30.0');
    expect(res.grade).toBe('F');
  });

  it('caps per-file debt at 1000 permille even across multiple components in one file', () => {
    const summaries = [makeSummary('src/A.tsx', 4), makeSummary('src/B.tsx', 1)];
    const violations = [
      makeViolation({ ruleId: 'component-bloat', symbol: 'Comp0' }), // 400
      makeViolation({ ruleId: 'component-bloat', symbol: 'Comp1' }), // 400
      makeViolation({ ruleId: 'component-bloat', symbol: 'Comp2' }), // 400 -> total 1200 capped at 1000
    ];

    const res = computeScore(summaries, violations);
    expect(res.fileDebtPermille['src/A.tsx']).toBe(1000);
    // floor(30 * 1000 / 2) = 15000 -> capped at 7000
    expect(res.fileDeductionBp).toBe(7000);
    expect(res.bp).toBe(3000);
  });

  it('caps graphDeduction at 3000 bp and excludes type-only info cycles', () => {
    const summaries = [makeSummary('src/A.tsx')];
    const violations = [
      makeViolation({ ruleId: 'circular-dependency', severity: 'critical', metrics: { typeOnly: false } }),
      makeViolation({ ruleId: 'circular-dependency', severity: 'critical', metrics: { typeOnly: false } }),
      makeViolation({ ruleId: 'circular-dependency', severity: 'critical', metrics: { typeOnly: false } }),
      makeViolation({ ruleId: 'circular-dependency', severity: 'critical', metrics: { typeOnly: false } }),
      makeViolation({ ruleId: 'circular-dependency', severity: 'info', confidence: 'medium', metrics: { typeOnly: true } }),
    ];

    const res = computeScore(summaries, violations, { strict: true });
    expect(res.cycleCount).toBe(4);
    expect(res.graphDeductionBp).toBe(3000);
    expect(res.bp).toBe(7000);
    expect(res.display).toBe('70.0');
    expect(res.grade).toBe('C');
  });

  it('ignores medium findings by default and counts them at half penalty under --strict', () => {
    const summaries = Array.from({ length: 10 }, (_, i) => makeSummary(`src/C${i}.tsx`));
    const medium = [makeViolation({ ruleId: 'fetch-in-effect', filePath: 'src/C0.tsx', confidence: 'medium' })];

    const normal = computeScore(summaries, medium, { strict: false });
    expect(normal.bp).toBe(10000);
    expect(normal.display).toBe('100.0');
    expect(normal.grade).toBe('A');

    const strict = computeScore(summaries, medium, { strict: true });
    // half penalty of 25 -> 5 * 25 = 125 permille; floor(180 * 125 / 10) = 2250 bp -> 7750 bp -> 77.5
    expect(strict.fileDebtPermille['src/C0.tsx']).toBe(125);
    expect(strict.fileDeductionBp).toBe(2250);
    expect(strict.bp).toBe(7750);
    expect(strict.display).toBe('77.5');
    expect(strict.grade).toBe('B');
  });

  it('rounds half up to one decimal and computes grades accurately', () => {
    expect(formatScoreBp(7845)).toBe('78.5');
    expect(formatScoreBp(7844)).toBe('78.4');
    expect(formatScoreBp(8995)).toBe('90.0');
    expect(gradeFromScoreBp(8995)).toBe('A');
    expect(gradeFromScoreBp(7500)).toBe('B');
    expect(gradeFromScoreBp(6000)).toBe('C');
    expect(gradeFromScoreBp(4000)).toBe('D');
    expect(gradeFromScoreBp(3994)).toBe('F');
  });
});
