import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';

/**
 * The Ionic colour sets in src/theme/variables.scss. Ionic draws hover, focus
 * and pressed states from the -rgb, -shade and -tint variables of a set, so a
 * set whose variables disagree changes colour when it is touched.
 */

const SOURCE = readFileSync(
  new URL('../src/theme/variables.scss', import.meta.url),
  'utf8',
);

type Rgb = [number, number, number];

function channels(hex: string): Rgb {
  return [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as Rgb;
}

/** Each rule block with its `--ion-color-*` declarations by name. */
const BLOCKS = [...SOURCE.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(
  ([, selector, body]) => ({
    selector: selector.trim().split('\n').pop() ?? '',
    values: new Map(
      [...body.matchAll(/(--ion-color-[\w-]+)\s*:\s*([^;]+);/g)].map(
        ([, name, value]) => [name, value.trim()] as const,
      ),
    ),
  }),
);

const SETS = BLOCKS.flatMap(({ selector, values }) =>
  [...values.keys()]
    .filter((name) => values.has(`${name}-rgb`))
    .map((name) => ({ selector, name, values })),
);

describe('the Ionic colour sets of variables.scss', () => {
  test('are found', () => {
    assert.ok(SETS.some(({ name }) => name === '--ion-color-warning'));
  });

  test('give the fill itself as -rgb', () => {
    const wrong = SETS.filter(({ name, values }) => {
      const fill = values.get(name) ?? '';
      if (!/^#[\da-f]{6}$/i.test(fill)) return false;
      return channels(fill).join(', ') !== values.get(`${name}-rgb`);
    }).map(({ selector, name }) => `${selector} ${name}`);
    assert.deepEqual(wrong, []);
  });

  test('press to a darker shade and hover to a lighter tint of the fill', () => {
    const wrong: string[] = [];
    for (const { selector, name, values } of SETS) {
      const fill = values.get(name) ?? '';
      if (!/^#[\da-f]{6}$/i.test(fill)) continue;
      const [base, shade, tint] = [
        fill,
        values.get(`${name}-shade`),
        values.get(`${name}-tint`),
      ].map((value) => channels(value ?? fill));
      if (shade.some((channel, i) => channel > base[i])) {
        wrong.push(`${selector} ${name}-shade`);
      }
      if (tint.some((channel, i) => channel < base[i])) {
        wrong.push(`${selector} ${name}-tint`);
      }
    }
    assert.deepEqual(wrong, []);
  });
});
