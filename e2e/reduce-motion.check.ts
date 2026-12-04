import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { compile } from 'sass';

/**
 * Ionic stops the motion inside some components (segment indicator, toggle
 * handle, checkbox) only for the system's "reduce motion"; global CSS does not
 * reach into their shadow roots. The app's own setting reaches them through
 * the custom properties those transitions read, which pass the shadow
 * boundary.
 */

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CSS = compile(join(ROOT, 'src/theme/variables.scss')).css;
const IONIC = join(ROOT, 'node_modules/@ionic/core/dist/esm');

/** Declarations of the rules for `selector` under the app setting. */
function underSetting(selector: string): string {
  const scope = /:root\[data-pref-reduce-motion=["']?true["']?\]/.source;
  const rule = new RegExp(`${scope}\\s+${selector}\\s*\\{([^}]*)\\}`, 'g');
  return [...CSS.matchAll(rule)].map(([, body]) => body).join(';');
}

function ionicStyles(component: string): string {
  return readdirSync(IONIC)
    .filter((name) => name.startsWith(component) && name.endsWith('.js'))
    .map((name) => readFileSync(join(IONIC, name), 'utf8'))
    .join('\n');
}

const SHADOW_TRANSITIONS = [
  {
    host: 'ion-segment-button',
    file: 'ion-segment',
    name: '--indicator-transition',
  },
  { host: 'ion-toggle', file: 'ion-toggle', name: '--handle-transition' },
  { host: 'ion-checkbox', file: 'ion-checkbox', name: '--transition' },
] as const;

for (const { host, file, name } of SHADOW_TRANSITIONS) {
  test(`the app setting stops the transition of ${host}`, () => {
    // A renamed property after an Ionic update would silently bring the motion back.
    assert.match(ionicStyles(file), new RegExp(`transition:var\\(${name}\\)`));
    assert.match(underSetting(host), new RegExp(`${name}:\\s*none`));
  });
}
