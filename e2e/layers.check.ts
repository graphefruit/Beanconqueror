import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { ESLint, Linter } from 'eslint';
import tseslint from 'typescript-eslint';

/**
 * ESLint holds the layers with lists of patterns (eslint.config.mjs). A list
 * that misses a folder or a package says nothing: the import just passes. So
 * the lists are tried here with the folders and packages the app has.
 */

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SESSION = 'src/brew-session/probe.ts';
const SESSION_SERVICE = 'src/brew-session/brew-sessions.service.ts';
const RULE = 'src/brew-session/rules/probe.ts';
const CORE = 'src/stores/core';

const eslint = new ESLint({ cwd: ROOT });

/** Those of the lines that may stand in the file. */
async function allowedIn(
  file: string,
  lines: readonly string[],
): Promise<string[]> {
  const config = await eslint.calculateConfigForFile(join(ROOT, file));
  const lists = Object.entries(config?.rules ?? {}).filter(([name]) =>
    name.startsWith('no-restricted-'),
  );
  const linter = new Linter();
  return lines.filter((line) => {
    const problems = linter.verify(
      line,
      {
        files: ['**/*.ts'],
        languageOptions: { parser: tseslint.parser },
        rules: Object.fromEntries(lists),
      },
      'probe.ts',
    );
    assert.ok(!problems.some(({ fatal }) => fatal), `cannot parse: ${line}`);
    return problems.length === 0;
  });
}

const importOf = (source: string) => `import { it } from '${source}';`;

describe('the screens and components', () => {
  const FOLDERS = [
    'app/new-screen',
    'app/mill',
    'components/new-part',
    'components/ui/new-block',
    'directive',
    'popover/new-dialog',
  ];

  test('read stores and know no bus, also in a folder no list names', async () => {
    for (const folder of FOLDERS) {
      assert.deepEqual(
        await allowedIn(`src/${folder}/probe.ts`, [
          importOf('../../services/uiBrewStorage'),
          importOf('../../services/queueService/queue-service.service'),
          'const chosen = new EventEmitter<string>();',
        ]),
        [],
        folder,
      );
    }
  });

  test('stay below 600 lines, but for the large files of before', async () => {
    const limit = async (file: string): Promise<number | undefined> => {
      const config = await eslint.calculateConfigForFile(join(ROOT, file));
      const entry = (config?.rules?.['max-lines'] ?? []) as unknown[];
      return (entry[1] as { max: number } | undefined)?.max;
    };
    assert.equal(await limit('src/app/new-screen/probe.ts'), 600);
    assert.equal(await limit('src/services/probe.ts'), 600);
    assert.equal(await limit('src/app/app.component.ts'), undefined);
    assert.equal(await limit('src/app/new-screen/probe.spec.ts'), undefined);
  });
});

