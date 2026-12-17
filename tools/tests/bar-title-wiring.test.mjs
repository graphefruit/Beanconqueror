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

const tag = (name, text) =>
  [...text.matchAll(new RegExp(`<${name}\\b[^>]*>`, 'g'))].map(
    ([element]) => /\btitleId="([^"]+)"/.exec(element)?.[1],
  );

// Every list names itself in its bar once its title has scrolled away.
test('each list head has a bar title that finds its heading', () => {
  const files = screenFiles('src/app').filter((file) =>
    readFileSync(file, 'utf8').includes('<app-list-head'),
  );
  assert.ok(files.length > 0);
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    assert.deepEqual(
      tag('app-bar-title', text).sort(),
      tag('app-list-head', text).sort(),
      file,
    );
  }
});
