# modulens

Static structural analyzer for **React**, **Next.js** (App & Pages Router), and **Vite** codebases.

ModuLens finds two things generic linters miss without executing or building your project:
1. **Unrelated state islands inside a component** (a 400-line form with 1 cohesive state group passes; a 180-line component mixing search filters, row selection, and modal drafts gets flagged).
2. **Data fetching coupled to `useEffect`** plus runtime import cycles and high local fan-out.

---

## Quick Start

```bash
npx modulens audit
```

Real output on `mckaywrigley/chatbot-ui` (204 files, 0.8s cold):

```text
  ModuLens  v0.1.0
  Project   chatbot-ui   Framework  Next.js (App Router)
  Files     204 audited / 142 component files

  Score     46.9 / 100   Grade D

  Findings  critical 3   warning 9   advisory 2

  Top findings
  [critical] circular-dependency   components/sidebar/sidebar-switcher.tsx <-> components/utility/profile-settings.tsx <-> components/utility/theme-switcher.tsx
    Runtime import cycle: components/sidebar/sidebar-switcher.tsx <-> components/utility/profile-settings.tsx <-> components/utility/theme-switcher.tsx.
    -> Break the cycle by extracting shared code out of components/sidebar/sidebar-switcher.tsx and components/utility/profile-settings.tsx.

  [critical] circular-dependency   components/sidebar/sidebar.tsx <-> components/ui/dashboard.tsx
    Runtime import cycle: components/sidebar/sidebar.tsx <-> components/ui/dashboard.tsx.
    -> Break the cycle by extracting shared code out of components/sidebar/sidebar.tsx and components/ui/dashboard.tsx.

  [critical] circular-dependency   lib/retrieval/processing/csv.ts <-> lib/retrieval/processing/docx.ts <-> lib/retrieval/processing/index.ts <-> lib/retrieval/processing/json.ts <-> lib/retrieval/processing/md.ts <-> lib/retrieval/processing/pdf.ts <-> lib/retrieval/processing/txt.ts
    Runtime import cycle: lib/retrieval/processing/csv.ts <-> lib/retrieval/processing/docx.ts <-> lib/retrieval/processing/index.ts <-> lib/retrieval/processing/json.ts <-> lib/retrieval/processing/md.ts <-> lib/retrieval/processing/pdf.ts <-> lib/retrieval/processing/txt.ts.
    -> Break the cycle by extracting shared code out of lib/retrieval/processing/csv.ts and lib/retrieval/processing/docx.ts.

  Completed in 0.8s   (scoring s1, ruleset 0.1.0)
  Note: Score estimates structural health; it is not comparable across tools or an objective quality guarantee.
```

> **Monorepos:** `v0.1` does not auto-detect Turborepo/pnpm workspaces. Point `modulens` at each app directly (e.g. `npx modulens audit apps/web`).

---

## How to Fix What ModuLens Flags

### `component-bloat` (warning, base penalty 40)

Fires with **high** confidence at `eLOC >= 150` **and** `>= 3` independent state islands. Long cohesive components (e.g. a 600-line checkout form sharing one submit/validation flow, TanStack column definitions, or large static `<svg>` icons) are ignored.

```tsx
// Flagged: 3 unrelated state islands mixed in one component
function OrdersPage() {
  const [query, setQuery] = useState("");          // Island 1: filtering
  const [selectedIds, setSelectedIds] = useState([]); // Island 2: selection
  const [modalOpen, setModalOpen] = useState(false);  // Island 3: modal draft
  ...
}

// Clean: each state island owns its UI subtree or custom hook
function OrdersPage() {
  return (
    <>
      <OrdersFilterBar />
      <OrdersTable />
      <CreateOrderModal />
    </>
  );
}
```

### `hook-soup` (warning, base penalty 30)

Fires with **high** confidence at `>= 4` `useEffect` / `useLayoutEffect` calls where at least two touch **disjoint** state/prop/ref sets. Hooks sharing state or a `useRef` handle are not flagged.

```tsx
// Flagged: 4 unrelated effects bundled into one view
useEffect(() => { setTitle(user.name); }, [user]);
useEffect(() => { syncTheme(theme); }, [theme]);
useEffect(() => { trackPageView(); }, []);
useEffect(() => { registerShortcuts(); }, []);

// Clean: extract cohesive hooks per concern
useUserPageTitle(user);
useThemeSync(theme);
usePageViewTracking();
useKeyboardShortcuts();
```

### `fetch-in-effect` (warning, base penalty 25)

