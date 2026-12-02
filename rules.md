# ModuLens v0.1 PRD

**Package:** `modulens` | **CLI:** `npx modulens audit` | **Target:** React + Next.js (App Router, Pages Router) + Vite React, TS/JS **Status:** Build spec for v0.1 only. The long v1.0 PRD stays as the vision doc; nothing in it is in scope unless listed here.

## 1. Goal

Ship, in about 4 weeks, a CLI that answers one question better than existing tools: **"Which components in my React codebase mix too many unrelated responsibilities, and where is my dependency graph tangled?"**

Why this is differentiated: madge, dependency-cruiser, jscpd, ESLint and knip already cover cycles, duplication, size and dead code. None of them reason about **cohesion inside a component** (state islands) or about **data fetching coupled to UI**. v0.1 leads with those. Cycles and fan-out are included because they are cheap, not because they are the pitch.

**Success for v0.1**

- Runs with zero config on a Next.js or Vite repo and prints a result in a few seconds.
- At least 70% of reported findings are judged "actionable" by the author on the calibration corpus (section 9).
- Output is deterministic: same repo + same version = byte-identical JSON.
- Published to npm and working via `npx`.

## 2. Non-goals (explicitly out of v0.1)

Baseline files, SARIF, Markdown/AI reporters, caching, worker threads, monorepo mode, `--changed`, dead-code and unused-export rules, duplication rules, prop-drilling, client-boundary rules, Remix, Storybook awareness, score history, visualization, any network access, any AI in the engine.

## 3. Principles

1. **Static only.** Never execute, import or build project code. Never touch the network.
2. **AST, not regex.** Parse with `oxc-parser`; resolve imports with `oxc-resolver`.
3. **Low false-positive rate, measured.** Not "zero". Every rule ships with positive and negative fixtures.
4. **Size alone never triggers anything.** Line count is only a corroborating signal.
5. **Only high-confidence findings affect the score.** Medium findings are shown as advisory.
6. **Deterministic.** Sorted file order, POSIX paths, integer math, no timestamps inside findings.
7. **Honest limits.** The score is an estimate of structural health, not a quality guarantee.

## 4. Users and primary flow

A developer (or a team lead) runs `npx modulens audit` in a repo root, gets a score, a short list of the worst files, and for each finding a concrete reason and a suggested extraction. In CI they run `--ci --min-score N` to stop regressions.

## 5. CLI

```
npx modulens audit [dir]
  --format <terminal|json>     default: terminal
  --top <n>                    findings shown in terminal, default 5
  --ci                         exit 1 on gate failure
  --min-score <n>              default 0 (used with --ci)
  --strict                     also count medium-confidence findings in the score
  --config <path>              default: modulens.config.json or "modulens" key in package.json
  --verbose                    list every finding, suppressed findings, skipped files
npx modulens explain <rule-id>  description, why it matters, bad/good example
```

**Exit codes:** 0 ok, 1 CI gate failed (score below min, or any critical finding), 2 usage/config error, 3 internal error.

**Config:** JSON only (`modulens.config.json`) or a `modulens` key in `package.json`. No `.ts` config, because loading it would execute project code and break principle 1. Fields: `include`, `ignore`, `framework` (`auto` | `nextjs-app` | `nextjs-pages` | `vite` | `spa`), `thresholds`, `rules` (per-rule `off` | `info` | `warning` | `critical`). Invalid config produces a clear error and exit 2.

**Suppression:** `// modulens-ignore-next-line <rule-id>` and `/* modulens-ignore-file <rule-id> */`. Unknown rule IDs in a directive are reported as warnings. Suppressed findings are excluded from the score and shown under `--verbose`.

**Defaults:** include `src/**`, `app/**`, `pages/**` (`.ts .tsx .js .jsx`); ignore `node_modules`, `.next`, `dist`, `build`, `coverage`, `*.d.ts`, `*.test.*`, `*.spec.*`, `*.stories.*`, files with a `@generated` header.

## 6. Architecture (kept small)

```
src/
  cli/            index.ts, audit.ts, explain.ts
  core/           discover.ts, parse.ts, resolve.ts, graph.ts, summarize.ts, suppress.ts
  frameworks/     detect.ts  (next-app | next-pages | vite | spa; only sets defaults + file conventions)
  rules/          registry.ts, component-bloat.ts, hook-soup.ts, fetch-in-effect.ts,
                  circular-dependency.ts, high-fan-out.ts
  scoring/        score.ts
  reporters/      terminal.ts, json.ts
  types.ts
tests/
  fixtures/<rule>/{positive,negative}/...
  integration/ determinism/ scoring/ corpus/
```

