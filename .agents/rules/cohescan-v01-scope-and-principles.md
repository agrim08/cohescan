---
trigger: always_on
---

# Cohescan v0.1 Scope & Engineering Principles

All work in this repository targets **Cohescan v0.1** (`cohescan`, CLI `npx cohescan audit`) as specified in `rules.md`.

## 1. Strict v0.1 Scope Guard

Do **not** implement deferred features unless the user explicitly expands scope. Out of v0.1 scope:
- Baseline files, SARIF or Markdown/AI reporters, score history, visualization
- Caching, worker threads, monorepo mode, `--changed`
- Cross-file type/binding inference (prop drilling, server-in-client/client-boundary rules)
- Dead-code/unused-export rules, duplication rules, Remix, Storybook awareness
- Any network access or AI in the analysis engine

If a request touches these, note it as a v0.2 candidate rather than adding it into v0.1.

## 2. Non-Negotiable Core Principles

1. **Static only (Security):** Never execute, dynamically `import()`, `require()`, or build target project code. Never load `.ts`/`.js` config files (JSON only: `cohescan.config.json` or `"cohescan"` in `package.json`). Never make network calls. Never follow symlinks outside the audited root.
2. **AST, not regex:** Parse JS/TS/JSX/TSX with `oxc-parser` and resolve imports with `oxc-resolver`. Isolate all direct `oxc` AST traversal inside `src/core/parse.ts` and `src/core/summarize.ts`.
3. **Deterministic output:** Same repo + same version must yield byte-identical JSON. Sort discovered files and graph nodes before traversal, normalize paths to POSIX (`/`), use integer math only, and never include timestamps, absolute paths, or source string literals in findings/JSON output.
4. **Minimal runtime dependencies:** Keep runtime dependencies at **6 or fewer**: `oxc-parser`, `oxc-resolver`, `citty`, `picocolors`, `tinyglobby`, and a lightweight JSON config validator (or hand-written validation). Build with `tsup`, test with `vitest`, target active Node LTS.

## 3. Architecture & Module Boundaries

Keep the codebase within the planned layout:
- `src/cli/` (`index.ts`, `audit.ts`, `explain.ts`)
- `src/core/` (`discover.ts`, `parse.ts`, `resolve.ts`, `graph.ts`, `summarize.ts`, `suppress.ts`)
- `src/frameworks/` (`detect.ts` — `next-app | next-pages | vite | spa`)
- `src/rules/` (`registry.ts`, `component-bloat.ts`, `hook-soup.ts`, `fetch-in-effect.ts`, `circular-dependency.ts`, `high-fan-out.ts`)
- `src/scoring/` (`score.ts`)
- `src/reporters/` (`terminal.ts`, `json.ts`)
- `src/types.ts`

Enforce separation of concerns:
- **Rules** only inspect per-file summaries and the import graph, and only return violations.
- **Scoring** never prints or formats terminal/JSON output.
- **Reporters** never perform AST/rule detection.
- **Framework detection** only supplies default include/ignore conventions.
