import pc from 'picocolors';
import { ALL_RULE_IDS } from '../core/discover.js';
import { RULE_REGISTRY } from '../rules/registry.js';
import type { RuleId } from '../types.js';

export interface RuleExplanation {
  id: RuleId;
  summary: string;
  whyItMatters: string;
  triggers: string;
  badExample: string;
  goodExample: string;
  limits: string;
}

const EXPLANATIONS: Record<RuleId, RuleExplanation> = {
  'component-bloat': {
    id: 'component-bloat',
    summary: 'Detects large React components that mix multiple unrelated state islands.',
    whyItMatters:
      'Components holding disconnected state groups (e.g. search filters, row selection, and modal drafts) trigger broad re-renders and resist reuse or isolated testing.',
    triggers:
      'High: eLOC >= 150 AND >= 3 independent state islands. Medium (advisory): eLOC >= 250 AND (JSX branches >= 15 OR 2 islands). Static SVG subtrees and static data/column tables are exempt.',
    badExample: `function Dashboard() {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  // 160+ lines mixing search, table selection, and modal form
}`,
    goodExample: `function Dashboard() {
  return (
    <>
      <FilterBar />
      <ResultsTable />
      <CreateItemModal />
    </>
  );
}`,
    limits:
      'State passed via props, React context, or external stores is not linked across files in v0.1.',
  },
  'hook-soup': {
    id: 'hook-soup',
    summary: 'Detects components bundling multiple effects or hooks across disjoint state/prop sets.',
    whyItMatters:
      'Unrelated useEffect blocks in a single component obscure lifecycle ordering, duplicate cleanup logic, and make each feature harder to extract.',
    triggers:
      'High: >= 4 useEffect/useLayoutEffect calls AND >= 2 effects touch disjoint state/prop sets. Medium (advisory): >= 2 effects, >= 8 primitive hooks, AND >= 2 state islands.',
    badExample: `function ProfilePanel({ userId, theme }) {
  useEffect(() => { setUser(userId); }, [userId]);
  useEffect(() => { applyTheme(theme); }, [theme]);
  useEffect(() => { trackPage(); }, []);
  useEffect(() => { initShortcuts(); }, []);
}`,
    goodExample: `function ProfilePanel({ userId, theme }) {
  const user = useUserProfile(userId);
  useThemeSync(theme);
  useAnalyticsImpression('profile');
}`,
    limits:
      'Cohesive hooks operating on shared state are never flagged by hook count alone.',
  },
  'fetch-in-effect': {
    id: 'fetch-in-effect',
    summary: 'Detects direct network calls inside useEffect/useLayoutEffect that write back into component state.',
    whyItMatters:
      'Ad-hoc fetching inside effects couples transport, caching, race-condition handling, and UI rendering instead of delegating to hooks, data libraries, or Server Components.',
    triggers:
      'High: direct fetch/axios/ky/ofetch inside useEffect/useLayoutEffect flowing into a state setter. Medium (advisory): >= 3 direct network call sites in one component.',
    badExample: `function UsersList() {
  const [users, setUsers] = useState([]);
  useEffect(() => {
    fetch('/api/users').then((r) => r.json()).then(setUsers);
  }, []);
}`,
    goodExample: `function UsersList() {
  const users = useUsers(); // or useQuery({ queryKey: ['users'], ... })
  return <UserRows users={users} />;
}`,
    limits:
      'Event handlers on their own, custom use* hooks, useQuery/useSWR, Server Components, and unresolvable local API wrappers are never flagged.',
  },
  'circular-dependency': {
    id: 'circular-dependency',
    summary: 'Detects runtime circular import cycles (SCCs) in the local module dependency graph.',
    whyItMatters:
      'Runtime cycles cause partial module initialization bugs, hinder tree-shaking, and blur feature boundaries—especially when routed through barrel index files.',
    triggers:
      'Critical: Tarjan strongly connected component with >= 2 modules or a self-loop over runtime local imports (excluding type-only imports). Type-only cycles are reported as info only.',
    badExample: `// features/users/index.ts -> features/users/UserCard.tsx -> features/users/index.ts`,
    goodExample: `// Import directly from './UserCard' or extract shared helpers into a lower-level module.`,
    limits: 'Dynamic string-interpolated imports are not resolved.',
  },
  'high-fan-out': {
    id: 'high-fan-out',
    summary: 'Detects non-barrel modules importing 15 or more distinct local project modules.',
    whyItMatters:
      'High local fan-out concentrates orchestration coupling in one file, increasing merge conflicts and ripple effects across features.',
    triggers:
      'High confidence when the module defines a React component and imports >= 15 distinct local non-type modules; medium confidence for non-component files. Barrel/index files and external packages are exempt.',
    badExample: `import { A } from './a'; // ... 15+ local module imports
export function GodDashboard() { ... }`,
    goodExample: `// Split sub-features into cohesive modules and compose them cleanly.`,
    limits: 'External npm dependencies and type-only imports do not count toward fan-out.',
  },
};

export function getRuleExplanation(ruleId: string): RuleExplanation | null {
  if (!ALL_RULE_IDS.includes(ruleId as RuleId)) {
    return null;
  }
  return EXPLANATIONS[ruleId as RuleId];
}

export function formatRuleExplanation(exp: RuleExplanation): string {
  const meta = RULE_REGISTRY[exp.id];
  return [
    '',
    `  ${pc.bold(pc.cyan(exp.id))}  (${meta.defaultSeverity}, base penalty ${meta.basePenalty}, v${meta.version})`,
    `  ${exp.summary}`,
    '',
    `  ${pc.bold('Why it matters')}`,
    `  ${exp.whyItMatters}`,
    '',
    `  ${pc.bold('Triggers & exemptions')}`,
    `  ${exp.triggers}`,
    '',
    `  ${pc.bold('Bad example')}`,
    exp.badExample
      .split('\n')
      .map((l) => `    ${pc.red(l)}`)
      .join('\n'),
    '',
    `  ${pc.bold('Good example')}`,
    exp.goodExample
      .split('\n')
      .map((l) => `    ${pc.green(l)}`)
      .join('\n'),
    '',
    `  ${pc.bold('Known limits')}`,
    `  ${exp.limits}`,
    '',
  ].join('\n');
}
