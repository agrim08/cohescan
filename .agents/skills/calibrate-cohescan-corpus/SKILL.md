---
name: calibrate-cohescan-corpus
description: >-
  Executes the Section 9 corpus calibration and precision-measurement workflow
  to measure actionable rates, tune scoring constants, and lock scoring versions.
  Use when calibrating v0.1 rules or tuning scoring constants against real repos.
---

# Calibrate Cohescan Against the Corpus

Use this workflow to execute Section 9 of `rules.md` before locking scoring constants or shipping `0.1.0`.

## Target Thresholds

- **Per-rule precision:** `>= 70%` `actionable`, `<= 10%` `wrong` across hand-labelled top findings.
- **Corpus score distribution:** roughly `40` to `95`, matching intuitive structural-health ordering across the corpus.

## Steps

1. **Verify & Prepare the Corpus**
   - Confirm local checkouts exist for the approved corpus in `rules.md` Section 9 (e.g., `vercel/commerce`, `calcom/cal.com`, `dubinc/dub`, `documenso/documenso`, `formbricks/formbricks`, `shadcn-ui/taxonomy`, `midday-ai/midday`, `mckaywrigley/chatbot-ui`, `excalidraw/excalidraw`, smaller Vite repos, and dogfood repos).
   - Ensure Cohescan analyzes each repo completely offline with zero network calls or builds.

2. **Run Built CLI Across Corpus**
   - Run the built CLI with `--format json` on each corpus repo and store aggregated outputs in `tests/corpus/results.json`.
   - Check cold runtime on medium repos (~300 files) and note numbers for the README.

3. **Hand-Review & Label Top Findings**
   - Inspect the top 10 findings per repo.
   - Label every inspected finding as `actionable`, `debatable`, or `wrong` and record the labelled dataset in the repository for regression tracking.

4. **Prune or Tighten Noisy Rules**
   - Compute `actionable %` and `wrong %` per rule.
   - If any rule misses `>= 70%` actionable or exceeds `<= 10%` wrong: tighten its trigger, downgrade noisy cases to `medium` (advisory), or cut the rule rather than shipping false positives.

5. **Tune & Lock Scoring Constants**
   - Adjust `K` (initially `30`) and the cycle penalty (initially `800` bp) until corpus scores span ~40–95 cleanly.
   - If constants changed from prior baselines, bump the scoring version tag (`s1` -> `s2`, etc.) in `src/scoring/score.ts`, document the lock in `README.md`, and re-run `tests/scoring/` and `tests/corpus/` checks.

## Validation

- Confirm `tests/corpus/results.json` and labelled findings are committed and reproducible.
- Confirm every shipped rule meets `>= 70%` actionable and `<= 10%` wrong in the recorded summary.