Fires with **high** confidence when `fetch`, `axios.*`, `ky`, or `ofetch` is called inside `useEffect` / `useLayoutEffect` of a component and flows (`.then` or `await`) into a state setter. Event handlers, `useQuery`/`useSWR`, Server Components, local API wrappers, and custom `use*` hooks are never flagged.

```tsx
// Flagged
function UsersList() {
  const [users, setUsers] = useState([]);
  useEffect(() => {
    fetch("/api/users").then((r) => r.json()).then(setUsers);
  }, []);
  return <ul>{users.map(...)}</ul>;
}

// Clean: move into a custom hook, data library, or Server Component
function UsersList() {
  const { data: users = [] } = useQuery({ queryKey: ["users"], queryFn: fetchUsers });
  return <ul>{users.map(...)}</ul>;
}
```

### `circular-dependency` (critical, global penalty) & `high-fan-out` (warning, base penalty 25)

- **`circular-dependency`:** Tarjan SCCs over resolved local runtime imports (type-only cycles emit `info` with `0` score impact). Barrel `index.ts` files inside a cycle are highlighted so you know where to break the loop.
- **`high-fan-out`:** Non-barrel modules importing `>= 15` distinct local modules (`high` confidence if the file contains a component, `medium` otherwise). External packages and `import type` are excluded.

---

## How State Islands Work (and What ModuLens Cannot See)

ModuLens builds a per-component graph of `useState`, `useReducer`, and custom hook bindings that are **both read and written** (`useRef`, `useContext`, `useFormContext`, read-only state, and setter-only destructurings are excluded). Two nodes merge into one island if:
- Their setters are called in the same handler, effect, callback, or render-time `if` reset block
- Both (or variables derived from them) are read in the same `useEffect` / `useMemo` / `useCallback` / render `const`
- One initializes the other

**Known blind spots in `v0.1`:**
- **No cross-file binding inference:** Props, React Context, and external stores (Zustand, Redux, Jotai) are opaque across files.
- **Opaque custom hooks & local fetch wrappers:** `useCustomHook()` is modeled as one node; `api.get()` from a local helper is not traced as a network call.
- **Single-component scope:** `useReducer` action types inside a reducer function are not analyzed individually.

---

## CLI, CI & JSON Output

```text
npx modulens audit [dir]
  --format <terminal|json>   Default: terminal
  --top <n>                  High-confidence findings shown in terminal (default: 5)
  --ci                       Exit 1 if score < --min-score or any critical finding exists
  --min-score <n>            Passing threshold 0-100 used with --ci (default: 0)
  --strict                   Include medium-confidence advisories in score at half penalty
  --config <path>            JSON config path (defaults to modulens.config.json or package.json#modulens)
  --verbose                  Show all findings, advisories, suppressed, skipped, warnings, and file debt

npx modulens explain <rule-id>
```

**Exit codes:** `0` OK (or `0` components found) | `1` CI gate failed | `2` invalid CLI args or config | `3` internal error.

```yaml
# GitHub Actions
- run: npx modulens audit --ci --min-score 75
```

<details>
<summary>Sample JSON output (<code>--format json</code>) — deterministic, no timestamps or absolute paths</summary>

`counts.critical` and `counts.warning` tally `violations[]` (high confidence, scored); `counts.advisory` tallies `advisories[]` (medium confidence, unscored unless `--strict`).

```json
{
  "meta": {
    "version": "0.1.0",
    "scoringVersion": "s1",
    "rulesetVersion": "0.1.0",
    "framework": "next-app",
    "configHash": "94e95522ec64"
  },
  "score": { "bp": 9360, "display": "93.6", "grade": "A" },
  "counts": {
    "auditedFiles": 351,
    "componentFiles": 223,
    "critical": 0,
    "warning": 2,
    "advisory": 5,
    "suppressed": 0,
    "skipped": 0
  },
  "violations": [
    {
      "ruleId": "component-bloat",
      "ruleVersion": "0.1.0",
      "filePath": "components/booking/CancelBooking.tsx",
      "startLine": 118,
      "endLine": 342,
      "symbol": "CancelBooking",
      "severity": "warning",
      "confidence": "high",
      "title": "Component \"CancelBooking\" mixes 3 state islands across 203 eLOC",
      "description": "3 state islands: {cancellationReason, internalNote}, {error, loading}, {acknowledgeCancellationNoShowFee} (203 eLOC, 16 JSX branches).",
      "recommendation": "Extract the {cancellationReason, internalNote} responsibility and the {error, loading} responsibility into separate components or custom hooks.",
      "metrics": {
        "eLoc": 203,
        "islandCount": 3,
        "jsxBranchCount": 16,
        "islands": [
          "{cancellationReason, internalNote}",
          "{error, loading}",
          "{acknowledgeCancellationNoShowFee}"
        ]
      },
      "fingerprint": "950e93fd7381368f"
    }
  ],
  "advisories": [],
  "suppressed": [],
  "skipped": [],
  "warnings": []
}
```

