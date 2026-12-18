import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

/** App sources without their tests. */
function sourceFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return entry.name === '__tests__' ? [] : sourceFiles(path);
    }
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts')
      ? [path]
      : [];
  });
}

// A value import or re-export; `import type` leaves no code behind.
const STATIC_IMPORT =
  /^\s*(?:import(?!\s+type\b)[^;]*?from\s*|import\s*|export[^;]*?from\s*)['"]@capacitor\/geolocation['"]/m;

// On import the plugin watches every change of the page on Android, which costs a large share of
// the main thread while lists scroll. It may load only where the location is read.
test('the geolocation plugin loads only on demand', () => {
  const files = sourceFiles('src');
  assert.ok(files.length > 100);
  assert.deepEqual(
    files.filter((file) => STATIC_IMPORT.test(readFileSync(file, 'utf8'))),
    [],
  );
});
