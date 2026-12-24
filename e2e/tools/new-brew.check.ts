import assert from 'node:assert/strict';
import { existsSync, globSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  formProblem,
  PARTS,
  WAITING_BROWSER_SPECS,
  WAITING_SPECS,
} from './new-brew.ts';

const repo = fileURLToPath(new URL('../..', import.meta.url));
const DRIVERS = 'src/test-utils/brew-screen-drivers.ts';
const ENVIRONMENT = 'src/environments/environment.ts';

interface Configuration {
  readonly fileReplacements: readonly { replace: string; with: string }[];
  readonly include?: readonly string[];
}

const { architect } = (
  JSON.parse(readFileSync(`${repo}angular.json`, 'utf8')) as {
    projects: {
      app: {
        architect: Record<
          'build' | 'test',
          { configurations: Record<string, Configuration> }
        >;
      };
    };
  }
).projects.app;
const { build, test: tests } = architect;

/** What takes the place of which file. */
function swaps({ fileReplacements }: Configuration): Record<string, string> {
  return Object.fromEntries(
    fileReplacements.map((swap) => [swap.replace, swap.with]),
  );
}

const loaded = new Map<string, readonly string[]>();

/** The files that `file` loads; what it takes only types from is none of them. */
function loadedBy(file: string): readonly string[] {
  const known = loaded.get(file);
  if (known) {
    return known;
  }
  const source = readFileSync(`${repo}${file}`, 'utf8');
  const found = [
    ...source.matchAll(
      /^(?:import|export)\s+(?!type\b)[^;]*?from\s+'(\.[^']+)'/gm,
    ),
  ]
    .map(([, path]) => `${posix.join(posix.dirname(file), path)}.ts`)
    .filter((path) => existsSync(`${repo}${path}`));
  loaded.set(file, found);
  return found;
}

/** Whether `file` loads `wanted`, itself or through another one. */
function loads(
  file: string,
  wanted: string,
  seen = new Set<string>(),
): boolean {
  if (file === wanted) {
    return true;
  }
  if (seen.has(file)) {
    return false;
  }
  seen.add(file);
  return loadedBy(file).some((next) => loads(next, wanted, seen));
}

describe('the build with the new form of a brew', () => {
  test('differs from that of today in the same files, for a computer and for a phone', () => {
    const { [ENVIRONMENT]: environment, ...phone } = swaps(
      build.configurations['new-brew-release'],
    );

    assert.deepEqual(phone, swaps(build.configurations['new-brew']));
    assert.equal(
      environment,
      swaps(build.configurations['production'])[ENVIRONMENT],
    );
  });

  test('takes every file that ends in .new.ts, and the unit tests do, too', () => {
    const files = globSync('src/**/*.new.ts', { cwd: repo });
    const all = Object.fromEntries(
      files.map((file) => [file.replace(/\.new\.ts$/, '.ts'), file]),
    );
    const { [DRIVERS]: drivers, ...ofTheApp } = all;

    assert.deepEqual(swaps(tests.configurations['new-brew']), all);
    assert.ok(drivers);
    for (const [today, anew] of Object.entries(ofTheApp)) {
      assert.equal(swaps(build.configurations['new-brew'])[today], anew);
    }
  });
});

describe('formProblem', () => {
  type Build = Parameters<typeof formProblem>[1];
  const NEW: Build = {
    folder: 'www-new',
    command: 'pnpm run build:new-brew',
    form: 'new',
  };
  const TODAY: Build = {
    folder: 'www',
    command: 'pnpm run build',
    form: 'today',
  };
  const shared = [
    'src/main.ts',
    // The stylesheets of all components are in the report, whether an app holds them or not.
    'src/app/brew/brew-add/brew-add.component.scss',
    'src/components/brews/graph/uplot-renderer.ts',
    // Beside components of the form of today, but the large graph and the new form need them as well.
    'src/app/brew/brew-flow/live-view-sheet.component.ts',
    'src/components/brews/brew-brewing-graph/live-series-state.ts',
    'src/components/brews/brew-brewing-preparation-device/sanremo-place-sheet.component.ts',
  ];
  const today = [
    'src/app/brew/brew-add/brew-add.component.ts',
    'src/components/brews/brew-brewing/brew-brewing.component.ts',
  ];
  const anew = ['src/app/brew/brew-form/brew-new.page.ts'];

  test('finds none in a build that holds its form of a brew and no other', () => {
    assert.equal(formProblem([...shared, ...today], TODAY), undefined);
    assert.equal(formProblem([...shared, ...anew], NEW), undefined);
  });

  test('names what a build holds of the other form', () => {
    assert.equal(
      formProblem([...shared, ...anew, ...today], NEW),
      `The build in www-new also holds ${today[0]}. Run "pnpm run build:new-brew" again.`,
    );
    assert.equal(
      formProblem([...shared, ...anew, ...today], TODAY),
      `The build in www also holds ${anew[0]}. Run "pnpm run build" again.`,
    );
  });

  test('finds a single part of the other form', () => {
    const passes = (part: string, own: readonly string[], build: Build) =>
      !formProblem([...shared, ...own, part], build)?.includes(part);

    assert.deepEqual(
      [
        'src/app/baristamode/barista/barista.page.ts',
        'src/app/brew/brew-flow/brew-flow.component.ts',
        'src/components/brew-timer/brew-timer.component.ts',
        'src/components/brews/brew-brewing-graph/brew-brewing-graph.component.ts',
        'src/components/brews/brew-brewing-preparation-device/brew-brewing-preparation-device.component.ts',
        'src/components/timer/timer.component.ts',
      ].filter((part) => passes(part, anew, NEW)),
      [],
    );
    assert.deepEqual(
      [
        'src/app/baristamode/barista-live/barista-live.page.ts',
        'src/app/brew/live/live-view.component.ts',
        'src/app/brew/machines/machine-face.ts',
        'src/app/brew/sheets/change-sheet.component.ts',
        'src/components/brews/live/live-chart/live-chart.component.ts',
        'src/test-utils/played-brew/played-session.ts',
      ].filter((part) => passes(part, today, TODAY)),
      [],
    );
  });

  test('knows the parts of the form of today where they lie', () => {
    assert.deepEqual(
      PARTS.today.filter((part) => !existsSync(`${repo}src/${part}`)),
      [],
    );
  });

  test('refuses a build with the other form alone, and one with none', () => {
    for (const inputs of [today, shared]) {
      assert.match(formProblem(inputs, NEW) ?? '', /lacks its form of a brew/);
    }
  });
});

describe('the tests of a brew', () => {
  test('run on the new form as well, or wait for it', () => {
    const through = globSync('src/**/*.spec.ts', { cwd: repo }).filter((spec) =>
      loads(spec, DRIVERS),
    );
    const { include = [] } = tests.configurations['new-brew'];
    const listed = [...include, ...WAITING_SPECS];

    assert.deepEqual(
      through.filter((spec) => !listed.includes(spec)),
      [],
      'name them in the tests "new-brew" of angular.json, or in WAITING_SPECS',
    );
    assert.deepEqual(
      listed.filter((spec) => !through.includes(spec)),
      [],
      'they work no screen of a brew through its driver',
    );
    assert.deepEqual(
      include.filter((spec) => WAITING_SPECS.includes(spec)),
      [],
      'they run already',
    );
  });

  test('that wait are there', () => {
    const gone = [...WAITING_SPECS, ...WAITING_BROWSER_SPECS].filter(
      (spec) => !existsSync(`${repo}${spec}`),
    );
    assert.deepEqual(gone, []);
  });
});
