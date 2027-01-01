import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { compile } from 'sass';

/**
 * The design tokens as the app gets them: src/theme/bq-tokens.scss compiled
 * over the older palette of src/theme/variables.scss, with the custom
 * properties of each mode resolved. Contrast is measured on these values, and
 * the copies outside CSS (native resources, index.html) are held to them.
 */

const ROOT = fileURLToPath(new URL('..', import.meta.url));

function read(path: string): string {
  return readFileSync(join(ROOT, path), 'utf8');
}

function stylesheet(path: string): string {
  return compile(join(ROOT, path)).css.replace(/\/\*[\s\S]*?\*\//g, '');
}

const CSS = stylesheet('src/theme/bq-tokens.scss');

const MODES = ['light', 'dark'] as const;
/** The same two with only paper and ink. */
const BLACK_AND_WHITE = [
  'light black and white',
  'dark black and white',
] as const;
type Mode = (typeof MODES | typeof BLACK_AND_WHITE)[number];
const ONLY_INK = '[data-pref-black-and-white=true]';

// Ascending specificity: a later selector wins over an earlier one.
const SCOPES: Record<Mode, readonly string[]> = {
  light: [':root', ':root.md'],
  dark: [':root', '.ion-palette-dark', ':root.md', ':root.ion-palette-dark.md'],
  'light black and white': [':root', ':root.md', `:root.md${ONLY_INK}`],
  'dark black and white': [
    ':root',
    '.ion-palette-dark',
    ':root.md',
    ':root.ion-palette-dark.md',
    `:root.ion-palette-dark.md${ONLY_INK}`,
  ],
};

// What a phone of 320 changes; it does not count for the widths above.
const NARROW = /@media \(max-width: 320px\) \{\s*:root \{([^}]*)\}\s*\}/;

// The high contrast of the system takes its own pair for what is chosen.
const FORCED = /@media \(forced-colors: active\) \{\s*[^{}]*\{[^}]*\}\s*\}/;

// In the order in which the app loads them (angular.json).
const LOADED =
  stylesheet('src/theme/variables.scss') +
  CSS.replace(NARROW, '').replace(FORCED, '');