</details>

---

## Configuration & Suppressions

ModuLens only reads JSON configs (`modulens.config.json` or `"modulens"` in `package.json`)—it never executes `.ts`/`.js` config files or target project code. Most repos need no config; add one only to customize globs, rule levels (`off | info | warning | critical`), or thresholds:

```json
{
  "ignore": ["**/legacy/**"],
  "rules": {
    "high-fan-out": "off"
  }
}
```

<details>
<summary>All config fields &amp; defaults</summary>

- `framework`: `"auto" | "nextjs-app" | "nextjs-pages" | "vite" | "spa"` (default `"auto"`)
- `include`: defaults to `src/**`, `app/**`, `pages/**` (plus `components/**` and `lib/**` on Next.js)
- `ignore`: always ignores `node_modules`, `.next`, `dist`, `build`, `coverage`, `*.d.ts`, `*.test.*`, `*.spec.*`, `*.stories.*`, and `@generated` comment headers
- `thresholds`: `componentBloatEloc` (`150`), `componentBloatMediumEloc` (`250`), `componentBloatIslands` (`3`), `hookSoupEffects` (`4`), `hookSoupTotalHooks` (`8`), `highFanOutImports` (`15`)

</details>

Suppress individual lines or files inline (unknown rule IDs emit a warning):
- `// modulens-ignore-next-line component-bloat`
- `/* modulens-ignore-file high-fan-out */`

---

## Scoring (`s1`) & Measured Corpus Calibration

Integer basis-point math (`10000 = 100.00`), grades **A** (`>= 90`), **B** (`75–89.9`), **C** (`60–74.9`), **D** (`40–59.9`), **F** (`< 40`):
- Only the highest-penalty rule per component counts; each component file `f` is capped at `debt_f = min(1000, 10 * sum(basePenalty))` permille (`5 * basePenalty` for advisories under `--strict`).
- `fileDeduction = min(7000, floor(180 * sum(debt_f) / N))`, `graphDeduction = min(3000, 800 * cycles)`.

Evaluated across 10 open-source React targets (`5,027` files total; dataset in `tests/corpus/`):

| Target | Files | Component Files | Score | Crit / Warn / Adv | Time |
| --- | ---: | ---: | --- | --- | ---: |
| `next-commerce` | 64 | 41 | `100.0 (A)` | 0 / 0 / 1 | 0.4s |
| `shadcn-taxonomy` | 114 | 91 | `100.0 (A)` | 0 / 0 / 0 | 0.6s |
| `calcom` (`apps/web`) | 351 | 223 | `93.6 (A)` | 0 / 2 / 5 | 1.6s |
| `excalidraw-pkg` | 402 | 167 | `92.5 (A)` | 0 / 2 / 4 | 5.9s |
| `formbricks` (`apps/web`) | 1,484 | 212 | `89.8 (B)` | 0 / 4 / 6 | 4.7s |
| `dubinc` (`apps/web`) | 1,043 | 203 | `83.2 (B)` | 0 / 5 / 6 | 3.0s |
| `midday` (`apps/dashboard`) | 716 | 540 | `78.0 (B)` | 0 / 19 / 23 | 3.2s |
| `documenso` (`apps/remix`) | 606 | 528 | `62.5 (C)` | 2 / 19 / 23 | 3.4s |
| `excalidraw-app` | 43 | 15 | `52.0 (D)` | 0 / 3 / 1 | 0.7s |
| `mckay-chatbot-ui` | 204 | 142 | `46.9 (D)` | 3 / 9 / 2 | 1.0s |

Hand-labelled top-10 findings (`tests/corpus/labelled.json`): `component-bloat` **79.1%** actionable (`2.3%` wrong), `hook-soup` **81.8%** actionable (`9.1%` wrong), `circular-dependency` **71.4%** actionable (**100%** on runtime cycles, `0%` wrong), `high-fan-out` **100%** actionable (`0%` wrong), `fetch-in-effect` **0** false positives across `5,027` files.

---

## Security & License

Static-only: never runs `node_modules` scripts, never imports or evaluates target code, makes zero network calls, and skips symlinks outside the audited root.

[MIT](./LICENSE)
#   m o d u l e n s  
 