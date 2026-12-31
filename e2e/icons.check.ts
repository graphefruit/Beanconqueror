import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

/** The files of the icons: where they come from, and what they may hold. */

const ASSETS = fileURLToPath(new URL('../src/assets', import.meta.url));
const FOLDER = join(ASSETS, 'custom-ion-icons');
const icons = readdirSync(FOLDER).filter((file) => file.endsWith('.svg'));
const svgOf = (icon: string) => readFileSync(join(FOLDER, icon), 'utf8');

/** Painted for the app, or the sign of a maker or a service. */
const PAINTED =
  /-(?:preparation-.+|mill(?:-.+)?|visualizer|[a-z-]+-logo)\.svg$/;

describe('the files of the icons', () => {
  test('hold nothing of Icons8, whose name the app no longer gives', () => {
    const offenders = readdirSync(ASSETS, {
      recursive: true,
      withFileTypes: true,
    })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name))
      .filter((path) => /icons8/i.test(readFileSync(path, 'latin1')));
    assert.deepEqual(offenders, []);
  });

  test('run no script, and only a drawing or a logo holds a picture', () => {
    for (const icon of icons) {
      const svg = svgOf(icon);
      assert.doesNotMatch(svg, /<script|\bon[a-z]+=/i, icon);
      if (!PAINTED.test(icon)) {
        assert.doesNotMatch(svg, /xlink|<image/i, icon);
      }
    }
  });

  // An icon that brings a colour keeps it on a button that is pressed or red.
  test('take the colour of their place, apart from drawings and logos', () => {
    const offenders = icons.filter(
      (icon) =>
        !PAINTED.test(icon) &&
        /(?:fill|stroke)\s*[:=]\s*["']?(?!none|currentColor)[a-z#]|<style/i.test(
          svgOf(icon),
        ),
    );
    assert.deepEqual(offenders, []);
  });

  test('have one name each', () => {
    const seen = new Map<string, string>();
    for (const icon of icons.filter((one) => !PAINTED.test(one))) {
      const drawn = svgOf(icon)
        .replace(/^<svg[^>]*>/, '')
        .trim();
      assert.equal(seen.get(drawn), undefined, icon);
      seen.set(drawn, icon);
    }
  });

  // The names that the code puts together at run time, where no search finds them.
  test('are there for each kind of grinder and each order of the beans', () => {
    const orders = readFileSync(
      join(ASSETS, '../stores/beans/bean-sheet-rules.ts'),
      'utf8',
    ).matchAll(/choice\(\s*[\w.]+,\s*'([a-z-]+)'/g);
    const names = [...orders].map(([, name]) => name);
    assert.ok(names.length > 10);
    for (const name of ['mill', 'mill-hand', 'mill-electric', ...names]) {
      assert.ok(icons.includes(`beanconqueror-${name}.svg`), name);
    }
  });

  test('are there for each kind of preparation', () => {
    const rules = readFileSync(
      join(ASSETS, '../stores/preparations/preparation-type-rules.ts'),
      'utf8',
    );
    const names = [...rules.matchAll(/'(beanconqueror-[a-z0-9-]+)'/g)].map(
      ([, name]) => name,
    );
    assert.ok(names.length > 40);
    for (const name of names) {
      assert.ok(icons.includes(`${name}.svg`), name);
    }
  });

  // An ion-icon does not come out in a picture, so the signs are copied there.
  test('are the ones drawn in the shared pictures', () => {
    const drawn = {
      'brew-share': ['nodo-snowflake', 'iconoven-thaw'],
      'bean-share': ['nodo-snowflake', 'iconoven-thaw', 'nodo-flame'],
    };
    for (const [picture, signs] of Object.entries(drawn)) {
      const html = readFileSync(
        join(ASSETS, `../components/${picture}/${picture}.component.html`),
        'utf8',
      );
      for (const sign of signs) {
        const paths = svgOf(`beanconqueror-${sign}.svg`).matchAll(
          / d="([^"]+)"/g,
        );
        for (const [, path] of paths) {
          assert.ok(html.includes(path), `${sign} in ${picture}`);
        }
      }
    }
  });

  // They are masks in another size than the stars and beans they are shown at.
  test('of a rating are scaled to their place, and a half one turns with the text', () => {
    const styles = readFileSync(join(ASSETS, '../app/app.scss'), 'utf8');
    const rule = (selector: string) =>
      styles.split(`\n  ${selector} {`)[1]?.split('}')[0] ?? '';
    const all = rule('.star-half,\n  .star-full,\n  .star-empty');
    assert.match(all, /mask-repeat: no-repeat/);
    assert.match(all, /mask-size: 100% 100%/);
    assert.match(
      rule('.bean-display .star-half:dir(rtl)'),
      /transform: scaleX\(-1\)/,
    );
    // Drawn to their edge, so five stars that overlap look like one bar.
    const brewStars = styles.split('\n  .brew-stars {')[1]?.split('\n  }')[0];
    assert.ok(brewStars);
    assert.doesNotMatch(brewStars, /margin[\w-]*:\s*-/);
    const halves = styles.match(/linear-gradient\(\s*90deg[^;]*/g) ?? [];
    assert.equal(halves.length, 2);
    for (const half of halves) {
      assert.equal(half.match(/\) 50%/g)?.length, 2, half);
    }
  });
});
