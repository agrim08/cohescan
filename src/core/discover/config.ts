import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_IGNORE, DEFAULT_INCLUDE } from '../../frameworks/detect.js';
import type {
  ConfigFramework,
  ModuLensConfig,
  ModuLensThresholds,
  RawModuLensConfig,
  RuleId,
  RuleLevel,
} from '../../types.js';

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

export const ALL_RULE_IDS: readonly RuleId[] = [
  'component-bloat',
  'hook-soup',
  'fetch-in-effect',
  'circular-dependency',
  'high-fan-out',
] as const;

const VALID_FRAMEWORKS: readonly ConfigFramework[] = [
  'auto',
  'nextjs-app',
  'nextjs-pages',
  'vite',
  'spa',
];

const VALID_RULE_LEVELS: readonly RuleLevel[] = ['off', 'info', 'warning', 'critical'];

const DEFAULT_THRESHOLDS: Required<ModuLensThresholds> = {
  componentBloatEloc: 150,
  componentBloatMediumEloc: 250,
  componentBloatIslands: 3,
  hookSoupEffects: 4,
  hookSoupTotalHooks: 8,
  highFanOutImports: 15,
};

const DEFAULT_RULES: Record<RuleId, RuleLevel> = {
  'component-bloat': 'warning',
  'hook-soup': 'warning',
  'fetch-in-effect': 'warning',
  'circular-dependency': 'critical',
  'high-fan-out': 'warning',
};

const ALLOWED_TOP_KEYS = new Set(['include', 'ignore', 'framework', 'thresholds', 'rules']);
const ALLOWED_THRESHOLD_KEYS = new Set(Object.keys(DEFAULT_THRESHOLDS));

export function toPosixPath(p: string): string {
  return p.split(path.sep).join('/');
}

export function compareDeterministic(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function isInsideRoot(realRoot: string, realTarget: string): boolean {
  const rel = path.relative(realRoot, realTarget);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function assertStringArray(value: unknown, fieldName: string): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string' || item.length === 0)) {
    throw new ConfigError(`Invalid config field "${fieldName}": expected an array of non-empty strings.`);
  }
  return [...value];
}

function assertPositiveInt(value: unknown, fieldName: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    throw new ConfigError(`Invalid config field "${fieldName}": expected a positive integer.`);
  }
  return value;
}

function validateRawConfig(raw: unknown): Omit<ModuLensConfig, 'configHash'> {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ConfigError('Invalid ModuLens config: root value must be a JSON object.');
  }

  const obj = raw as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (!ALLOWED_TOP_KEYS.has(key)) {
      throw new ConfigError(`Unknown config field "${key}".`);
    }
  }

  const typed = obj as RawModuLensConfig;
  const include =
    typed.include !== undefined ? assertStringArray(typed.include, 'include') : [...DEFAULT_INCLUDE];
  const ignore =
    typed.ignore !== undefined
      ? [...DEFAULT_IGNORE, ...assertStringArray(typed.ignore, 'ignore')]
      : [...DEFAULT_IGNORE];

  let framework: ConfigFramework = 'auto';
  if (typed.framework !== undefined) {
    if (typeof typed.framework !== 'string' || !VALID_FRAMEWORKS.includes(typed.framework as ConfigFramework)) {
      throw new ConfigError(
        `Invalid config field "framework": expected one of ${VALID_FRAMEWORKS.join(', ')}.`
      );
    }
    framework = typed.framework as ConfigFramework;
  }

  const thresholds: Required<ModuLensThresholds> = { ...DEFAULT_THRESHOLDS };
  if (typed.thresholds !== undefined) {
    if (typed.thresholds === null || typeof typed.thresholds !== 'object' || Array.isArray(typed.thresholds)) {
      throw new ConfigError('Invalid config field "thresholds": expected an object.');
    }
    const rawThresholds = typed.thresholds as Record<string, unknown>;
    for (const [key, val] of Object.entries(rawThresholds)) {
      if (!ALLOWED_THRESHOLD_KEYS.has(key)) {
        throw new ConfigError(`Unknown threshold key "thresholds.${key}".`);
      }
      thresholds[key as keyof ModuLensThresholds] = assertPositiveInt(val, `thresholds.${key}`);
    }
  }

  const rules: Record<RuleId, RuleLevel> = { ...DEFAULT_RULES };
  if (typed.rules !== undefined) {
    if (typed.rules === null || typeof typed.rules !== 'object' || Array.isArray(typed.rules)) {
      throw new ConfigError('Invalid config field "rules": expected an object.');
    }
    const rawRules = typed.rules as Record<string, unknown>;
    for (const [key, val] of Object.entries(rawRules)) {
      if (!ALL_RULE_IDS.includes(key as RuleId)) {
        throw new ConfigError(`Unknown rule "${key}" in config "rules".`);
      }
      if (typeof val !== 'string' || !VALID_RULE_LEVELS.includes(val as RuleLevel)) {
        throw new ConfigError(
          `Invalid rule level for "rules.${key}": expected one of ${VALID_RULE_LEVELS.join(', ')}.`
        );
      }
      rules[key as RuleId] = val as RuleLevel;
    }
  }

  return { include, ignore, framework, thresholds, rules };
}

