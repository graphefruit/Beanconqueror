// Fails when a production file under src/ has more code lines (without blank
// lines and comments) than the limit in tools/size-ratchet.json, unless that
// file lists it with a reason; a listed file may not grow. Large files are
// hard to review and invite copies, so a new one is split instead.
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { baseLabel, readBaseFile, REPOSITORY } from './ratchet-base.mjs';

const BASELINE = 'tools/size-ratchet.json';
const SOURCES = 'src/**/*.{ts,html,scss}';
const SKIP = /\.spec\.ts$|\/__tests__\/|^src\/generated\/|\.d\.ts$/;

/** Removes the comments of a TypeScript or SCSS source; strings stay. */
function withoutComments(source) {
  let result = '';
  let quote = null;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quote) {
      result += char;
      if (char === '\\') {
        result += source[++i] ?? '';
      } else if (char === quote) {
        quote = null;
      }
    } else if (char === '/' && source[i + 1] === '/') {
      while (i < source.length && source[i] !== '\n') i++;
      result += '\n';
    } else if (char === '/' && source[i + 1] === '*') {
      const end = source.indexOf('*/', i + 2);
      const stop = end === -1 ? source.length : end + 2;
      result += source.slice(i, stop).replace(/[^\n]/g, '');
      i = stop - 1;
    } else {
      if (char === "'" || char === '"' || char === '`') {
        quote = char;
      }
      result += char;
    }
  }
  return result;
}

/** The lines of a source that hold code. */
export function codeLines(source, file) {
  const code = file.endsWith('.html')
    ? source.replace(/<!--[\s\S]*?-->/g, (comment) =>
        comment.replace(/[^\n]/g, ''),
      )
    : withoutComments(source);
  return code.split('\n').filter((line) => line.trim() !== '').length;
}

/**
 * Problems of the sizes against the baseline `{ limit, files }`, where `files`
 * maps a path to its frozen `{ lines, reason }`, and against the baseline of
 * the base branch.
 */
export function checkSizes(sizes, baseline, base) {
  const problems = [];
  if (base && baseline.limit > base.limit) {
    problems.push(
      `${BASELINE} raises the limit from ${base.limit} (${baseLabel()}) to ${baseline.limit}.`,
    );
  }
  for (const [file, lines] of Object.entries(sizes)) {
    const entry = baseline.files[file];
    if (!entry) {
      if (lines > baseline.limit) {
        problems.push(
          `${file} has ${lines} code lines, more than ${baseline.limit}. Split it, or add it to ${BASELINE} with a reason.`,
        );
      }
    } else if (lines > entry.lines) {
      problems.push(
        `${file} grew from ${entry.lines} to ${lines} code lines. Move code out instead.`,
      );
    } else if (lines <= baseline.limit) {
      problems.push(
        `${file} has ${lines} code lines, within the limit: remove it from ${BASELINE}.`,
      );
    } else if (lines < entry.lines) {
      problems.push(
        `${file} fell from ${entry.lines} to ${lines} code lines: set it to ${lines} in ${BASELINE}.`,
      );
    }
  }
  for (const [file, entry] of Object.entries(baseline.files)) {
    if (!(file in sizes)) {
      problems.push(`${file} no longer exists: remove it from ${BASELINE}.`);
    }
    if (!entry.reason?.trim()) {
      problems.push(`${file} needs a reason in ${BASELINE}.`);
    }
    const before = base?.files[file];
    if (before && entry.lines > before.lines) {
      problems.push(
        `${BASELINE} raises ${file} from ${before.lines} (${baseLabel()}) to ${entry.lines}.`,
      );
    }
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const sizes = Object.fromEntries(
    globSync(SOURCES, { cwd: REPOSITORY })
      .filter((file) => !SKIP.test(file))
      .sort()
      .map((file) => [
        file,
        codeLines(readFileSync(join(REPOSITORY, file), 'utf8'), file),
      ]),
  );
  const baseline = JSON.parse(readFileSync(join(REPOSITORY, BASELINE), 'utf8'));
  const baseText = readBaseFile(BASELINE);
  const problems = checkSizes(
    sizes,
    baseline,
    baseText === null ? null : JSON.parse(baseText),
  );
  console.log(
    `Sizes: ${Object.keys(baseline.files).length} files over ${baseline.limit} code lines are frozen.`,
  );
  problems.forEach((problem) => console.error(problem));
  process.exitCode = problems.length > 0 ? 1 : 0;
}