function rulesOf(css: string) {
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(
    ([, selectors, body]) => ({
      selectors: selectors.split(',').map((selector) => selector.trim()),
      declarations: [...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(
        ([, name, value]) => [name, value.trim()] as const,
      ),
    }),
  );
}

const RULES = rulesOf(LOADED);

/** The custom properties that these selectors declare, the later one winning. */
function declared(scopes: readonly string[]): Map<string, string> {
  const values = new Map<string, string>();
  for (const scope of scopes) {
    for (const rule of RULES.filter((r) => r.selectors.includes(scope))) {
      for (const [name, value] of rule.declarations) values.set(name, value);
    }
  }
  return values;
}

/** The same for each mode. */
function perMode(
  scopes: (mode: Mode) => readonly string[],
): Record<Mode, Map<string, string>> {
  return Object.fromEntries(
    [...MODES, ...BLACK_AND_WHITE].map((mode) => [
      mode,
      declared(scopes(mode)),
    ]),
  ) as Record<Mode, Map<string, string>>;
}

const DECLARED = perMode((mode) => SCOPES[mode]);

/** What the dark head declares for itself. */
const HEAD = perMode((mode) => [
  '.bq-on-head',
  `${SCOPES[mode].at(-1)} .bq-on-head`,
]);

/** What the screen for photos declares for itself, dark in every mode. */
const PHOTOS = perMode((mode) => [
  'ion-modal.bq-always-dark',
  ...(mode.endsWith('white')
    ? [`:root${ONLY_INK} ion-modal.bq-always-dark`]
    : []),
]);

const REFERENCE = /var\((--[\w-]+)\)/g;

function token(mode: Mode, name: string): string {
  const value = DECLARED[mode].get(name);
  assert.ok(value, `${name} is not declared in ${mode} mode`);
  return value.replace(REFERENCE, (_, inner: string) => token(mode, inner));
}

/** A value worked out on an element, from what the names in it come to there. */
function workedOut(
  mode: Mode,
  own: ReadonlyMap<string, string>,
  value: string,
): string {
  return value.replace(REFERENCE, (_, inner: string) =>
    tokenOn(mode, own, inner),
  );
}

/** What a name comes to on an element: one it does not declare, as on the page. */
function tokenOn(
  mode: Mode,
  own: ReadonlyMap<string, string>,
  name: string,
): string {
  const value = own.get(name);
  return value ? workedOut(mode, own, value) : token(mode, name);
}

type Rgba = [number, number, number, number];

// Sass writes a mix that comes to one of them by its name.
const NAMED: Record<string, Rgba> = {
  black: [0, 0, 0, 1],
  white: [255, 255, 255, 1],
};

function parse(colour: string): Rgba {
  if (colour in NAMED) return NAMED[colour];
  const hex = colour.match(/^#([\da-f]{3}|[\da-f]{6})$/i)?.[1];
  if (hex) {
    const full =
      hex.length === 3 ? [...hex].map((digit) => digit + digit).join('') : hex;
    return [0, 2, 4]
      .map((at) => parseInt(full.slice(at, at + 2), 16))
      .concat(1) as Rgba;
  }
  const rgb = colour.match(/^rgba?\(([^)]+)\)$/)?.[1];
  assert.ok(rgb, `not a colour: ${colour}`);
  // Sass writes mixed colours as percentages.
  const [r, g, b, a = 1] = rgb
    .split(',')
    .map((part) =>
      part.trim().endsWith('%') ? parseFloat(part) * 2.55 : Number(part),
    );
  assert.ok([r, g, b, a].every(Number.isFinite), `not a colour: ${colour}`);
  return [r, g, b, a];
}

function hex(colour: string): string {
  return (
    '#' +
    parse(colour)
      .slice(0, 3)
      .map((channel) => channel.toString(16).padStart(2, '0'))
      .join('')
  );
}

function luminance([r, g, b]: Rgba): number {
  const linear = (channel: number) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

/** WCAG 2 contrast; a translucent foreground is laid over the background. */
function contrast(foreground: string, background: string): number {
  const ground = parse(background);
  const [r, g, b, a] = parse(foreground);
  const over = [r, g, b].map((channel, i) => channel * a + ground[i] * (1 - a));
  const [light, dark] = [luminance([...over, 1] as Rgba), luminance(ground)];
  return (Math.max(light, dark) + 0.05) / (Math.min(light, dark) + 0.05);
}

const TEXT = 4.5;
const UI = 3;
/** Text where there is only paper and ink. */
const INK = 7;

/** A colour, the grounds it is read on, and the least contrast there. */
type Pair = [string, string[], number];

/** The pairs that miss their contrast, with the colours that `colour` gives. */
function tooFaint(
  pairs: readonly Pair[],
  colour: (name: string) => string,
): string[] {
  return pairs.flatMap(([foreground, grounds, minimum]) =>
    grounds
      .map((ground) => ({
        ground,
        ratio: contrast(colour(foreground), colour(ground)),
      }))
      .filter(({ ratio }) => ratio < minimum)
      .map(
        ({ ground, ratio }) =>
          `${foreground} on ${ground}: ${ratio.toFixed(2)}`,
      ),
  );
}

/** The pairs with what black and white asks of them. */
function inInk(pairs: readonly Pair[]): Pair[] {
  return pairs.map(([foreground, grounds, minimum]) => [
    foreground,
    grounds,
    minimum === TEXT ? INK : UI,
  ]);
}

describe('the call to action colour', () => {
  const SUFFIXES = [
    '',
    '-rgb',
    '-contrast',
    '-contrast-rgb',
    '-shade',
    '-tint',
  ];

  for (const mode of MODES) {
    test(`Ionic's accent is --bq-action-primary in ${mode} mode`, () => {
      for (const suffix of SUFFIXES) {
        assert.equal(
          DECLARED[mode].get(`--ion-color-accent${suffix}`),
          `var(--bq-action-primary${suffix})`,
        );
        assert.equal(
          token(mode, `--ion-color-accent${suffix}`),
          token(mode, `--bq-action-primary${suffix}`),
        );
      }
    });
  }

  test('its fill is written down once', () => {
    const accent = new RegExp(`--ion-color-accent(${SUFFIXES.join('|')}):`);
    const elsewhere = (
      readdirSync(join(ROOT, 'src'), { recursive: true }) as string[]
    )
      .filter(
        (path) => path.endsWith('.scss') && !path.endsWith('bq-tokens.scss'),
      )
      .filter((path) => {
        const text = read(join('src', path));
        return /#c73545/i.test(text) || accent.test(text);
      });

    assert.deepEqual(elsewhere, []);
    assert.equal(
      read('src/theme/bq-tokens.scss').match(/#c73545/gi)?.length,
      1,
    );
  });
});

describe('the corners', () => {
  test('are 16 on a sheet and 12 on all that holds something', () => {
    const corner = (name: string) => token('light', `--bq-radius-${name}`);

    assert.equal(corner('sheet'), '16px');
    for (const name of ['card', 'field', 'tile', 'overlay']) {
      assert.equal(corner(name), '12px', name);
    }
  });

  test('of the building blocks come from the tokens, but for a circle', () => {
    const folder = 'src/components/ui';
    const own = (
      readdirSync(join(ROOT, folder), { recursive: true }) as string[]
    )
      .filter((path) => /\.(scss|component\.ts)$/.test(path))
      .flatMap((path) =>
        [
          ...read(join(folder, path)).matchAll(
            /(?:border(?:-[a-z]+)*|--border)-radius:\s*([^;]+);/g,
          ),
        ]
          .map(([, value]) => value)
          .filter((value) => /\d(px|rem|em)\b/.test(value))
          .map((value) => `${path}: ${value}`),
      );

    assert.deepEqual(own, []);
  });
});

describe('headings and the room around them', () => {
  const px = (name: string, from = DECLARED.light) => {
    const value = from.get(name);
    assert.ok(value, `${name} is not declared`);
    const [, number, unit] = value.match(/^(?:min\()?([\d.]+)(rem|px)/) ?? [];
    return Number(number) * (unit === 'rem' ? 16 : 1);
  };

  test('a section leads its rows: larger than a name, a name larger than a hint', () => {
    const sizes = [
      '--bq-type-section',
      '--bq-type-state-head',
      '--bq-type-body',
      '--bq-type-caption',
    ].map((name) => px(name));

    assert.deepEqual(sizes, [20, 18, 16, 14]);
  });

  test('have one set of measures', () => {
    const measures = {
      '--bq-card-gap': '12px',
      '--bq-field-gap': '12px',
      '--bq-section-pad': '16px',
      '--bq-section-before': '18px',
      '--bq-section-after': '18px',
      '--bq-group-before': '26px',
      '--bq-group-after': '10px',
      '--bq-row-height': '52px',
      '--bq-head-row': '52px',
      '--bq-toggle-width': '46px',
      '--bq-toggle-height': '28px',
      '--bq-toggle-handle-size': '22px',
      '--bq-toggle-border-width': '2px',
    };

    assert.deepEqual(
      Object.fromEntries(
        Object.keys(measures).map((name) => [name, token('light', name)]),
      ),
      measures,
    );
  });

  test('a phone of 320 and large text give the words more room', () => {
    const narrow = new Map(
      [...(CSS.match(NARROW)?.[1] ?? '').matchAll(/(--[\w-]+): ([^;]+);/g)].map(
        ([, name, value]) => [name, value],
      ),
    );

    assert.equal(narrow.get('--bq-section-pad'), 'var(--bq-space-3)');
    assert.equal(px('--bq-type-section', narrow), 19);
    assert.equal(declared(['.bq-large']).get('--bq-section-pad'), '14px');
  });
});

describe('contrast of the token pairs (WCAG AA)', () => {
  const GROUNDS = ['--bq-surface-page', '--bq-surface-card'];
  const PAIRS: Pair[] = [
    ['--bq-text-primary', GROUNDS, TEXT],
    // Quiet text: secondary lines, captions, placeholders.
    ['--bq-text-secondary', GROUNDS, TEXT],
    ['--bq-text-placeholder', GROUNDS, TEXT],
    ['--bq-text-accent', GROUNDS, TEXT],
    ['--bq-text-link', GROUNDS, TEXT],
    ['--bq-control-error', GROUNDS, TEXT],
    // A warning in words, e.g. "not reachable" in the device row.
    ['--bq-warn', GROUNDS, TEXT],
    ['--ion-tab-bar-color', ['--ion-tab-bar-background'], TEXT],
    ['--ion-tab-bar-color-selected', ['--ion-tab-bar-background'], TEXT],
    // A switch that is off: its edge, and its knob on its own ground.
    ['--bq-control-toggle-off-border', ['--bq-surface-card'], UI],
    ['--bq-control-handle', ['--bq-control-toggle-off'], UI],
    // The words of a segment; its chosen one stands out from the others.
    ['--bq-text-primary', ['--bq-segment-ground'], TEXT],
    ['--bq-selected-fill', ['--bq-segment-ground'], UI],
    ['--bq-toast-text', ['--bq-toast-surface'], TEXT],
    ['--bq-toast-accent', ['--bq-toast-surface'], UI],
    [
      '--bq-action-primary-contrast',
      [
        '--bq-action-primary',
        '--bq-action-primary-shade',
        '--bq-action-primary-tint',
      ],
      TEXT,
    ],
    // Edges that carry a control's shape, and the focus ring.
    ['--bq-border-strong', GROUNDS, UI],
    ['--bq-border-field', GROUNDS, UI],
    ['--bq-control-border', GROUNDS, UI],
    ['--bq-control-track', GROUNDS, UI],
    ['--bq-focus-ring', GROUNDS, UI],
    // Ring and dot of what is chosen in a sheet of a brew.
    ['--bq-action-primary', ['--bq-surface-card'], UI],
    // A value that is only to read, and what is chosen.
    ['--bq-text-primary', ['--bq-surface-fill'], TEXT],
    ['--bq-text-secondary', ['--bq-surface-fill'], TEXT],
    ['--bq-text-placeholder', ['--bq-surface-fill'], TEXT],
    ['--bq-selected-text', ['--bq-selected-fill'], TEXT],
    // Signs, and what a bar holds against its track.
    ['--bq-brass', [...GROUNDS, '--bq-track'], UI],
    ['--bq-chart-bar', ['--bq-surface-card', '--bq-chart-track'], UI],
    ['--bq-bar-low', ['--bq-surface-card', '--bq-track'], UI],
    ['--bq-heart', ['--bq-surface-card'], UI],
    ['--bq-ice', ['--bq-surface-card'], TEXT],
    ['--bq-ice', ['--bq-track'], UI],
    ['--bq-tile-symbol', ['--bq-tile'], UI],
    // Around a drawing whose own outline is as light as the sand.
    ['--bq-tile-edge', ['--bq-tile'], 1.9],
  ];

  for (const mode of MODES) {
    test(`${mode} mode`, () => {
      assert.deepEqual(
        tooFaint(PAIRS, (name) => token(mode, name)),
        [],
      );
    });
  }

  // Lines that only part or hold something are faint in colour; here they are
  // all there is instead of a shadow or a tone.
  const LINES: Pair[] = [
    '--bq-border-subtle',
    '--bq-border-card',
    '--bq-card-edge',
    '--bq-list-card-edge',
    '--bq-card-line',
    '--bq-overlay-border',
    '--bq-rating-empty',
    '--bq-graph-pressure',
    '--bq-graph-flow',
    '--ion-border-color',
    '--ion-item-border-color',
    '--beanconqueror-icon-color-inactive',
  ].map((name) => [name, GROUNDS, UI]);

  for (const mode of BLACK_AND_WHITE) {
    test(`${mode}`, () => {
      assert.deepEqual(
        tooFaint([...inInk(PAIRS), ...LINES], (name) => token(mode, name)),
        [],
      );
    });
  }
});

describe('what lies on the dark head', () => {
  // Whatever a block takes as its ground.
  const GROUNDS = [
    '--bq-surface-page',
    '--bq-surface-card',
    '--bq-surface-fill',
    '--bq-surface-icon',
    '--ion-background-color',
    '--ion-toolbar-background',
    '--ion-item-background',
    '--ion-card-background',
    '--ion-color-light',
  ];
  const PAIRS: Pair[] = [
    ['--bq-text-primary', GROUNDS, TEXT],
    ['--bq-text-secondary', GROUNDS, TEXT],
    ['--bq-text-placeholder', GROUNDS, TEXT],
    ['--bq-text-accent', GROUNDS, TEXT],
    ['--bq-text-link', GROUNDS, TEXT],
    ['--bq-text-ok', GROUNDS, TEXT],
    ['--bq-warn', GROUNDS, TEXT],
    ['--bq-control-error', GROUNDS, TEXT],
    ['--ion-text-color', GROUNDS, TEXT],
    ['--ion-toolbar-color', GROUNDS, TEXT],
    ['--beanconqueror-icon-color', GROUNDS, UI],
    ['--bq-selected-text', ['--bq-selected-fill'], TEXT],
    ['--bq-border-strong', GROUNDS, UI],
    ['--bq-border-field', GROUNDS, UI],
    ['--bq-control-border', GROUNDS, UI],
    ['--bq-focus-ring', [...GROUNDS, '--bq-focus-ring-gap'], UI],
    ['--bq-brass', [...GROUNDS, '--bq-track'], UI],
    ['--bq-chart-bar', [...GROUNDS, '--bq-chart-track'], UI],
    ['--bq-bar-low', ['--bq-surface-card', '--bq-track'], UI],
    ['--bq-ice', [...GROUNDS, '--bq-track'], UI],
    ['--bq-heart', GROUNDS, UI],
    // What Ionic colours by itself: a link and the line of a field in use, a
    // field in error, a note.
    ['--ion-color-primary', GROUNDS, TEXT],
    ['--ion-color-primary-contrast', ['--ion-color-primary'], TEXT],
    ['--ion-color-danger', GROUNDS, TEXT],
    ['--ion-color-danger-contrast', ['--ion-color-danger'], TEXT],
    ['--ion-color-dark', GROUNDS, TEXT],
    ['--ion-text-color-step-400', GROUNDS, TEXT],
  ];

  for (const mode of MODES) {
    test(`can be read in ${mode} mode`, () => {
      assert.deepEqual(
        tooFaint(PAIRS, (name) => tokenOn(mode, HEAD[mode], name)),
        [],
      );
    });
  }

  for (const mode of BLACK_AND_WHITE) {
    test(`can be read in ${mode}`, () => {
      assert.deepEqual(
        tooFaint(inInk(PAIRS), (name) => tokenOn(mode, HEAD[mode], name)),
        [],
      );
    });
  }

  // What dark mode declares, worked out on the head, is right there in either
  // mode. A name that comes to something else has to be declared on it.
  test('keeps no colour of the page', () => {
    const ofThePage = [...DECLARED.dark]
      .filter(([name]) => !HEAD.light.has(name))
      .filter(([name, value]) =>
        MODES.some(
          (mode) => workedOut(mode, HEAD[mode], value) !== token(mode, name),
        ),
      )
      .map(([name]) => name);

    // The head itself, the sand behind a picture and the gap between two follow the mode
    // of the app; dialogs, sheets and short messages never lie on a head.
    assert.deepEqual(ofThePage.sort(), [
      '--bq-head',
      '--bq-head-fill',
      '--bq-overlay-border',
      '--bq-surface-overlay',
      '--bq-surface-sheet',
      '--bq-tile',
      '--bq-tile-gap',
      '--bq-toast-surface',
      '--bq-toast-text',
    ]);
  });
});

describe('black and white', () => {
  // All that a value may say in words. Any other word counts as a colour.
  const WORDS = [
    'black',
    'white',
    'transparent',
    'none',
    'in',
    'srgb',
    'solid',
    'dashed',
  ];

  /** Words in a value that are none of these; a font is named in words. */
  function strangeWords(name: string, value: string): string[] {
    if (name.includes('-font-family')) return [];
    const words = value
      .replace(/"[^"]*"|--[\w-]+|#[\da-f]+\b|env\([\w-]+|[\w-]+\(/gi, ' ')
      .match(/(?<![\w.-])[a-z][\w-]*/gi);
    return (words ?? []).filter((word) => !WORDS.includes(word.toLowerCase()));
  }

  /** The colours in a value, a list of channels for `rgba()` too. */
  function coloursIn(name: string, value: string): Rgba[] {
    if (name.endsWith('-rgb')) return [parse(`rgb(${value})`)];
    const colour =
      /#[\da-f]+\b|\b(?:rgba?|hsla?|hwb|(?:ok)?(?:lab|lch))\([^()]*\)/gi;
    return (value.match(colour) ?? []).map(parse);
  }

  /** The names whose value is neither black nor white nor a grey between. */
  function coloured(
    names: Iterable<string>,
    valueOf: (name: string) => string,
  ): string[] {
    return [...names]
      .filter((name) => !name.startsWith('--bq-palette-'))
      .filter(
        (name) =>
          strangeWords(name, valueOf(name)).length > 0 ||
          coloursIn(name, valueOf(name)).some(
            ([r, g, b]) => Math.max(r, g, b) - Math.min(r, g, b) > 0.01,
          ),
      );
  }

  for (const mode of BLACK_AND_WHITE) {
    test(`no token keeps a colour in ${mode}`, () => {
      for (const own of [new Map<string, string>(), HEAD[mode], PHOTOS[mode]]) {
        assert.deepEqual(
          coloured(new Set([...DECLARED[mode].keys(), ...own.keys()]), (name) =>
            tokenOn(mode, own, name),
          ),
          [],
        );
      }
    });

    test(`the head is the page again in ${mode}`, () => {
      assert.deepEqual(
        [...DECLARED[mode].keys()]
          // The words of its bar have their own size.
          .filter((name) => !name.startsWith('--bq-type-'))
          .filter(
            (name) => tokenOn(mode, HEAD[mode], name) !== token(mode, name),
          ),
        [],
      );
    });

    test(`the screen for photos is the dark page in ${mode}`, () => {
      assert.deepEqual(
        [...DECLARED[mode].keys()].filter(
          (name) =>
            tokenOn(mode, PHOTOS[mode], name) !==
            token('dark black and white', name),
        ),
        [],
      );
    });

    test(`a number can be read on each grey of a roast in ${mode}`, () => {
      const roasts = [1, 2, 3, 4, 5].map((step) => `--bq-roast-${step}`);
      const light = (name: string, from: Mode = mode) =>
        luminance(parse(token(from, name)));

      assert.deepEqual(
        tooFaint(
          [
            ['--bq-on-roast-light', roasts.slice(0, 2), TEXT],
            ['--bq-on-roast-dark', roasts.slice(2), TEXT],
          ],
          (name) => token(mode, name),
        ),
        [],
      );
      roasts.forEach((name, i) => {
        // As light as the brown it stands for, and darker than the one before.
        assert.ok(Math.abs(light(name) - light(name, 'light')) < 0.01, name);
        assert.ok(i === 0 || light(name) < light(roasts[i - 1]), name);
      });
    });
  }

  // Ionic gives every dialog of dark mode on iOS greys of its own, on the dialog itself.
  test('no dialog keeps the greys of Ionic', () => {
    const palette = rulesOf(
      stylesheet('node_modules/@ionic/angular/css/palettes/dark.class.css'),
    );
    const onElements = palette.flatMap(({ selectors, declarations }) =>
      selectors
        .filter((selector) => selector.includes(' '))
        .flatMap((selector) => {
          const [root, element] = selector.split(' ');
          const own = declared([`:root${root}${ONLY_INK} ${element}`]);
          return declarations.map(([name]) => [selector, name, own.get(name)]);
        }),
    );

    const dialog = '.ion-palette-dark.ios ion-modal';
    assert.deepEqual(onElements, [
      [dialog, '--ion-background-color', '#000000'],
      [dialog, '--ion-toolbar-background', '#000000'],
      [dialog, '--ion-toolbar-border-color', '#ffffff'],
    ]);
  });

  test('the high contrast of the system wins wherever black and white chooses', () => {
    const forced = CSS.match(FORCED)?.[0] ?? '';
    const places = ['.bq-on-head', 'ion-modal.bq-always-dark'];

    assert.ok(forced.includes(':root:not('));
    for (const place of places) {
      assert.match(forced, new RegExp(`${place}\\)?:not\\(`), place);
    }
  });

  test('a colour that somebody adds is found, however it is written', () => {
    const added = new Map([
      ['--bq-added', '#c73545'],
      ['--bq-added-rgb', '199, 53, 69'],
      ['--bq-added-shadow', '0 1px 2px rgba(33, 25, 20, 0.08)'],
      ['--bq-added-mix', 'color-mix(in srgb, #ead9c4 60%, #ffffff)'],
      ['--bq-added-grey', 'rgba(20, 20, 20, 0.5)'],
      ['--bq-added-size', 'calc(1.25 * 1rem)'],
      ['--bq-added-name', 'brown'],
      ['--bq-added-name-shadow', '0 1px 2px brown'],
      ['--bq-added-gradient', 'linear-gradient(red, white)'],
      ['--bq-added-ink', '0 1px 2px black'],
    ]);

    assert.deepEqual(
      coloured(added.keys(), (name) => added.get(name) ?? ''),
      [
        '--bq-added',
        '--bq-added-rgb',
        '--bq-added-shadow',
        '--bq-added-mix',
        '--bq-added-name',
        '--bq-added-name-shadow',
        '--bq-added-gradient',
      ],
    );
  });

  // The palette keeps its colours, so what reads it would keep them too.
  test('nobody but the theme reads the palette', () => {
    const readers = (
      readdirSync(join(ROOT, 'src'), { recursive: true }) as string[]
    )
      .filter((path) => /\.(scss|ts|html)$/.test(path))
      .filter((path) => !path.startsWith('theme'))
      .filter((path) => read(join('src', path)).includes('--bq-palette-'));

    // The ground of the QR code is white in every mode, or it cannot be scanned.
    assert.deepEqual(readers, ['app/sanremo/sr-share-sheet.component.ts']);
  });
});

// The tile of a bean without a photo is as dark as its roast (app-thumb).
describe('the sign of a bean on the colour of its roast', () => {
  const ON_ROAST: Pair[] = [
    ['--bq-on-roast-light', ['--bq-roast-1', '--bq-roast-2'], UI],
    [
      '--bq-on-roast-dark',
      ['--bq-roast-3', '--bq-roast-4', '--bq-roast-5'],
      UI,
    ],
  ];

  for (const mode of MODES) {
    test(`is seen in ${mode} mode`, () => {
      assert.deepEqual(
        tooFaint(ON_ROAST, (name) => token(mode, name)),
        [],
      );
    });
  }
});

describe('a brew that goes on behind a sheet above its bar', () => {
  /** A colour as it is seen through the scrim. */
  function dimmed(mode: Mode, name: string): string {
    const [r, g, b] = parse(token(mode, '--bq-brew-scrim-color'));
    const scrim = Number(token(mode, '--bq-brew-scrim-opacity'));
    const channels = parse(token(mode, name))
      .slice(0, 3)
      .map((channel, i) => channel * (1 - scrim) + [r, g, b][i] * scrim);
    return `rgb(${channels.join(',')})`;
  }

  for (const mode of MODES) {
    test(`keeps its numbers readable in ${mode} mode`, () => {
      const pairs: Pair[] = [['--bq-head-text', ['--bq-head'], TEXT]];
      assert.deepEqual(
        tooFaint(pairs, (name) => dimmed(mode, name)),
        [],
      );
    });
  }
});

describe('the screen dark in both modes (photos)', () => {
  for (const mode of MODES) {
    test(`reads its red as text on its page in ${mode} mode`, () => {
      const values = PHOTOS[mode];
      const red = values.get('--ion-color-danger');
      const page = values.get('--bq-surface-page');
      assert.ok(red && page, 'the modal declares its red and its page');
      assert.ok(
        contrast(red, page) >= TEXT,
        `${red} on ${page}: ${contrast(red, page).toFixed(2)}`,
      );
    });
  }
});

/**
 * Where the design handoff (styles/design-tokens.css) and the earlier component
 * norm (bq.css) name a colour, and which --bq-* token carries it in the app.
 * A token keeps the source value or one with at least the same contrast
 * against the colour it is read on.
 */
const SOURCES: {
  token: string;
  source: string;
  light: string | null;
  dark: string | null;
  against: string;
}[] = [
  {
    token: '--bq-surface-page',
    source: 'handoff --app-surface-page, V2 --bq-page',
    light: '#ead9c4',
    dark: '#16110e',
    against: '--bq-text-primary',
  },
  {
    token: '--bq-surface-card',
    source: 'handoff --app-surface-card, V2 --bq-card',
    light: '#ffffff',
    dark: '#2a211a',
    against: '--bq-text-primary',
  },
  {
    token: '--bq-surface-mid',
    source: 'handoff --color-surface-mid, V2 --bq-fill (dark)',
    light: '#d4c4b0',
    dark: '#3a2f26',
    against: '--bq-text-primary',
  },
  {
    token: '--bq-text-primary',
    source: 'handoff --app-text-primary',
    light: '#211914',
    dark: '#ffffff',
    against: '--bq-surface-card',
  },
  {
    token: '--bq-text-secondary',
    source: 'handoff --app-text-secondary',
    light: '#4a382c',
    dark: '#e1d1bf',
    against: '--bq-surface-card',
  },
  {
    token: '--bq-text-placeholder',
    source: 'V2 --bq-muted',
    light: '#6a5849',
    dark: '#c2af9c',
    against: '--bq-surface-page',
  },
  {
    token: '--bq-text-link',
    source: 'handoff --app-text-link, V2 --bq-accent',
    light: '#9e2d45',
    dark: '#ff7a88',
    against: '--bq-surface-card',
  },
  {
    token: '--bq-action-primary',
    source: 'handoff --app-button-primary-bg, V2 --bq-cta',
    light: '#c73545',
    dark: '#c73545',
    against: '--bq-action-primary-contrast',
  },
  {
    token: '--bq-border-strong',
    source: 'handoff --color-border-on-dark, V2 --bq-control',
    light: '#8a7464',
    dark: '#8c7a6a',
    against: '--bq-surface-card',
  },
  {
    token: '--bq-control-track',
    source: 'handoff --global-color-timer-track-light (F10)',
    light: '#8a7464',
    dark: '#8a7464',
    against: '--bq-surface-card',
  },
  {
    token: '--bq-focus-ring',
    source: 'handoff --focus-ring-light/-dark',
    light: '#211914',
    dark: '#ffffff',
    against: '--bq-surface-page',
  },
  {
    token: '--bq-border-subtle',
    source: 'handoff --color-border-subtle, V2 --bq-line',
    light: 'rgba(33, 25, 20, 0.1)',
    dark: null,
    against: '--bq-surface-card',
  },
];

describe('the tokens keep the handoff and earlier component values or more contrast', () => {
  for (const mode of MODES) {
    test(`${mode} mode`, () => {
      const weaker: string[] = [];
      for (const source of SOURCES) {
        const value = source[mode];
        if (value === null) continue;
        const against = token(mode, source.against);
        const ours = contrast(token(mode, source.token), against);
        const theirs = contrast(value, against);
        if (ours < theirs - 0.005) {
          weaker.push(
            `${source.token} (${source.source}): ${ours.toFixed(2)} < ${theirs.toFixed(2)}`,
          );
        }
      }
      assert.deepEqual(weaker, []);
    });
  }
});

/** The colours of an Android resource file, by name, as lower-case hex. */
function androidColours(path: string): Record<string, string> {
  return Object.fromEntries(
    [
      ...read(path).matchAll(/<color name="(\w+)">(#[\da-f]{6})<\/color>/gi),
    ].map(([, name, value]) => [name, value.toLowerCase()]),
  );
}

describe('the bundled fonts', () => {
  const list = (ranges: string) => ranges.split(',').map((one) => one.trim());

  test('offer the characters their files were cut to', () => {
    const tool = read('tools/fonts/subset_fonts.py');
    const sets = new Map(
      [...tool.matchAll(/^(\w+_UNICODES) = (\([^)]*\)|'[^']*')/gm)].map(
        ([, name, text]) => [name, text.replace(/[^\w+,-]/g, '')],
      ),
    );
    const cut = [
      ...tool.matchAll(/'unicodes': (\w+),[^}]*'out': '([^']+)'/g),
    ].map(([, set, file]) => [file, list(sets.get(set) ?? '')]);
    const offered = [...CSS.matchAll(/@font-face \{([^}]*)\}/g)].map(
      ([, face]) => [
        face.match(/assets\/fonts\/([^'"]+)/)?.[1],
        list(face.match(/unicode-range: ([^;]+)/)?.[1] ?? ''),
      ],
    );

    assert.deepEqual(offered, cut);
  });

  test('keep the two files of the digits light', () => {
    const folder = 'src/assets/fonts/barlow-semi-condensed';
    const bytes = readdirSync(join(ROOT, folder))
      .filter((file) => file.endsWith('.woff2'))
      .map((file) => readFileSync(join(ROOT, folder, file)).length);

    assert.equal(bytes.length, 2);
    assert.ok(bytes[0] + bytes[1] < 30_000, `${bytes.join(' + ')} bytes`);
  });
});

describe('copies of the tokens outside CSS', () => {
  const light = (name: string) => hex(token('light', name));
  const dark = (name: string) => hex(token('dark', name));

  test('the Android widget', () => {
    assert.deepEqual(
      androidColours('android/app/src/main/res/values/bq_widget.xml'),
      {
        bq_widget_background: light('--bq-surface-page'),
        bq_widget_text: light('--bq-text-primary'),
        bq_widget_text_secondary: light('--bq-text-secondary'),
        bq_widget_action: light('--bq-action-primary'),
        bq_widget_on_action: light('--bq-action-primary-contrast'),
      },
    );
    assert.deepEqual(
      androidColours('android/app/src/main/res/values-night/bq_widget.xml'),
      {
        bq_widget_background: dark('--bq-surface-page'),
        bq_widget_text: dark('--bq-text-primary'),
        bq_widget_text_secondary: dark('--bq-text-secondary'),
      },
    );
  });

  test('the Android system bars and splash', () => {
    assert.deepEqual(
      androidColours('android/app/src/main/res/values/bq_system_bars.xml'),
      { bq_system_bar: light('--bq-system-bar-light') },
    );
    assert.deepEqual(
      androidColours(
        'android/app/src/main/res/values-night/bq_system_bars.xml',
      ),
      { bq_system_bar: light('--bq-system-bar-dark') },
    );
  });

  test('the system bar tokens are the page colour of each mode', () => {
    assert.equal(light('--bq-system-bar-light'), light('--bq-surface-page'));
    assert.equal(light('--bq-system-bar-dark'), dark('--bq-surface-page'));
  });

  test('the dark head is a plain hex colour, as the status bar takes it', () => {
    assert.match(light('--bq-head'), /^#[\da-f]{6}$/i);
    assert.match(dark('--bq-head'), /^#[\da-f]{6}$/i);
  });

  test('the iOS widget', () => {
    // Dark background, light background, then the action fill.
    const colours = [
      ...read('ios/App/BrewWidget/BrewWidget.swift').matchAll(
        /red: 0x([\da-f]{2}) \/ 255, green: 0x([\da-f]{2}) \/ 255, blue: 0x([\da-f]{2}) \/ 255/gi,
      ),
    ].map((match) => ('#' + match.slice(1, 4).join('')).toLowerCase());

    assert.deepEqual(colours, [
      dark('--bq-surface-page'),
      light('--bq-surface-page'),
      light('--bq-action-primary'),
    ]);
  });

  test('the theme-color tags of src/index.html', () => {
    const tags = [
      ...read('src/index.html').matchAll(
        /<meta name="theme-color" content="(#[\da-f]{6})" media="\(prefers-color-scheme: (\w+)\)">/gi,
      ),
    ].map(([, colour, scheme]) => [scheme, colour.toLowerCase()]);

    assert.deepEqual(tags, [
      // The status bar goes on from the dark head of every page.
      ['light', light('--bq-head')],
      ['dark', dark('--bq-head')],
    ]);
  });

  test('the page shown when the web view is too old', () => {
    const page = read('src/assets/webview-unsupported.html').toLowerCase();
    const backgrounds = [
      ...page.matchAll(/body\s*\{[^}]*background:\s*(#[\da-f]{6})/g),
    ].map(([, colour]) => colour);

    assert.deepEqual(backgrounds, [
      light('--bq-surface-page'),
      dark('--bq-surface-page'),
    ]);
  });
});