describe('the parts of a brew that are built anew', () => {
  const FOLDERS = [
    'app/baristamode/barista-live',
    'app/brew/brew-form/cards',
    'app/brew/live',
    'app/brew/machines/meticulous',
    'app/brew/sheets',
    'components/brews/devices-sheet',
    'components/brews/graph/line-chips',
    'components/brews/live/live-chart',
    'components/brews/note-line',
    'components/parameter/brew-form-preview',
  ];
  const DRIVERS = [
    importOf('../../services/coffeeBluetoothDevices/coffee-bluetooth-devices'),
    importOf('../../classes/devices'),
    importOf('../../classes/devices/bokooScale'),
    importOf('../../classes/preparationDevice'),
    importOf('../../classes/preparationDevice/sanremo/sanremoYOUDevice'),
  ];
  const BREW = [
    importOf('../../classes/brew/brew'),
    "import type { Brew } from '../../classes/brew/brew';",
  ];
  const OPENING = [
    "import { ModalController } from '@ionic/angular';",
    importOf('../../components/ui/sheet/open-sheet'),
    importOf('../../stores/brews/brew-commands'),
    importOf('../../stores/brews/brew-save-runner'),
  ];

  test('hold no driver, but know its types', async () => {
    const allowed = [
      importOf('../../classes/devices/types'),
      importOf('../../enums/preparationDevice/preparationDeviceType'),
      "import type { Move2Params } from '../../classes/preparationDevice/move2/move2Device';",
    ];
    for (const folder of FOLDERS) {
      for (const file of ['probe.component.ts', 'probe.ts']) {
        assert.deepEqual(
          await allowedIn(`src/${folder}/${file}`, [...allowed, ...DRIVERS]),
          allowed,
          `${folder}/${file}`,
        );
      }
    }
  });

  test('get what they show without the brew it is from', async () => {
    const allowed = [
      importOf('../../interfaces/brew/iBrew'),
      importOf('../../classes/brew/brewFlow'),
    ];
    for (const file of ['cards/probe.component.ts', 'probe.page.ts']) {
      assert.deepEqual(
        await allowedIn(`src/app/brew/brew-form/${file}`, [
          ...allowed,
          ...BREW,
        ]),
        allowed,
        file,
      );
    }
    // What saves the brew makes one of it.
    assert.deepEqual(
      await allowedIn('src/app/brew/brew-form/probe.ts', BREW),
      BREW,
    );
  });

  test('open and save nothing themselves where they stand in the form or the live view', async () => {
    const allowed = ["import { IonIcon } from '@ionic/angular';"];
    for (const folder of [
      'app/brew/brew-form/cards',
      'app/brew/brew-form/fields',
      'app/brew/brew-form/plate',
      'components/brews/graph/line-chips',
      'components/brews/live/live-chart',
      'components/brews/note-line',
    ]) {
      assert.deepEqual(
        await allowedIn(`src/${folder}/probe.component.ts`, [
          ...allowed,
          ...OPENING,
        ]),
        allowed,
        folder,
      );
    }
    assert.deepEqual(
      await allowedIn('src/app/brew/brew-form/probe.page.ts', OPENING),
      OPENING,
    );
  });

  test('have at most 250 lines, and 150 in a template', async () => {
    // The length needs no types, which take seconds to read.
    const counting = new ESLint({
      cwd: ROOT,
      ruleFilter: ({ ruleId }) => ruleId === 'max-lines',
      overrideConfig: {
        files: ['**/*.ts'],
        languageOptions: { parserOptions: { projectService: false } },
      },
    });
    const isTooLong = async (file: string, lines: readonly string[]) => {
      const [{ messages }] = await counting.lintText(lines.join('\n'), {
        filePath: join(ROOT, 'src/app/brew/brew-form', file),
      });
      assert.ok(!messages.some(({ fatal }) => fatal), `cannot parse ${file}`);
      return messages.length > 0;
    };
    const code = (count: number) =>
      Array.from({ length: count }, (_, i) => `export const line${i} = ${i};`);
    const template = (count: number) =>
      Array.from({ length: count }, (_, i) => `<p>${i}</p>`);
    const withTemplate = (count: number) => [
      '@Component({ template: `',
      ...template(count),
      '` })',
      'export class Probe {}',
    ];

    assert.equal(await isTooLong('probe.ts', code(250)), false);
    assert.equal(await isTooLong('probe.ts', code(251)), true);
    assert.equal(await isTooLong('probe.component.html', template(150)), false);
    assert.equal(await isTooLong('probe.component.html', template(151)), true);
    assert.equal(
      await isTooLong('probe.component.ts', withTemplate(150)),
      false,
    );
    assert.equal(
      await isTooLong('probe.component.ts', withTemplate(151)),
      true,
    );
  });
});

