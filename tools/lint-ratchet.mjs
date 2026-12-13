// Fails when eslint-suppressions.json holds more suppressions of a rule than on
// the base branch. Growth is allowed only where the base branch did not report
// the rule as an error yet, or with other options: that is the freeze of a newly
// enabled or tightened rule, made in its own commit (DEVELOPING.md, "Lint
// suppressions").
import { rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { baseLabel, readBaseFile, REPOSITORY } from './ratchet-base.mjs';

const SUPPRESSIONS = 'eslint-suppressions.json';
const CONFIG = 'eslint.config.mjs';

/** Per rule, the files whose suppression count is higher than on the base. */
export function findGrowth(base, current) {
  const growth = new Map();
  for (const [file, rules] of Object.entries(current)) {
    for (const [rule, { count }] of Object.entries(rules)) {
      const before = base[file]?.[rule]?.count ?? 0;
      if (count > before) {
        const files = growth.get(rule) ?? [];
        files.push({ file, added: count - before });
        growth.set(rule, files);
      }
    }
  }
  return growth;
}

export function totalCount(suppressions) {
  return Object.values(suppressions)
    .flatMap((rules) => Object.values(rules))
    .reduce((sum, { count }) => sum + count, 0);
}

/**
 * Whether new suppressions of a rule must be fixed instead: the rule was an
 * error on the base with the same options. A rule that gained patterns or
 * selectors may freeze its new violations. Arrays compare as sets, so that a
 * reordered pattern list does not pass as a tightened rule.
 */
export function blocksGrowth(baseEntry, currentEntry) {
  const [level, ...options] = [baseEntry].flat();
  if (level !== 2 && level !== 'error') {
    return false;
  }
  const [, ...currentOptions] = [currentEntry].flat();
  return canonical(options) === canonical(currentOptions);
}

function canonical(value) {
  if (Array.isArray(value)) {
    return `[${value.map(canonical).sort().join(',')}]`;
  }
  if (value !== null && typeof value === 'object') {
    const keys = Object.keys(value).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/**
 * The problems of the growth. `wasError(file, rule)` tells whether the base
 * configuration reported the rule as an error for the file, with the options
 * it has today.
 */
export async function checkGrowth(growth, wasError) {
  const problems = [];
  const frozen = [];
  for (const [rule, files] of growth) {
    for (const { file, added } of files) {
      if (await wasError(file, rule)) {
        problems.push(
          `${file}: ${added} new suppression(s) of ${rule}. Fix the errors instead of suppressing them.`,
        );
      } else {
        frozen.push(rule);
      }
    }
  }
  return { problems, frozen: [...new Set(frozen)] };
}

/** Loads the base and the current ESLint configuration to compare rules. */
async function baseRules() {
  const config = readBaseFile(CONFIG);
  if (config === null) {
    return async () => false;
  }
  const { ESLint } = await import('eslint');
  const current = new ESLint({ cwd: REPOSITORY });
  // Next to the current one, so that its imports resolve.
  const configFile = join(REPOSITORY, '.eslint-ratchet-base.config.mjs');
  writeFileSync(configFile, config);
  process.on('exit', () => rmSync(configFile, { force: true }));
  const eslint = new ESLint({
    cwd: REPOSITORY,
    overrideConfigFile: configFile,
  });
  const ruleOf = async (linter, file, rule) =>
    (await linter.calculateConfigForFile(file))?.rules?.[rule];
  return async (file, rule) =>
    blocksGrowth(
      await ruleOf(eslint, file, rule),
      await ruleOf(current, file, rule),
    );
}

async function main() {
  const baseText = readBaseFile(SUPPRESSIONS);
  const current = JSON.parse(
    await readFile(join(REPOSITORY, SUPPRESSIONS), 'utf8'),
  );
  const base = baseText === null ? {} : JSON.parse(baseText);
  const { problems, frozen } = await checkGrowth(
    findGrowth(base, current),
    await baseRules(),
  );
  console.log(
    `Lint suppressions: ${totalCount(current)} (${baseLabel()}: ${totalCount(base)}).`,
  );
  if (frozen.length > 0) {
    console.log(`Newly frozen rules: ${frozen.join(', ')}.`);
  }
  problems.forEach((problem) => console.error(problem));
  process.exitCode = problems.length > 0 ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main();
}
