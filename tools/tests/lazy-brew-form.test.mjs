import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

// A value import or re-export; `import type` leaves no code behind.
const STATIC_IMPORT =
  /^\s*(?:import(?!\s+type\b)[^;]*?from\s*|export[^;]*?from\s*)['"][^'"]*\/brew-(?:add|edit)\/brew-(?:add|edit)\.component['"]/m;

// The brew form reaches the services again through its machine, bean and method screens. A
// service that imports it at load time closes that cycle, and whichever module of it loads first
// decides whether the form starts with an undefined machine section.
test('the services load the brew form only on demand', () => {
  const dir = 'src/services';
  const files = readdirSync(dir, { recursive: true }).filter(
    (file) =>
      file.endsWith('.ts') &&
      !file.endsWith('.spec.ts') &&
      !file.includes('__tests__'),
  );
  assert.ok(files.includes('uiBrewHelper.ts'));
  assert.deepEqual(
    files.filter((file) =>
      STATIC_IMPORT.test(readFileSync(join(dir, file), 'utf8')),
    ),
    [],
  );
});