describe('the app language', () => {
  // One file per block of the configuration: a later block replaces the list of an earlier one.
  const FILES = [
    'src/services/probe.ts',
    'src/stores/mills/probe-rules.ts',
    'src/app/app.component.ts',
    'src/app/mill/probe.ts',
    'src/components/ui/probe.ts',
    SESSION,
    RULE,
  ];

  test('reaches Intl, toLocale* and localeCompare as a language tag only', async () => {
    const allowed = [
      'new Intl.NumberFormat(languageTag(language), { signDisplay: "always" });',
      "new Intl.DisplayNames([languageTag(language), 'en'], { type: 'region' });",
      'new Intl.NumberFormat(undefined, {});',
      'new Intl.Segmenter();',
      "day.toLocaleLowerCase(); day.toLocaleLowerCase('en-US');",
      'day.toLocaleDateString(languageTag(language), {});',
      'a.localeCompare(b); a.localeCompare(b, undefined, { numeric: true });',
      'a.localeCompare(b, languageTag(language));',
    ];
    for (const file of FILES) {
      assert.deepEqual(
        await allowedIn(file, [
          ...allowed,
          'new Intl.NumberFormat(language);',
          'new Intl.DateTimeFormat(this.language(), { weekday: "long" });',
          'day.toLocaleDateString(this.translate.getCurrentLang());',
          'day.toLocaleLowerCase(this.language());',
          'a.localeCompare(b, language);',
        ]),
        allowed,
        file,
      );
    }
  });
});

describe('the rules of the stores', () => {
  test('get what they need as a parameter and import at most its type', async () => {
    const allowed = [
      importOf('./mill-rules'),
      importOf('../core/number-text'),
      "import type { MillStore } from './mill.store';",
      "import type { UIBrewStorage } from '../../services/uiBrewStorage';",
    ];
    assert.deepEqual(
      await allowedIn('src/stores/mills/probe-rules.ts', [
        ...allowed,
        importOf('./mill.store'),
        importOf('./mill-commands'),
        importOf('./mill-action-runner'),
        importOf('../../services/uiBrewStorage'),
        importOf('../../app/mill/mill-menu'),
        importOf('../../popover/actions/actions.component'),
      ]),
      allowed,
    );
  });
});

describe('the brew session', () => {
  test('uses rxjs and moment of the packages of the app', async () => {
    const { dependencies, devDependencies } = JSON.parse(
      readFileSync(join(ROOT, 'package.json'), 'utf8'),
    ) as Record<string, Record<string, string>>;
    const packages = Object.keys({ ...dependencies, ...devDependencies });
    assert.deepEqual(await allowedIn(SESSION, packages.map(importOf)), [
      importOf('moment'),
      importOf('rxjs'),
    ]);
  });

  test('uses the signals and types of Angular', async () => {
    const signals = [
      "import { computed, signal, untracked } from '@angular/core';",
      "import type { Signal } from '@angular/core';",
    ];
    assert.deepEqual(
      await allowedIn(SESSION, [
        ...signals,
        "import { inject } from '@angular/core';",
        "import { toSignal } from '@angular/core/rxjs-interop';",
      ]),
      signals,
    );
  });

  test('injects where the machine of a brew is held, which knows no screen and no plugin either', async () => {
    const injects =
      "import { DestroyRef, effect, inject } from '@angular/core';";
    const lines = [
      injects,
      importOf('../app/it'),
      importOf('@ionic/angular'),
      importOf('../services/uiBrewStorage'),
    ];
    assert.deepEqual(
      await allowedIn('src/brew-session/machine-connections.service.ts', lines),
      [injects],
    );
    assert.deepEqual(await allowedIn(SESSION, lines), []);
  });

  test('knows no screen and no plugin of the app', async () => {
    const folders = [
      'app',
      'components',
      'directive',
      'native',
      'pipes',
      'popover',
    ];
    assert.deepEqual(
      await allowedIn(
        SESSION,
        folders.map((folder) => importOf(`../${folder}/it`)),
      ),
      [],
    );
  });

  test('meets the app in the service that opens it, and nowhere else', async () => {
    const ofTheApp = [
      "import { DestroyRef, effect, inject } from '@angular/core';",
      "import { Platform } from '@ionic/angular';",
      "import { TranslateService } from '@ngx-translate/core';",
      importOf(
        '../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service',
      ),
    ];
    assert.deepEqual(
      await allowedIn(SESSION_SERVICE, [
        ...ofTheApp,
        "import { ChangeDetectorRef } from '@angular/core';",
        "import { ModalController } from '@ionic/angular';",
        importOf('@capacitor/app'),
        importOf('../app/brew/it'),
        importOf('../components/it'),
        importOf('../native/it'),
        importOf('../services/queueService/queue-service.service'),
        importOf('../services/uiBrewStorage'),
      ]),
      ofTheApp,
    );
    assert.deepEqual(await allowedIn(SESSION, ofTheApp), []);
  });
});

