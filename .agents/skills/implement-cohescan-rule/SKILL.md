---
name: implement-cohescan-rule
description: >-
  Implements or updates one of the five Cohescan v0.1 static analysis rules with
  mandatory positive, negative, and edge fixtures, explain metadata, and
  deterministic fingerprints. Use when adding, modifying, or fixing a rule.
---

# Implement a Cohescan v0.1 Rule

Use this workflow when implementing or refining `component-bloat`, `hook-soup`, `fetch-in-effect`, `circular-dependency`, or `high-fan-out`.

## Steps

1. **Check the Rule Specification in `rules.md`**
   - Read Section 7 of `rules.md` for exact thresholds, confidence levels (`high` vs `medium`), base penalty, exemptions, and recommendation phrasing.
   - Confirm the rule needs **no** cross-file binding inference (out of scope for v0.1).

2. **Extend the Per-File Summary or Graph Contract (If Needed)**
   - If the rule needs a new syntactic signal, extract it in `src/core/parse.ts` / `src/core/summarize.ts` and expose it via typed fields in `src/types.ts`.
   - Never import or traverse raw `oxc` AST types inside `src/rules/`.
   - If using state islands (`component-bloat` or `hook-soup`), share the single island-graph builder so node eligibility and edge rules stay identical.

3. **Implement the Rule Module (`src/rules/<rule-id>.ts`)**
   - Compute `confidence` per violation (`high` or `medium`).
   - Emit deterministic `fingerprint`: 16-char lowercase hex prefix of `sha256(ruleId + relPath + enclosingSymbolName + normalizedStructureHash)` (for `circular-dependency`, hash sorted member paths).
   - Populate actionable `recommendation` naming the specific state islands, barrel file, or extraction target—without embedding raw source string literals.

4. **Register Rule & Explain Documentation**
   - Register the rule in `src/rules/registry.ts` with its `ruleVersion`, default severity, and base penalty.
   - Add its `description`, `why it matters`, and bad/good examples for `cohescan explain <rule-id>` in `src/cli/explain.ts`.

5. **Write Mandatory Fixtures (`tests/fixtures/<rule-id>/`)**
   - Add **positive** fixtures (should trigger expected confidence & metrics).
   - Add **negative** fixtures (must produce zero high-confidence findings, e.g., 600-line cohesive component, TanStack column definitions, static SVG component, 6 cohesive hooks, fetch in `use*` hook / click handler / `useQuery` / Server Component / local wrapper, type-only cycles, 16 external imports, barrel file fan-out).
   - Add at least one **edge** fixture (e.g., mixed suppressions, boundary threshold, cycle through a barrel).

## Validation

- Run `npx vitest run` targeting the rule's fixture tests and `tests/determinism/`.
- Run `cohescan explain <rule-id>` to verify the help output renders cleanly.