export function computeConfigHash(config: Omit<ModuLensConfig, 'configHash'>): string {
  const canonical = JSON.stringify({
    include: config.include,
    ignore: config.ignore,
    framework: config.framework,
    thresholds: config.thresholds,
    rules: config.rules,
  });
  return crypto.createHash('sha256').update(canonical).digest('hex').slice(0, 12);
}

function isRecordWithKey(val: unknown, key: string): boolean {
  return val !== null && typeof val === 'object' && !Array.isArray(val) && key in val;
}

function parseJsonConfigFile(filePath: string, displayPath: string): unknown {
  try {
    const content = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
    return JSON.parse(content) as unknown;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new ConfigError(`Failed to parse JSON config (${displayPath}): ${message}`);
  }
}

export function loadConfig(
  rootDir: string,
  explicitConfigPath?: string,
  defaultIncludeOverride?: string[]
): ModuLensConfig {
  const realRoot = fs.realpathSync(rootDir);
  let rawConfig: unknown = {};
  let hasExplicitInclude = false;

  if (explicitConfigPath) {
    const resolved = path.resolve(rootDir, explicitConfigPath);
    if (!resolved.endsWith('.json')) {
      throw new ConfigError(
        'Only JSON config files are supported (principle 1: static-only; .ts/.js configs are not allowed).'
      );
    }
    if (!fs.existsSync(resolved)) {
      throw new ConfigError(`Config file not found: ${explicitConfigPath}`);
    }
    const realCfg = fs.realpathSync(resolved);
    if (!isInsideRoot(realRoot, realCfg)) {
      throw new ConfigError(`Config path resolves outside project root: ${explicitConfigPath}`);
    }
    rawConfig = parseJsonConfigFile(realCfg, explicitConfigPath);
    hasExplicitInclude = isRecordWithKey(rawConfig, 'include');
  } else {
    const defaultCfgPath = path.join(rootDir, 'modulens.config.json');
    const pkgPath = path.join(rootDir, 'package.json');

    if (fs.existsSync(defaultCfgPath)) {
      const realCfg = fs.realpathSync(defaultCfgPath);
      if (!isInsideRoot(realRoot, realCfg)) {
        throw new ConfigError('modulens.config.json resolves outside project root.');
      }
      rawConfig = parseJsonConfigFile(realCfg, 'modulens.config.json');
      hasExplicitInclude = isRecordWithKey(rawConfig, 'include');
    } else if (fs.existsSync(pkgPath)) {
      const realPkg = fs.realpathSync(pkgPath);
      if (isInsideRoot(realRoot, realPkg)) {
        const pkgJson = parseJsonConfigFile(realPkg, 'package.json') as Record<string, unknown>;
        if (pkgJson.modulens !== undefined) {
          rawConfig = pkgJson.modulens;
          hasExplicitInclude = isRecordWithKey(rawConfig, 'include');
        }
      }
    }
  }

  const validated = validateRawConfig(rawConfig);
  if (!hasExplicitInclude && defaultIncludeOverride && defaultIncludeOverride.length > 0) {
    validated.include = [...defaultIncludeOverride];
  }

  return {
    ...validated,
    configHash: computeConfigHash(validated),
  };
}
