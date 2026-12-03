// Fails when eslint-suppressions.json holds more suppressions of a rule than on
// the base branch. Growth is allowed only where the base branch did not report
// the rule as an error yet: that is the freeze of a newly enabled rule, made in
// its own commit (DEVELOPING.md, "Lint suppressions").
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
 * The problems of the growth. `wasError(file, rule)` tells whether the base
 * configuration reported the rule as an error for the file.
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

/** Loads the base branch's ESLint configuration to ask it about rules. */
async function baseSeverity() {
  const config = readBaseFile(CONFIG);
  if (config === null) {
    return async () => false;
  }
  const { ESLint } = await import('eslint');
  // Next to the current one, so that its imports resolve.
  const configFile = join(REPOSITORY, '.eslint-ratchet-base.config.mjs');
  writeFileSync(configFile, config);
  process.on('exit', () => rmSync(configFile, { force: true }));
  const eslint = new ESLint({
    cwd: REPOSITORY,
    overrideConfigFile: configFile,
  });
  return async (file, rule) => {
    const severity = (await eslint.calculateConfigForFile(file))?.rules?.[rule];
    const level = Array.isArray(severity) ? severity[0] : severity;
    return level === 2 || level === 'error';
  };
}

async function main() {
  const baseText = readBaseFile(SUPPRESSIONS);
  const current = JSON.parse(
    await readFile(join(REPOSITORY, SUPPRESSIONS), 'utf8'),
  );
  const base = baseText === null ? {} : JSON.parse(baseText);
  const { problems, frozen } = await checkGrowth(
    findGrowth(base, current),
    await baseSeverity(),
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
