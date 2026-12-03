---
name: scaffold-cohescan-v01
description: >-
  Bootstraps and validates the Cohescan v0.1 repository layout, build/test tooling,
  runtime dependency budget, and milestone progression. Use when initializing the
  project or checking milestone readiness against the v0.1 PRD.
---

# Scaffold Cohescan v0.1

Use this workflow when setting up the initial `cohescan` package or auditing milestone progress against `rules.md` (Sections 6 and 12).

## Steps

1. **Confirm v0.1 Decisions Before Committing Metadata**
   - Check Section 15 of `rules.md` if `package.json` or npm publish config is being finalized (license defaulting to MIT, `cohescan` package name availability, whether `hook-soup` stays in v0.1).

2. **Initialize Package & Tooling**
   - Configure `package.json` with `"bin": { "cohescan": ... }`, ESM output via `tsup`, and tests via `vitest`.
   - Keep runtime `dependencies` at **6 or fewer**:
     - `oxc-parser` (pinned version to isolate AST shape changes)
     - `oxc-resolver`
     - `citty`
     - `picocolors`
     - `tinyglobby`
     - Optional lightweight JSON schema validator (or use hand-written validation for 5 runtime deps)
   - Place `tsup`, `vitest`, `typescript`, and `@types/node` strictly in `devDependencies`.

3. **Create the Planned Directory Layout**
   ```text
   src/
     cli/            index.ts, audit.ts, explain.ts
     core/           discover.ts, parse.ts, resolve.ts, graph.ts, summarize.ts, suppress.ts
     frameworks/     detect.ts
     rules/          registry.ts, component-bloat.ts, hook-soup.ts, fetch-in-effect.ts,
                     circular-dependency.ts, high-fan-out.ts
     scoring/        score.ts
     reporters/      terminal.ts, json.ts
     types.ts
   tests/
     fixtures/<rule>/{positive,negative}/
     integration/ determinism/ scoring/ corpus/
   ```

4. **Follow Milestone Order (Section 12)**
   - **Week 1:** Discovery, `oxc-parser` integration, per-file summaries, `oxc-resolver`, local import graph, `circular-dependency`, `high-fan-out`, JSON reporter.
   - **Week 2:** State islands algorithm (with 5+ documented realistic examples), `component-bloat`, `hook-soup`, suppression comments.
   - **Week 3:** `fetch-in-effect`, integer scoring (`s1`), terminal reporter, `--ci`/`--min-score`, `explain`, JSON config validation.
   - **Week 4:** Corpus calibration (`tests/corpus/results.json`), constant tuning, README + rule docs, `npx cohescan audit` verification.

## Validation

- Verify `dependencies` count in `package.json` is `<= 6` and no runtime dependency executes project files or touches the network.
- Run `npm run build` (`tsup`) and `npx vitest run` to confirm clean build and test execution.