**Pipeline:** discover files (sorted) -> parse each with oxc -> build a per-file **summary** (components, hooks, bindings, calls, imports) -> resolve imports -> build graph -> run rules over summaries/graph -> apply suppressions -> score -> report.

**Boundaries:** rules only produce violations. Scoring never prints. Reporters never detect. Framework detection only supplies defaults.

**Dependencies (target: 6 or fewer runtime):** `oxc-parser`, `oxc-resolver`, `citty`, `picocolors`, `tinyglobby`, and a small JSON schema validator or hand-written validation. Build with `tsup`, test with `vitest`. Support active Node LTS.

**Per-file summary (the contract between parser and rules)**

- Components: name, kind (function / arrow / memo / forwardRef), line range, eLOC, returns JSX (bool).
- Per component: hook calls (name, args shape, line), state bindings (value var + setter var), referenced identifiers per function scope, JSX branch count, call expressions (callee text, resolved import source if any).
- Imports with resolved path, `typeOnly` flag, and external-vs-local classification.
- Directives (`"use client"`).

Cross-file inference is **not** in v0.1. Rules that need it (prop drilling, server-in-client) are deferred for that reason.

## 7. Rules (v0.1: five)

Every violation has: `ruleId`, `ruleVersion`, `filePath`, `startLine`, `endLine`, `symbol`, `severity`, `confidence` (**per violation**, not per rule), `title`, `description`, `recommendation`, `metrics`, `fingerprint`.

**Fingerprint:** `sha256(ruleId + relPath + enclosingSymbolName + normalizedStructureHash)` truncated to 16 hex chars. Not used for baselines in v0.1, but stored now so v0.2 baselines need no schema break.

### 7.1 State islands (shared algorithm for rules 1 and 2)

Purpose: detect a component holding several **unrelated** state-driven responsibilities.

1. **Nodes:** each `useState` / `useReducer` binding (value + setter treated as one node). A call to a custom hook (`useXyz`) that returns values is one node; its returned bindings are merged into it. `useRef` is not a node.
2. **Edges (high confidence, count toward islands):**
   - Setters of both nodes are called inside the same function (handler, effect, callback).
   - Both nodes are referenced in the same effect body or dependency array.
   - Both nodes are referenced in the same derived expression (`useMemo`, `useCallback`, or a `const` computed in render).
   - One node's value is used in another node's initializer.
3. **Edges (medium confidence, recorded but not counted):** both nodes influence the same JSX subtree.
4. **Eligible nodes:** only nodes that are both read and written (setter called at least once). Unwritten state is ignored.
5. **Islands** = connected components of the eligible-node graph. Report island count, and for each island list its nodes and the line span it touches.
6. **Known limits (document in README):** state passed in via props, context and external stores is invisible; custom hook internals are opaque; reducer action semantics are not analysed.

### 7.2 `component-bloat` (warning, base penalty 40)

Trigger (high confidence): **eLOC >= 150 AND islands >= 3**. Trigger (medium, advisory): eLOC >= 250 AND (JSX branch count >= 15 OR islands == 2).

eLOC = component body lines excluding blanks, comments, type/interface declarations, and static JSX SVG subtrees (counted as one unit). **Exemptions:** components whose body is dominated by a static object/array literal (column definitions, config tables); eLOC alone never fires. Recommendation names the islands: "Extract the {A, B} responsibility and the {C} responsibility into separate components or hooks."

### 7.3 `hook-soup` (warning, base penalty 30)

Trigger (high): >= 4 `useEffect`/`useLayoutEffect` calls in one component AND at least 2 of those effects touch **disjoint** state/prop sets (unrelated effects bundled together). Trigger (medium): >= 8 total primitive hooks (`useState`, `useReducer`, `useEffect`, `useLayoutEffect`) AND islands >= 2. A raw hook count never fires on its own. Components with 6 legitimate cohesive hooks must be a negative fixture.

### 7.4 `fetch-in-effect` (warning, base penalty 25)

Purpose: network access tangled into a presentation component. Detection: inside a component that returns JSX, a **direct** network call (`fetch`, `axios.*`, `ky`, `ofetch`, or a call on a binding imported from those packages) located in a `useEffect`/`useLayoutEffect` callback whose result flows (directly or through `.then` / `await`) into a state setter of the same component.

- **High:** matches the above.
- **Medium (advisory):** >= 3 distinct network call sites in one component, any location.
- **Never flagged:** calls inside event handlers on their own, calls inside functions named `use*` (custom hooks are the recommended home), data libraries (`useQuery`, `useSWR`), calls to local wrapper functions (not resolvable in v0.1, so no claim is made), Server Components. Recommendation: move the effect + state into a `useX` hook, or switch to a data library / server fetch.

