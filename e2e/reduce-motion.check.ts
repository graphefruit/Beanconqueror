import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { compile } from 'sass';

/**
 * Ionic stops the motion inside its components (segment indicator, toggle
 * handle, checkbox, floating label, range knob, FAB) only for the system's
 * "reduce motion"; global CSS does not reach into their shadow roots. The
 * app's own setting reaches them through the custom properties those
 * transitions read, or through the parts Ionic exposes.
 */

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CSS = compile(join(ROOT, 'src/theme/variables.scss')).css;
// The build the app bundles (Angular standalone), not dist/esm.
const IONIC = join(ROOT, 'node_modules/@ionic/core/components');

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Declarations of the rules for `selector` under the app setting. */
function underSetting(selector: string): string {
  const scope = /:root\[data-pref-reduce-motion=["']?true["']?\]/.source;
  const rule = new RegExp(
    `${scope}\\s+${escape(selector)}\\s*[,{]([^}]*)\\}`,
    'g',
  );
  return [...CSS.matchAll(rule)].map(([, body]) => body).join(';');
}

/** A component's module and the shared chunks it imports. */
function ionicStyles(tag: string): string {
  const entry = readFileSync(join(IONIC, `${tag}.js`), 'utf8');
  const chunks = [...entry.matchAll(/from"\.\/(p-[\w-]+\.js)"/g)].map(
    ([, chunk]) => readFileSync(join(IONIC, chunk), 'utf8'),
  );
  return [entry, ...chunks].join('\n');
}

const SHADOW_TRANSITIONS = [
  {
    tag: 'ion-segment-button',
    hook: 'transition:var(--indicator-transition)',
    selector: 'ion-segment-button',
    stop: '--indicator-transition: none',
  },
  {
    tag: 'ion-toggle',
    hook: 'transition:var(--handle-transition)',
    selector: 'ion-toggle',
    stop: '--handle-transition: none',
  },
  {
    tag: 'ion-checkbox',
    hook: 'transition:var(--transition)',
    selector: 'ion-checkbox',
    stop: '--transition: none',
  },
  {
    tag: 'ion-fab-button',
    hook: 'transition:var(--transition)',
    selector: 'ion-fab-button',
    stop: '--transition: none',
  },
  {
    tag: 'ion-select',
    hook: 'part:"label"',
    selector: 'ion-select::part(label)',
    stop: 'transition: none',
  },
  {
    tag: 'ion-select',
    hook: 'part:"icon"',
    selector: 'ion-select::part(icon)',
    stop: 'transition: none',
  },
  {
    tag: 'ion-range',
    hook: 'part:["knob"',
    selector: 'ion-range::part(knob)',
    stop: 'transition: none',
  },
  {
    tag: 'ion-range',
    hook: 'part:["pin"',
    selector: 'ion-range::part(pin)',
    stop: 'transition: none',
  },
] as const;

for (const { tag, hook, selector, stop } of SHADOW_TRANSITIONS) {
  test(`the app setting stops the transition of ${selector}`, () => {
    // A renamed property or part after an Ionic update would silently bring the motion back.
    assert.ok(ionicStyles(tag).includes(hook), `${tag} no longer has ${hook}`);
    assert.match(underSetting(selector), new RegExp(escape(stop)));
  });
}
