---
name: verify-cohescan-suite
description: >-
  Runs and audits the complete Cohescan v0.1 verification suite across fixtures,
  parse robustness, import resolution, determinism, security sandboxing, scoring
  math, and CLI exit codes. Use before milestones, PRs, or releases.
---

# Verify Cohescan v0.1 Test Suite

Use this workflow to validate every acceptance criterion in Sections 11 and 13 of `rules.md`.

## Steps

1. **Run Unit & Fixture Tests**
   - Execute `npx vitest run` and confirm all rule `positive/`, `negative/`, and edge fixtures pass.
   - Verify no rule relies on relaxed assertions or skipped tests.

2. **Check Parse Robustness & Import Resolution**
   - Confirm fixtures cover TS generics, decorators, JSX namespaces, `satisfies`, `.mjs`/`.cjs`, and malformed syntax files (must appear in `skipped` with a reason and never crash).
   - Confirm resolution tests cover `tsconfig.json` `paths`, `baseUrl`, `@/` aliases, directory `index`/barrel files, and local workspace `package.json` `exports`.

3. **Verify Byte-Identical Determinism**
   - Run the determinism suite: shuffle file discovery order, repeat runs, and compare Windows-style vs POSIX path inputs.
   - Diff the `--format json` output across runs; the diff must be completely empty, with zero timestamps, zero absolute paths, and sorted `(severity, filePath, startLine, ruleId)` violations.

4. **Verify Static-Only Security Guarantees**
   - Run the security suite against a fixture containing a malicious `postinstall`, a throwing `next.config.js`, an exfiltrating module on import, and symlinks pointing outside the project root.
   - Assert zero project code execution, zero network calls (network stubbed at test level), and zero external symlink traversal.

5. **Verify Scoring Edge Cases & CLI Exit Codes**
   - Check scoring table tests: `N = 0` (prints `"Not enough React components to score"`, exits `0`), per-file `debt_f` cap (`1000`), highest-penalty-per-component deduplication, `cycles` cap (`3000`), `--strict` half-penalty medium findings, and suppressed findings excluded from score.
   - Build the CLI (`npm run build`) and invoke the built binary against Next.js App Router, Next.js Pages Router, and Vite fixtures to assert exit codes: `0` (pass / `N=0`), `1` (`--ci` score `< min-score` or critical finding), `2` (invalid config/args).

## Validation

- Report exact pass/fail counts per suite (`fixtures`, `parse`, `resolution`, `determinism`, `security`, `scoring`, `integration`) and confirm `npx`-style execution on the built bundle succeeds.