### 7.5 `circular-dependency` (critical, graph-level)

Build a directed graph of local imports, **excluding `import type` and type-only specifiers**. Compute strongly connected components with Tarjan's algorithm; every SCC with 2+ nodes (or a self-loop) is one finding. Nodes sorted before traversal. Fingerprint = hash of the sorted member paths. Re-export-only barrel files are included in the graph but flagged in the message when the cycle passes through a barrel (common cause, easy fix). Type-only cycles are reported as `info`, no score impact.

### 7.6 `high-fan-out` (warning, base penalty 25)

A module importing >= 15 **distinct local project modules** (excluding external packages, type-only imports, and re-exports in barrel files). Default threshold configurable. High confidence when the module contains a component; barrel/index files are exempt.

## 8. Scoring (v0.1, deliberately simple)

All arithmetic in integers (basis points, 10000 = 100.00). Scoring version: `s1`.

**Definitions**

- `N` = number of audited **component files** (files with at least one component).
- For each component file `f`: `debt_f = min(1000, 10 * sum(basePenalty of its high-confidence violations))` (permille). If two rules fire on the same component, only the higher-penalty one counts.
- `cycles` = number of runtime SCC findings.

**Formula**

```
fileDeduction  = min(7000, floor(K * sum(debt_f) / N))        K = 30 (initial)
graphDeduction = min(3000, 800 * cycles)
scoreBp        = max(0, 10000 - fileDeduction - graphDeduction)
score          = scoreBp / 100, shown to one decimal (round half up)
```

**Why this shape:** cycles are scored globally so one critical cycle is not diluted away in a 500-file repo; component findings are scored as the share of component files affected so repos of different sizes are comparable. With the initial constants, 10% of component files carrying a bloat finding costs about 12 points.

**Rules for the score**

- Only high-confidence, non-suppressed violations count. `--strict` also counts medium (at half penalty).
- If N = 0 (no components found), print "Not enough React components to score" and exit 0 without a score.
- All constants (`K`, penalties, caps, thresholds) are **placeholders until calibration** (section 9). Changing any of them bumps the scoring version.
- Grades (provisional): A >= 90, B 75-89.9, C 60-74.9, D 40-59.9, F < 40.
- Report states plainly: score estimates structural health; it is not comparable across tools or claimed as an objective quality measure.

## 9. Calibration and validation (a required milestone, not an afterthought)

**Corpus (propose \~12; verify each still exists and builds a sensible component set):**

- Next.js App/Pages: vercel/commerce, calcom/cal.com, dubinc/dub, documenso/documenso, formbricks/formbricks, shadcn-ui/taxonomy, midday-ai/midday, mckaywrigley/chatbot-ui
- Vite/SPA: excalidraw/excalidraw, plus one or two smaller Vite + React repos
- Dogfood: your own repos (OwnYourCode, Becoming, Forma, Issue Cop) as quick sanity checks

**Procedure**

1. Run v0.1 with provisional constants on every corpus repo; store results in `tests/corpus/results.json`.
2. Hand-review the top 10 findings per repo. Label each `actionable` / `debatable` / `wrong`. Target: **>= 70% actionable, <= 10% wrong**, per rule.
3. For any rule under target: tighten the trigger, downgrade to medium, or cut it. Do not ship a noisy rule.
4. Tune `K` and the cycle penalty so scores across the corpus spread across roughly 40-95 and the ordering matches your gut ranking of which repos are healthiest. Lock constants, tag scoring `s1`.
5. Record the labelled results in the repo so future changes can be regression-checked.

## 10. Output

**Terminal (default)**

```
  ModuLens  v0.1.0
  Project   my-next-app   Framework  Next.js (App Router)
  Files     142 audited / 61 component files

  Score     78.4 / 100   Grade B

  Findings  critical 1   warning 6   advisory 9

  Top findings
  [warning] component-bloat   src/app/dashboard/Dashboard.tsx:12-318
    3 state islands: {filters, query}, {selectedRows}, {modalOpen, draft}
    -> Extract each island into its own component or hook.

  [critical] circular-dependency   src/features/users/index.ts <-> src/features/auth/session.ts
    -> Break the cycle at the barrel file src/features/users/index.ts.

  Completed in 0.9s   (scoring s1, ruleset 0.1.0)
```

**JSON** (`--format json`): `{ meta: {version, scoringVersion, rulesetVersion, framework, configHash}, score: {bp, display, grade}, counts, violations: [...], advisories: [...], suppressed: [...], skipped: [{path, reason}] }`. Violations sorted by (severity, filePath, startLine, ruleId). No timestamps or absolute paths inside findings. Source string literals are never included.

