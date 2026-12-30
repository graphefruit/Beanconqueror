import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { compile } from 'sass';

/**
 * The design tokens as the app gets them: src/theme/bq-tokens.scss compiled,
 * with the custom properties of each mode resolved. Contrast is measured on
 * these values, and the copies outside CSS (native resources, index.html) are
 * held to them.
 */

const ROOT = fileURLToPath(new URL('..', import.meta.url));

function read(path: string): string {
  return readFileSync(join(ROOT, path), 'utf8');
}

const CSS = compile(join(ROOT, 'src/theme/bq-tokens.scss')).css;

type Mode = 'light' | 'dark';
const MODES: readonly Mode[] = ['light', 'dark'];

// Ascending specificity: a later selector wins over an earlier one.
const SCOPES: Record<Mode, readonly string[]> = {
  light: [':root', ':root.md'],
  dark: [':root', ':root.md', ':root.ion-palette-dark.md'],
};

const RULES = [...CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(
  ([, selectors, body]) => ({
    selectors: selectors.split(',').map((selector) => selector.trim()),
    declarations: [...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(
      ([, name, value]) => [name, value.trim()] as const,
    ),
  }),
);

function declared(mode: Mode): Map<string, string> {
  const values = new Map<string, string>();
  for (const scope of SCOPES[mode]) {
    for (const rule of RULES.filter((r) => r.selectors.includes(scope))) {
      for (const [name, value] of rule.declarations) values.set(name, value);
    }
  }
  return values;
}

const DECLARED: Record<Mode, Map<string, string>> = {
  light: declared('light'),
  dark: declared('dark'),
};

function token(mode: Mode, name: string): string {
  const value = DECLARED[mode].get(name);
  assert.ok(value, `${name} is not declared in ${mode} mode`);
  return value.replace(/var\((--[\w-]+)\)/g, (_, inner: string) =>
    token(mode, inner),
  );
}

type Rgba = [number, number, number, number];

function parse(colour: string): Rgba {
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

describe('contrast of the token pairs (WCAG AA)', () => {
  const GROUNDS = ['--bq-surface-page', '--bq-surface-card'];
  // [foreground, backgrounds, minimum]
  const PAIRS: [string, string[], number][] = [
    ['--bq-text-primary', GROUNDS, TEXT],
    // Quiet text: secondary lines, captions, placeholders.
    ['--bq-text-secondary', GROUNDS, TEXT],
    ['--bq-text-placeholder', GROUNDS, TEXT],
    ['--bq-text-accent', GROUNDS, TEXT],
    ['--bq-text-link', GROUNDS, TEXT],
    ['--bq-control-error', GROUNDS, TEXT],
    // A warning in words, e.g. "not reachable" in the device row.
    ['--bq-warn', GROUNDS, TEXT],
    // The tab bar is drawn in the card colour.
    ['--bq-nav-inactive', ['--bq-surface-card'], TEXT],
    // Segment labels, and the accent outline of the chosen one.
    ['--bq-text-secondary', ['--bq-segment-track'], TEXT],
    ['--bq-text-accent', ['--bq-segment-selected'], TEXT],
    ['--bq-text-accent', ['--bq-segment-track'], UI],
    ['--bq-toast-text', ['--bq-toast-surface'], TEXT],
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
    ['--bq-control-border', GROUNDS, UI],
    ['--bq-control-track', GROUNDS, UI],
    ['--bq-focus-ring', GROUNDS, UI],
  ];

  for (const mode of MODES) {
    test(`${mode} mode`, () => {
      const failing: string[] = [];
      for (const [foreground, grounds, minimum] of PAIRS) {
        for (const ground of grounds) {
          const ratio = contrast(token(mode, foreground), token(mode, ground));
          if (ratio < minimum) {
            failing.push(`${foreground} on ${ground}: ${ratio.toFixed(2)}`);
          }
        }
      }
      assert.deepEqual(failing, []);
    });
  }
});

describe('the screen dark in both modes (photos)', () => {
  // In either mode of the app the modal declares its own values last.
  const SCOPES_BY_MODE: Record<Mode, readonly string[]> = {
    light: [...SCOPES.light, 'ion-modal.bq-always-dark'],
    dark: [...SCOPES.dark, 'ion-modal.bq-always-dark'],
  };

  for (const mode of MODES) {
    test(`reads its red as text on its page in ${mode} mode`, () => {
      const values = new Map<string, string>();
      for (const scope of SCOPES_BY_MODE[mode]) {
        for (const rule of RULES.filter((r) => r.selectors.includes(scope))) {
          for (const [name, value] of rule.declarations) {
            values.set(name, value);
          }
        }
      }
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
    token: '--bq-nav-inactive',
    source: 'handoff --app-nav-inactive',
    light: '#75604f',
    dark: '#c4b5a6',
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
    token: '--bq-action-secondary',
    source: 'handoff --app-button-secondary-bg',
    light: '#825634',
    dark: '#925c38',
    against: '--bq-palette-white',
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
      ['light', light('--bq-system-bar-light')],
      ['dark', light('--bq-system-bar-dark')],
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
