import { defineCommand, runMain } from 'citty';
import { ALL_RULE_IDS } from '../core/discover.js';
import { runAuditCommand } from './audit.js';
import { formatRuleExplanation, getRuleExplanation } from './explain.js';

const auditCommand = defineCommand({
  meta: {
    name: 'audit',
    description: 'Audit a React, Next.js, or Vite codebase for structural health',
  },
  args: {
    dir: {
      type: 'positional',
      description: 'Project root directory (defaults to current working directory)',
      required: false,
      default: '.',
    },
    format: {
      type: 'string',
      description: 'Output format: terminal | json',
      default: 'terminal',
    },
    top: {
      type: 'string',
      description: 'Maximum findings shown in terminal output',
      default: '5',
    },
    ci: {
      type: 'boolean',
      description: 'Exit with code 1 when CI gate fails (score < min-score or any critical finding)',
      default: false,
    },
    'min-score': {
      type: 'string',
      description: 'Minimum passing score (0-100) when --ci is set',
      default: '0',
    },
    strict: {
      type: 'boolean',
      description: 'Include medium-confidence advisories in score at half penalty',
      default: false,
    },
    config: {
      type: 'string',
      description: 'Path to JSON config file',
      required: false,
    },
    verbose: {
      type: 'boolean',
      description: 'List every finding, advisories, suppressed findings, skipped files, and debt breakdown',
      default: false,
    },
  },
  async run({ args }) {
    const topParsed = Number(args.top);
    const minScoreParsed = Number(args['min-score']);
    const result = await runAuditCommand({
      dir: args.dir,
      format: args.format,
      top: topParsed,
      ci: args.ci,
      minScore: minScoreParsed,
      strict: args.strict,
      config: args.config,
      verbose: args.verbose,
    });

    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
    process.exitCode = result.exitCode;
  },
});

const explainCommand = defineCommand({
  meta: {
    name: 'explain',
    description: 'Show rule description, motivation, and bad/good examples',
  },
  args: {
    ruleId: {
      type: 'positional',
      description: `Rule ID (${ALL_RULE_IDS.join(' | ')})`,
      required: true,
    },
  },
  run({ args }) {
    const explanation = getRuleExplanation(args.ruleId);
    if (!explanation) {
      process.stderr.write(
        `Unknown rule "${args.ruleId}". Available rules: ${ALL_RULE_IDS.join(', ')}\n`
      );
      process.exitCode = 2;
      return;
    }
    process.stdout.write(`${formatRuleExplanation(explanation)}\n`);
    process.exitCode = 0;
  },
});

const main = defineCommand({
  meta: {
    name: 'cohescan',
    version: '0.1.0',
    description: 'Static structural health analyzer for React, Next.js, and Vite codebases',
  },
  subCommands: {
    audit: auditCommand,
    explain: explainCommand,
  },
});

runMain(main);