## 11. Test plan

**Fixtures (mandatory, each rule has positive + negative + one edge):**

- `component-bloat`: pos: 220-line component, 3 independent state groups. neg: 600-line component with one cohesive state group; TanStack column-definition component; large static SVG component.
- `hook-soup`: pos: 5 effects, 2 unrelated. neg: component with 6 cohesive hooks.
- `fetch-in-effect`: pos: `useEffect(() => { fetch().then(setData) })`. neg: fetch in click handler; fetch inside `useUsers` hook; `useQuery`; Server Component fetch; call to local `api.get` wrapper.
- `circular-dependency`: pos: 2-cycle, 3-cycle via barrel. neg: type-only cycle (info only), acyclic diamond.
- `high-fan-out`: pos: 16 local imports. neg: 16 external imports; barrel file.

**Other suites**

- *Parse robustness:* TS generics, decorators, JSX namespaces, `satisfies`, `.mjs/.cjs`, syntax-error files (skipped with reason, never crash).
- *Resolution:* tsconfig `paths`, baseUrl, `@/` aliases, index/barrel resolution, `package.json` exports for local workspace deps (resolve but treat as external).
- *Determinism:* shuffled file discovery order, repeated runs, Windows vs POSIX path input; JSON diff must be empty.
- *Security:* a fixture project with a malicious `postinstall`, `next.config.js` that throws, and a file that would exfiltrate on import; assert none runs and no network calls occur (stub network at test level). Assert symlinks outside root are not followed.
- *Scoring:* table-driven unit tests for formula edge cases (N = 0, capped debt, many cycles, suppressed findings).
- *Integration:* run the built CLI via `npx`-style invocation against each framework fixture; assert exit codes.

## 12. Milestones

| Week | Deliverable | Done when |
| --- | --- | --- |
| 1 | Scaffold, discovery, oxc parse, per-file summaries, resolver, graph, `circular-dependency`, `high-fan-out`, JSON reporter | Fixtures green, deterministic JSON on 3 fixtures |
| 2 | State islands, `component-bloat`, `hook-soup`, suppression comments | All positive/negative fixtures green; island algorithm documented with 5+ realistic examples |
| 3 | `fetch-in-effect`, scoring, terminal reporter, `--ci`, `explain`, config validation | End-to-end on all fixtures; exit codes correct |
| 4 | Corpus run, labelling, constant tuning, README + rule docs, npm publish (`0.1.0`) | Section 9 targets met; `npx modulens audit` works on a clean machine |

If week 2 slips, cut `hook-soup` before cutting state islands. If week 4 slips, ship as `0.1.0-beta` with the calibration status stated in the README.

## 13. Acceptance criteria

1. `npx modulens audit` works with no config on Next.js App, Next.js Pages and Vite fixtures.
2. Alias imports and barrel files resolve correctly in fixtures.
3. All five rules pass positive, negative and edge fixtures.
4. Corpus review shows each shipped rule at >= 70% actionable and <= 10% wrong; failing rules are cut or downgraded.
5. Two runs produce byte-identical JSON; shuffled discovery order does not change output.
6. `--ci --min-score` and critical findings produce correct exit codes.
7. No project code is executed and no network call is made (security tests pass).
8. Medium-sized repo (about 300 files) completes in a few seconds cold on a normal laptop; actual numbers recorded in the README. No hard performance guarantee.
9. README documents every rule, the state-island algorithm, and the limits of static analysis.
10. Published to npm and verified via `npx modulens@0.1.0 audit` on a clean environment.

## 14. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| State islands produce noisy results because of props/context/custom hooks | High-confidence edges only; thresholds tuned on corpus; ship as advisory if actionable rate < 70% |
| oxc AST shape changes between versions | Pin the version; isolate AST access in `core/parse.ts` + `summarize.ts` |
| Score feels arbitrary | Print the per-rule contribution in `--verbose`; document the formula; label it provisional |
| Scope creep from the long PRD | Section 2 is binding; anything else goes to a v0.2 list |
| Name collision on npm | Check `modulens` availability now; fall back to a scoped name (`@yourname/modulens`) while keeping the CLI name |

## 15. Decisions for you to confirm

1. **License:** MIT (default recommendation).
2. **npm name:** confirm `modulens` is free before week 1 ends.
3. **Corpus:** approve the repo list, or swap in repos you know well.
4. **Hook-soup:** keep in v0.1, or cut to protect the timeline?

## 16. v0.2 candidates (parked)

Baseline + ratchet, SARIF/Markdown reporters, prop drilling (needs cross-file binding layer), dead-code reachability, JSX/logic duplication via normalized AST hashing, caching, `--changed`.