describe('the rules of a brew', () => {
  test('use what calculates in the store core, not what keeps a state or injects', async () => {
    const files = readdirSync(join(ROOT, CORE)).filter((name) =>
      name.endsWith('.ts'),
    );
    const calculating = files.filter(
      (name) =>
        !/^export (abstract )?class |\binject\(/m.test(
          readFileSync(join(ROOT, CORE, name), 'utf8'),
        ),
    );
    const importsOf = (names: readonly string[]) =>
      names.map((name) => importOf(`../../stores/core/${name.slice(0, -3)}`));
    assert.ok(calculating.length < files.length);
    assert.deepEqual(
      await allowedIn(RULE, importsOf(files)),
      importsOf(calculating),
    );
  });

  test('know nothing above them but its types', async () => {
    const allowed = [
      importOf('./timer-status'),
      importOf('../../stores/brews/brew-bar-rules'),
      "import type { SessionClock } from '../session-clock';",
      "import type { Brew } from '../../classes/brew/brew';",
    ];
    assert.deepEqual(
      await allowedIn(RULE, [
        ...allowed,
        importOf('../session-clock'),
        importOf('../../classes/brew/brew'),
        importOf('../../services/uiLog'),
        importOf('../../stores/brews/brew-commands'),
        importOf('../../stores/brews/brew-usage.store'),
      ]),
      allowed,
    );
  });

  test('read no clock, storage or DOM, start no timer and keep no state', async () => {
    const allowed = [
      "import moment from 'moment';",
      "moment(brewedAt).startOf('day');",
      'new Date(brewedAt).getTime();',
      'const LONGEST_BREW = 3600;',
      'function sum() { let grams = 0; return grams; }',
    ];
    assert.deepEqual(
      await allowedIn(RULE, [
        ...allowed,
        'Date.now();',
        'new Date();',
        'moment();',
        'moment.utc();',
        'performance.now();',
        "localStorage.getItem('brew');",
        'setTimeout(() => undefined, 100);',
        'setInterval(() => undefined, 100);',
        "document.querySelector('brew-timer');",
        'let lastWeight = 0;',
        'export let lastWeight = 0;',
        "import { signal } from '@angular/core';",
        "import type { Signal } from '@angular/core';",
        "import { Subject } from 'rxjs';",
      ]),
      allowed,
    );
  });
});

test('the connection a brew shares with the screens uses no storage and no bus', async () => {
  assert.deepEqual(
    await allowedIn('src/stores/sanremo/sanremo-machines.service.ts', [
      importOf('../../services/uiPreparationStorage'),
      importOf('../../services/queueService/queue-service.service'),
    ]),
    [],
  );
});

test('the brew session and its rules fetch nothing past their imports', async () => {
  const fetches = [
    "void import('../app/brew/brew.page');",
    'UIAlert.getInstance().showMessage();',
    'UISettingsStorage.instance.getSettings();',
    'class Session { private static instance: Session; }',
  ];
  assert.deepEqual(await allowedIn(SESSION, fetches), []);
  assert.deepEqual(await allowedIn(RULE, fetches), []);
});
