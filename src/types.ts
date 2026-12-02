export type FrameworkKind = 'next-app' | 'next-pages' | 'vite' | 'spa';

export type ConfigFramework = 'auto' | 'nextjs-app' | 'nextjs-pages' | 'vite' | 'spa';

export type RuleId =
  | 'component-bloat'
  | 'hook-soup'
  | 'fetch-in-effect'
  | 'circular-dependency'
  | 'high-fan-out';

export type Severity = 'critical' | 'warning' | 'info';

export type RuleLevel = 'off' | 'info' | 'warning' | 'critical';

export type Confidence = 'high' | 'medium';

export type Grade = 'A' | 'B' | 'C' | 'D' | 'F';

export interface ModuLensThresholds {
  componentBloatEloc?: number;
  componentBloatMediumEloc?: number;
  componentBloatIslands?: number;
  hookSoupEffects?: number;
  hookSoupTotalHooks?: number;
  highFanOutImports?: number;
}

export interface ModuLensConfig {
  include: string[];
  ignore: string[];
  framework: ConfigFramework;
  thresholds: Required<ModuLensThresholds>;
  rules: Record<RuleId, RuleLevel>;
  configHash: string;
}

export interface RawModuLensConfig {
  include?: unknown;
  ignore?: unknown;
  framework?: unknown;
  thresholds?: unknown;
  rules?: unknown;
}

export interface SkippedFile {
  path: string;
  reason: string;
}

export interface SuppressionDirective {
  line: number;
  scope: 'next-line' | 'file';
  ruleId: string;
}

export interface SuppressionWarning {
  filePath: string;
  line: number;
  ruleId: string;
  message: string;
}

export interface ImportEntry {
  specifier: string;
  resolvedPath: string | null;
  isLocal: boolean;
  isExternal: boolean;
  typeOnly: boolean;
  isReExport: boolean;
  importedNames: string[];
  defaultImport?: string;
  namespaceImport?: string;
  line: number;
}

export interface StateBinding {
  id: string;
  kind: 'useState' | 'useReducer' | 'customHook';
  hookName: string;
  valueVars: string[];
  setterVars: string[];
  returnedVars: string[];
  initializerRefs: string[];
  line: number;
}

export interface HookCallSummary {
  id: string;
  name: string;
  category: 'state' | 'effect' | 'derived' | 'ref' | 'custom' | 'other';
  line: number;
  endLine: number;
  depsRefs: string[];
  bodyRefs: string[];
  setterCalls: string[];
  isDataLibrary: boolean;
}

export interface ScopeFunctionSummary {
  name: string;
  kind: 'handler' | 'effect' | 'derived' | 'callback' | 'render';
  startLine: number;
  endLine: number;
  referencedIds: string[];
  setterCalls: string[];
  definedIds?: string[];
}

export interface JsxSubtreeRefs {
  line: number;
  referencedIds: string[];
}

export interface CallSummary {
  calleeText: string;
  rootIdentifier: string | null;
  importedFrom: string | null;
  line: number;
  inEffect: boolean;
  inHookFunction: boolean;
  inEventHandler: boolean;
  flowsToSetter: string | null;
}

export interface ComponentSummary {
  name: string;
  kind: 'function' | 'arrow' | 'memo' | 'forwardRef';
  startLine: number;
  endLine: number;
  eLoc: number;
  returnsJsx: boolean;
  isStaticDataDominated: boolean;
  jsxBranchCount: number;
  propNames: string[];
  refNames: string[];
  stateBindings: StateBinding[];
  hookCalls: HookCallSummary[];
  scopeFunctions: ScopeFunctionSummary[];
  jsxSubtrees: JsxSubtreeRefs[];
  calls: CallSummary[];
}

export interface FileSummary {
  filePath: string;
  isBarrel: boolean;
  isServerComponent: boolean;
  directives: string[];
  imports: ImportEntry[];
  components: ComponentSummary[];
  suppressions: SuppressionDirective[];
  parseError?: string;
}

export interface DependencyGraph {
  nodes: string[];
  runtimeEdges: Map<string, string[]>;
  typeOnlyEdges: Map<string, string[]>;
  barrelNodes: Set<string>;
}

export interface StateIsland {
  id: number;
  nodes: string[];
  startLine: number;
  endLine: number;
}

export interface Violation {
  ruleId: RuleId;
  ruleVersion: string;
  filePath: string;
  startLine: number;
  endLine: number;
  symbol: string;
  severity: Severity;
  confidence: Confidence;
  title: string;
  description: string;
  recommendation: string;
  metrics: Record<string, number | string | boolean | string[]>;
  fingerprint: string;
}

export interface SuppressedViolation extends Violation {
  suppressedBy: 'next-line' | 'file';
  suppressionLine: number;
}

export interface ScoreResult {
  applicable: boolean;
  bp: number | null;
  display: string | null;
  grade: Grade | null;
  componentFileCount: number;
  cycleCount: number;
  fileDeductionBp: number;
  graphDeductionBp: number;
  fileDebtPermille: Record<string, number>;
}

export interface AuditReport {
  meta: {
    version: string;
    scoringVersion: string;
    rulesetVersion: string;
    framework: FrameworkKind;
    configHash: string;
  };
  score: {
    bp: number | null;
    display: string | null;
    grade: Grade | null;
  };
  counts: {
    auditedFiles: number;
    componentFiles: number;
    critical: number;
    warning: number;
    advisory: number;
    suppressed: number;
    skipped: number;
  };
  violations: Violation[];
  advisories: Violation[];
  suppressed: SuppressedViolation[];
  skipped: SkippedFile[];
  warnings: SuppressionWarning[];
}
