import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

/** Templates and inline templates of the screens. */
function screenFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return entry.name === '__tests__' ? [] : screenFiles(path);
    }
    return /\.(html|ts)$/.test(entry.name) && !entry.name.endsWith('.spec.ts')
      ? [path]
      : [];
  });
}

const count = (name, text) =>
  [...text.matchAll(new RegExp(`<${name}\\b[^>]*>`, 'g'))].length;

// The bar of a list holds its title, and takes the search over once that has rolled away.
test('each list head has a bar title to roll away under', () => {
  const files = screenFiles('src/app').filter((file) =>
    readFileSync(file, 'utf8').includes('<app-list-head'),
  );
  assert.ok(files.length > 0);
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    assert.equal(
      count('app-bar-title', text),
      count('app-list-head', text),
      file,
    );
  }
});
