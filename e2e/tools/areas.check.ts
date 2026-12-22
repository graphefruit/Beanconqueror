import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  areasOf,
  selectSpecs,
  SMOKE_SPEC,
  SOURCE_AREAS,
  SPEC_AREAS,
  specsOf,
} from './areas.ts';

const repo = fileURLToPath(new URL('../..', import.meta.url));
const specsOnDisk = readdirSync(`${repo}e2e`)
  .filter((file) => file.endsWith('.spec.ts'))
  .map((file) => `e2e/${file}`);

/**
 * Hints that a spec reads or shows a date, an age, a date sort, the daily statistics or an Excel
 * file. CI runs only the specs tagged `@date` in UTC, so a spec with a hint and no tag would lose
 * its UTC check without anyone noticing.
 */
const DATE_HINTS =
  /local-time|support\/statistics|setFixedTime|\b\d\d\.\d\d\.20\d\d\b|last used|roast(ing)?[ _]date|buy date|purchase date|freez(e|ing)[ _]date|frozen information|thaw|excel|date format|days without|days_ago|unwrapped|calendar|BREW_DATE/i;

function specsFor(...changed: string[]): readonly string[] {
  const selection = selectSpecs(changed, specsOnDisk);
  assert.equal(selection.all, false);
  return selection.all ? [] : selection.specs;
}

describe('the area map', () => {
  test('gives every spec at least one area', () => {
    const untagged = specsOnDisk.filter(
      (spec) => (SPEC_AREAS[spec]?.length ?? 0) === 0,
    );
    assert.deepEqual(untagged, [], 'add these specs to SPEC_AREAS');
  });

  test('tags every spec with a date hint @date, so it also runs in UTC', () => {
    const untagged = specsOnDisk.filter(
      (spec) =>
        DATE_HINTS.test(readFileSync(`${repo}${spec}`, 'utf8')) &&
        !SPEC_AREAS[spec]?.includes('@date'),
    );
    assert.deepEqual(untagged, [], 'add @date to these specs in SPEC_AREAS');
  });

  test('gives the UTC run the date specs only', () => {
    const dated = specsOf('@date');
    assert.ok(dated.includes('e2e/statistic.spec.ts'));
    assert.ok(dated.includes('e2e/bean-freeze.spec.ts'));
    assert.ok(!dated.includes(SMOKE_SPEC));
    assert.ok(dated.length < specsOnDisk.length / 2);
  });

  test('lists no spec that is gone', () => {
    const gone = Object.keys(SPEC_AREAS).filter(
      (spec) => !specsOnDisk.includes(spec),
    );
    assert.deepEqual(gone, []);
  });

  test('lists no source path that is gone', () => {
    const gone = Object.keys(SOURCE_AREAS).filter(
      (source) => !existsSync(`${repo}${source}`),
    );
    assert.deepEqual(gone, [], 'moved or deleted: update SOURCE_AREAS');
  });

  test('covers every area of a source path by a spec', () => {
    const covered = new Set(Object.values(SPEC_AREAS).flat());
    const uncovered = Object.values(SOURCE_AREAS)
      .flat()
      .filter((area) => !covered.has(area));
    assert.deepEqual(uncovered, []);
  });
});

describe('areasOf', () => {
  test('finds the area of a file in an area folder', () => {
    assert.deepEqual(areasOf('src/app/brew/brew-add/brew-add.component.ts'), [
      '@brew',
    ]);
    assert.deepEqual(areasOf('src/app/fields/fields.page.ts'), [
      '@bean',
      '@brew',
      '@profile',
    ]);
    assert.deepEqual(areasOf('src/stores/beans/bean.store.ts'), ['@bean']);
  });

  test('gives no area to files without E2E', () => {
    for (const path of [
      'android/app/build.gradle',
      'ios/App/App/Info.plist',
      'docs/ARCHITECTURE.md',
      'README.md',
      'src/app/brew/__tests__/brew-add.spec.ts',
      'src/services/uiHelper/uiHelper.spec.ts',
      'e2e/perf/large-data.perf.ts',
      'e2e/tools/areas.check.ts',
    ]) {
      assert.deepEqual(areasOf(path), [], path);
    }
  });

  test('knows no area of shared code', () => {
    for (const path of [
      'src/global.scss',
      'src/assets/i18n/en.json',
      'src/components/header/header.component.ts',
      'e2e/fixtures.ts',
      'e2e/support/seed.ts',
      'e2e/tools/build-server.ts',
      'playwright.config.ts',
      'package.json',
    ]) {
      assert.equal(areasOf(path), undefined, path);
    }
  });
});

describe('selectSpecs', () => {
  test('a brew change runs the brew specs and the smoke test only', () => {
    const specs = specsFor('src/app/brew/brew-add/brew-add.component.html');
    assert.ok(specs.includes(SMOKE_SPEC));
    assert.ok(specs.includes('e2e/brew-journey.spec.ts'));
    assert.ok(specs.includes('e2e/reading-order.spec.ts'));
    assert.ok(!specs.includes('e2e/bean-add.spec.ts'));
    assert.ok(!specs.includes('e2e/tablet.spec.ts'));
    assert.ok(
      specs.every(
        (spec) => spec === SMOKE_SPEC || SPEC_AREAS[spec]?.includes('@brew'),
      ),
    );
  });

  test('a change of what runs a brew runs the barista specs as well', () => {
    for (const path of [
      'src/brew-session/rules/brewFieldLayout.ts',
      'src/components/brew-timer/brew-timer.component.ts',
      'src/components/brews/brew-brewing/brew-brewing.component.ts',
      'src/stores/sanremo/sanremo-machines.service.ts',
    ]) {
      const specs = specsFor(path);
      assert.ok(specs.includes('e2e/baristamode.spec.ts'), path);
      assert.ok(specs.includes('e2e/brew-journey.spec.ts'), path);
    }
  });

  test('a changed spec runs itself', () => {
    assert.deepEqual(specsFor('e2e/tablet.spec.ts', 'docs/TESTING.md'), [
      SMOKE_SPEC,
      'e2e/tablet.spec.ts',
    ]);
  });

  test('a deleted spec is not run', () => {
    assert.deepEqual(specsFor('e2e/removed.spec.ts'), [SMOKE_SPEC]);
  });

  test('a change without E2E runs the smoke test only', () => {
    assert.deepEqual(specsFor('ios/App/Podfile', 'README.md'), [SMOKE_SPEC]);
    assert.deepEqual(specsFor(), [SMOKE_SPEC]);
  });

  test('a file of no known area runs the full suite', () => {
    assert.deepEqual(
      selectSpecs(['src/app/beans/beans.page.ts', 'src/global.scss'], []),
      { all: true, cause: 'src/global.scss' },
    );
  });
});
