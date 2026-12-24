// Fails on references to private notes in comments and test titles: concept
// frames and versions (V4, K3, T7, VL-25 …), bundle names, names of people and
// dates of notes. The repository is public, so a comment states the reason in
// its own words instead. tools/private-ids.json lists how many the files hold
// that branches were changing when the check came; the numbers may only fall.
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { REPOSITORY } from './ratchet-base.mjs';
import { splitComments } from './source-text.mjs';

const SOURCES = ['src/**/*.{ts,html,scss}', 'e2e/**/*.ts'];
const SKIP = /^src\/(assets|generated)\//;
const BASELINE = 'tools/private-ids.json';
// Words of the app stand in quotes, such as the id of a portion: "Frozen · K1-3".
const QUOTED = /"[^"\n]*"/g;
const PATTERN = new RegExp(
  [
    String.raw`\bV[2-9](?:[.-]\d+)*\b`,
    String.raw`\b[KkTW]\d{1,2}(?:-\d{1,2})?\b`,
    String.raw`\bVL-?\d+\b`,
    String.raw`\bB\d{2}\b`,
    String.raw`\b(?:Lars|Jan)\b`,
    String.raw`(?<![\d.])(?:[0-2]\d|3[01])\.(?:0\d|1[0-2])\.(?!\d)`,
  ].join('|'),
);
const TITLE =
  /\b(?:it|describe|test|fit|fdescribe|xit|xdescribe)(?:\.\w+)*\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g;

const lineAt = (source, index) => source.slice(0, index).split('\n').length;

/** The lines of a source whose comments or test titles name private notes. */
export function findPrivateIds(source, file) {
  const { code, comments } = splitComments(source, file);
  const texts = comments.flatMap(({ line, text }) =>
    text
      .split('\n')
      .map((part, offset) => ({ line: line + offset, text: part })),
  );
  if (/\.spec\.ts$|^e2e\//.test(file)) {
    for (const match of code.matchAll(TITLE)) {
      texts.push({ line: lineAt(code, match.index), text: match[2] });
    }
  }
  const found = new Map();
  for (const { line, text } of texts) {
    const hit = PATTERN.exec(text.replace(QUOTED, '""'));
    if (hit && !found.has(line)) {
      found.set(line, { line, text: text.trim(), id: hit[0] });
    }
  }
  return [...found.values()].sort((a, b) => a.line - b.line);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = SOURCES.flatMap((pattern) =>
    globSync(pattern, { cwd: REPOSITORY }),
  )
    .filter((file) => !SKIP.test(file))
    .sort();
  const allowed = JSON.parse(readFileSync(join(REPOSITORY, BASELINE), 'utf8'));
  let count = 0;
  for (const file of files) {
    const found = findPrivateIds(
      readFileSync(join(REPOSITORY, file), 'utf8'),
      file,
    );
    if (found.length <= (allowed[file] ?? 0)) {
      continue;
    }
    for (const { line, text, id } of found) {
      console.error(`${file}:${line}: "${id}" in: ${text}`);
      count++;
    }
  }
  if (count > 0) {
    console.error(
      `${count} reference(s) to private notes. State the reason in your own words instead.`,
    );
  }
  process.exitCode = count > 0 ? 1 : 0;
}
