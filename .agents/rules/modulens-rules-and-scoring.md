---
trigger: glob
globs: "**/src/rules/**/*.ts, **/src/scoring/**/*.ts, **/src/core/summarize.ts, **/src/core/graph.ts, **/src/types.ts, **/tests/fixtures/**/*.ts, **/tests/fixtures/**/*.tsx, **/tests/scoring/**/*.ts"
---

# ModuLens Rules, State Islands & Scoring Contract

## 1. Per-File Summary & Violation Schema

- Rules operate strictly on the per-file summary (`components`, `hooks`, `stateBindings`, `referencedIdentifiers`, `jsxBranchCount`, `calls`, `imports`, `directives`) and the resolved local import graph—never raw `oxc` AST nodes and never cross-file binding inference.
- Every violation must include: `ruleId`, `ruleVersion`, `filePath` (POSIX relative), `startLine`, `endLine`, `symbol`, `severity`, `confidence` (**per violation**, `high` or `medium`—never hardcoded per rule), `title`, `description`, `recommendation`, `metrics`, and `fingerprint`.
- **Fingerprint:** `sha256(ruleId + relPath + enclosingSymbolName + normalizedStructureHash)` truncated to 16 hex characters (`circular-dependency` uses the hash of sorted member paths).

## 2. Rule Precision Invariants

- **Size/count alone never triggers:** `eLOC` and raw hook counts are corroborating signals only. Never emit a finding from line count or hook count without structural coupling/disjointness evidence.
- **State islands (`component-bloat`, `hook-soup`):**
  - Nodes: `useState`/`useReducer` bindings (value + setter) and custom hook calls (`useXyz`) returning values (merged into one node). Ignore `useRef`. Only include nodes that are both read and written.
  - High-confidence edges (count toward islands): setters called in the same function; both nodes referenced in the same effect body/deps, same derived expression (`useMemo`/`useCallback`/render `const`), or one initializes another.
  - Medium-confidence edges (recorded only, do not merge islands): influencing the same JSX subtree.
- **Exemptions to preserve:**
  - `component-bloat`: static JSX SVG subtrees count as one eLOC unit; components dominated by static object/array literals (e.g., TanStack column definitions, config tables) are exempt.
  - `fetch-in-effect`: never flag event handlers, calls inside `use*` custom hooks, `useQuery`/`useSWR`, local wrapper calls (unresolvable in v0.1), or Server Components.
  - `circular-dependency`: exclude `import type` and type-only specifiers from runtime SCCs (report type-only cycles as `info` with zero score impact). Flag barrel files when a cycle passes through one.
  - `high-fan-out`: count distinct local project modules only; exempt barrel/index files and external/type-only imports.
- Every rule must ship with `positive/`, `negative/`, and edge fixtures in `tests/fixtures/<rule>/`.

## 3. Integer Scoring (`s1`)

- Perform all arithmetic in **integer basis points** (`10000` = `100.00`). Never use floating-point accumulation before final display formatting (`round half up` to 1 decimal).
- Only `high`-confidence, non-suppressed violations count toward the score by default (`--strict` counts `medium` at half penalty).
- Per component file `f`: if multiple rules fire on the same component, only the highest `basePenalty` counts (`debt_f = min(1000, 10 * sum(basePenalty))`).
- `fileDeduction = min(7000, floor(K * sum(debt_f) / N))` (`K = 30`), `graphDeduction = min(3000, 800 * cycles)`, `scoreBp = max(0, 10000 - fileDeduction - graphDeduction)`.
- If `N === 0` (no component files), print `"Not enough React components to score"` and exit `0` without a score.
- Changing `K`, penalties, caps, or thresholds requires bumping the scoring version (`s1` -> `s2`, etc.).
