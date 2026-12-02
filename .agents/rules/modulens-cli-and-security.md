---
trigger: glob
globs: "**/src/cli/**/*.ts, **/src/reporters/**/*.ts, **/src/core/discover.ts, **/src/core/resolve.ts, **/src/core/suppress.ts, **/src/frameworks/**/*.ts"
---

# ModuLens CLI, Suppression, Resolution & Reporter Contract

## 1. CLI & Exit Codes

- Commands:
  - `modulens audit [dir]` with `--format <terminal|json>`, `--top <n>` (default `5`), `--ci`, `--min-score <n>` (default `0`), `--strict`, `--config <path>`, `--verbose`
  - `modulens explain <rule-id>`
- Exit codes are strict:
  - `0`: OK (including `N === 0` no-component repos)
  - `1`: CI gate failed (`--ci` with score `< min-score` or any `critical` finding)
  - `2`: Usage or config validation error
  - `3`: Unexpected internal error

## 2. Discovery, Resolution & Config Security

- **Config:** Load JSON only (`modulens.config.json` or `"modulens"` key in `package.json`). Validate strictly and exit `2` with a clear message on invalid fields.
- **Defaults:** Include `src/**`, `app/**`, `pages/**` (`.ts`, `.tsx`, `.js`, `.jsx`); ignore `node_modules`, `.next`, `dist`, `build`, `coverage`, `*.d.ts`, `*.test.*`, `*.spec.*`, `*.stories.*`, and files with an `@generated` header.
- **Discovery:** Return sorted POSIX relative paths. Reject/skip symlinks resolving outside the audited project root. Never crash on syntax-error files—record them in `skipped` with a clear reason.
- **Resolution:** Support `tsconfig.json` `paths`, `baseUrl`, `@/` aliases, directory `index` / barrel files, and local workspace `package.json` `exports` (resolve but classify as external when appropriate).

## 3. Suppressions

- Support `// modulens-ignore-next-line <rule-id>` and `/* modulens-ignore-file <rule-id> */`.
- Unknown rule IDs in suppression directives must emit a warning.
- Suppressed findings are excluded from scoring and only surfaced under `--verbose` (and in JSON `suppressed`).

## 4. Reporters

- **JSON (`--format json`):** Emit `{ meta: { version, scoringVersion, rulesetVersion, framework, configHash }, score: { bp, display, grade }, counts, violations, advisories, suppressed, skipped }`.
- Sort `violations` (and `advisories`) deterministically by `(severity, filePath, startLine, ruleId)`.
- Never emit timestamps, absolute filesystem paths, or raw source string literals in JSON findings.
- **Terminal:** Clearly state that the score estimates structural health and is not a universal quality guarantee.
