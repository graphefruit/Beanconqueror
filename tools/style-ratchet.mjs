// Counts old styling patterns and fails when a count differs from the frozen
// value in tools/style-ratchet.json, or when that file raises a value of the
// base branch. The counts may only fall; a fall is recorded in the file.
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parse } from 'postcss-scss';

import { baseLabel, readBaseFile, REPOSITORY } from './ratchet-base.mjs';

const BASELINE = 'tools/style-ratchet.json';
const SPACING = /^(margin|padding)(-|$)|^(row-|column-)?gap$/;
const PX = /\d(\.\d+)?px\b/;
const DISABLE = /^stylelint-disable\b/;

const read = (file) => readFileSync(join(REPOSITORY, file), 'utf8');
const files = (pattern) => globSync(pattern, { cwd: REPOSITORY }).sort();

/** The counts in the given SCSS sources and templates. */
export function countStyles({ scss, templates, appScss }) {
  let important = 0;
  let pxSpacing = 0;
  let stylelintDisables = 0;
  for (const source of scss) {
    const root = parse(source);
    root.walkComments((comment) => {
      if (DISABLE.test(comment.text)) {
        stylelintDisables++;
      }
    });
    root.walkDecls((declaration) => {
      if (declaration.important) {
        important++;
      }
      if (SPACING.test(declaration.prop) && PX.test(declaration.value)) {
        pxSpacing++;
      }
    });
  }
  const inlineStyles = templates.reduce(
    (sum, source) => sum + (source.match(/\bstyle="/g)?.length ?? 0),
    0,
  );
  return {
    important,
    inlineStyles,
    pxSpacing,
    appScssLines: appScss.split('\n').length - (appScss.endsWith('\n') ? 1 : 0),
    stylelintDisables,
  };
}

/** Problems when the counts differ from the baseline or the baseline rose. */
export function compareStyles(current, baseline, base) {
  const problems = [];
  for (const [key, value] of Object.entries(current)) {
    if (!(key in baseline)) {
      problems.push(`${key} is missing in ${BASELINE}: set it to ${value}.`);
    } else if (value > baseline[key]) {
      problems.push(
        `${key} rose from ${baseline[key]} to ${value}. Use tokens and classes instead.`,
      );
    } else if (value < baseline[key]) {
      problems.push(
        `${key} fell from ${baseline[key]} to ${value}: set it to ${value} in ${BASELINE}.`,
      );
    }
    if (base && baseline[key] > base[key]) {
      problems.push(
        `${BASELINE} raises ${key} from ${base[key]} (${baseLabel()}) to ${baseline[key]}.`,
      );
    }
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const current = countStyles({
    scss: files('src/**/*.scss').map(read),
    templates: [
      ...files('src/**/*.html'),
      ...files('src/**/*.ts').filter(
        (file) => !file.endsWith('.spec.ts') && !file.includes('/__tests__/'),
      ),
    ].map(read),
    appScss: read('src/app/app.scss'),
  });
  const baseText = readBaseFile(BASELINE);
  const problems = compareStyles(
    current,
    JSON.parse(read(BASELINE)),
    baseText === null ? null : JSON.parse(baseText),
  );
  console.log(
    `Styles: ${Object.entries(current)
      .map(([key, value]) => `${key} ${value}`)
      .join(', ')}.`,
  );
  problems.forEach((problem) => console.error(problem));
  process.exitCode = problems.length > 0 ? 1 : 0;
}
