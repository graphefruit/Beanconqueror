import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

/**
 * Rules read from the source, not from the running app: they hold for every
 * file and need no browser. Texts shown to users come from the translations,
 * and the app does not zoom.
 */

const ROOT = fileURLToPath(new URL('..', import.meta.url));

function read(path: string): string {
  return readFileSync(join(ROOT, path), 'utf8');
}

/** Source files of the app, as text, with their path below the project. */
function sources(extension: RegExp): { path: string; text: string }[] {
  const files: { path: string; text: string }[] = [];
  const walk = (directory: string) => {
    for (const name of readdirSync(directory)) {
      const path = join(directory, name);
      if (statSync(path).isDirectory()) {
        walk(path);
      } else if (extension.test(name) && !name.endsWith('.spec.ts')) {
        files.push({
          path: relative(ROOT, path),
          text: readFileSync(path, 'utf8'),
        });
      }
    }
  };
  walk(join(ROOT, 'src'));
  return files;
}

function flatten(value: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(value).flatMap(([key, entry]) =>
    typeof entry === 'object' && entry !== null
      ? flatten(entry as Record<string, unknown>, `${prefix}${key}.`)
      : [`${prefix}${key}`],
  );
}

const KEYS_OF = {
  en: new Set(flatten(JSON.parse(read('src/assets/i18n/en.json')))),
  de: new Set(flatten(JSON.parse(read('src/assets/i18n/de.json')))),
};

/** Comments hold code that does not run, e.g. switched-off device features. */
function withoutComments(source: string): string {
  return source
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

const KEY = /^[A-Z0-9_]+(\.[A-Z0-9_]+)*$/;

/** Calls that have their first argument shown or spoken, translated as a key. */
const MESSAGE_CALL =
  /\.(?:showInfoToast|showNoteToast|showErrorToast|showMessage|showMessageWithDetails|showUndoToast|showLoadingSpinner|setLoadingSpinnerMessage|setLoadingProgress|showLoadingCount|setLoadingCount|showLoadingMessage|showConfirm|notice)\(\s*(['`])([^'`]*)\1/g;

/** The start of every call that shows or speaks a message. */
const MESSAGE_CALL_START =
  /\.(?:showInfoToast|showNoteToast|showErrorToast|showMessage|showLoadingSpinner|setLoadingSpinnerMessage|setLoadingProgress|showLoadingCount|setLoadingCount|showLoadingMessage|showConfirm|notice)\(/g;

/** The index of the quote that ends the text starting at `start`. */
function endOfText(source: string, start: number): number {
  let i = start + 1;
  while (i < source.length && source[i] !== source[start]) {
    i += source[i] === '\\' ? 2 : 1;
  }
  return i;
}

/**
 * The code of the arguments of the call whose "(" ends at `start`: the
 * contents of quoted texts are left out, the expressions in templates kept.
 */
function argumentCode(source: string, start: number): string {
  let code = '';
  let depth = 1;
  for (let i = start; i < source.length && depth > 0; i++) {
    const char = source[i];
    if (char === "'" || char === '"' || char === '`') {
      const end = endOfText(source, i);
      for (const part of source.slice(i, end).matchAll(/\$\{([^}]*)\}/g)) {
        code += char === '`' ? ` ${part[1]} ` : '';
      }
      i = end;
    } else {
      depth += char === '(' ? 1 : char === ')' ? -1 : 0;
      code += char;
    }
  }
  return code;
}

/** Caught errors and what is made of them for a message. */
const TECHNICAL_ERROR =
  /JSON\.stringify\(|(?<![\w.])_?(?:e|ex|err|error|exception)\b/;

/** A method of the class that is given the error chooses a key from it. */
const KEY_FROM_ERROR = /this\.\w+\(\s*_?\w+\s*\)/g;

/** A key in quotes, or the start of a key put together at run time. */
const QUOTED_KEY =
  /(['"])([A-Z][A-Z0-9_]*(?:\.[A-Z0-9_]+)*\.?)\1|`([A-Z][A-Z0-9_.]*)\$\{/g;

/** A quoted value that is compared, not shown, e.g. `mode === 'P1' ? … : …`. */
const COMPARED = /(?:[=!]==?\s*$)|(?:^\s*[=!]==?)/;

/** The keys in `code`, as `[key, isPrefix]`; a prefix ends where a value is put in. */
function quotedKeys(code: string): [string, boolean][] {
  const keys: [string, boolean][] = [];
  for (const match of code.matchAll(QUOTED_KEY)) {
    const before = code.slice(Math.max(0, match.index - 4), match.index);
    const after = code.slice(match.index + match[0].length).slice(0, 4);
    if (COMPARED.test(before) || COMPARED.test(after)) {
      continue;
    }
    const key = match[2] ?? match[3];
    const prefix =
      match[3] !== undefined ||
      key.endsWith('_') ||
      key.endsWith('.') ||
      /^\s*\+/.test(after);
    keys.push([key, prefix]);
  }
  return keys;
}

/**
 * The code of the first argument of the call whose "(" ends at `start`,
 * texts included.
 */
function firstArgument(source: string, start: number): string {
  let depth = 1;
  let i = start;
  for (; i < source.length; i++) {
    const char = source[i];
    if (char === "'" || char === '"' || char === '`') {
      i = endOfText(source, i);
    } else if ('([{'.includes(char)) {
      depth++;
    } else if (')]}'.includes(char)) {
      depth--;
    }
    if (depth === 0 || (depth === 1 && char === ',')) {
      break;
    }
  }
  return source.slice(start, i);
}

/**
 * Template expressions that are translated: `{{ … | translate }}` and bound
 * attributes. Only the part before the last `| translate` holds keys; the
 * parameters of the pipe hold values.
 */
function translatedExpressions(code: string): string[] {
  const expressions: string[] = [];
  for (const match of code.matchAll(/\{\{([\s\S]*?)\}\}|=\s*"([^"]*)"/g)) {
    const expression = (match[1] ?? match[2]).replace(
      /\|\s*translate\s*:\s*\{(?:[^{}]|\{[^{}]*\})*\}/g,
      (parameters) => {
        // A parameter can be a key translated on its own.
        for (const inner of parameters.matchAll(
          /(['"])[^'"]*\1\s*\|\s*translate\b/g,
        )) {
          expressions.push(inner[0]);
        }
        return '| translate';
      },
    );
    const last = expression.search(
      /\|\s*translate\b(?![\s\S]*\|\s*translate\b)/,
    );
    if (last >= 0) {
      expressions.push(expression.slice(0, last));
    }
  }
  return expressions;
}

/** Properties of objects whose text value is a key that is translated later. */
const KEY_PROPERTY =
  /\b\w*(?:[kK]ey|[lL]abel|[tT]itle|[tT]ext|[mM]essage|[hH]int|[dD]escription|[hH]eading)\s*:\s*/g;

/** The plural forms of `src/stores/core/plural-key.ts`: e2e imports nothing from src. */
const PLURAL_FORMS = ['_ONE', '_TWO', '_FEW', '_MANY', '_OTHER'];

/**
 * Functions that append an ending to the key they are given, with the
 * endings: they choose the plural form at run time.
 */
const KEY_COMPOSERS: Readonly<Record<string, readonly string[]>> = {
  pluralKey: PLURAL_FORMS,
  countLine: PLURAL_FORMS.map((form) => `_COUNT${form}`),
  countKey: PLURAL_FORMS,
};

/**
 * The keys given to the `KEY_COMPOSERS`, with each of their endings, and the
 * code with those arguments blanked out: they are no keys of their own for
 * the calls around them.
 */
function composedKeys(source: string): {
  keys: [string, boolean][];
  code: string;
} {
  const keys: [string, boolean][] = [];
  let code = source;
  for (const [composer, endings] of Object.entries(KEY_COMPOSERS)) {
    for (const match of source.matchAll(new RegExp(`\\b${composer}\\(`, 'g'))) {
      const start = match.index + match[0].length;
      const argument = firstArgument(source, start);
      for (const [key, prefix] of quotedKeys(argument)) {
        // A prefix is completed by a value first, then by the ending.
        keys.push(
          ...(prefix
            ? [[key, true] as [string, boolean]]
            : endings.map((ending): [string, boolean] => [
                key + ending,
                false,
              ])),
        );
      }
      code =
        code.slice(0, start) +
        ' '.repeat(argument.length) +
        code.slice(start + argument.length);
    }
  }
  // The pipe of the same name: `'BEAN_AGE.DAYS' | pluralKey: days | translate`.
  code = code.replace(
    /(['"])([A-Z][A-Z0-9_.]*)\1(?=\s*\|\s*pluralKey\b)/g,
    (quoted: string, _quote: string, key: string) => {
      keys.push(
        ...PLURAL_FORMS.map((form): [string, boolean] => [key + form, false]),
      );
      return ' '.repeat(quoted.length);
    },
  );
  return { keys, code };
}

/**
 * The keys in translated template expressions, in the first argument of
 * `translate.instant`/`get`/`stream` and of the message calls, and as the
 * text value of key, label or title properties.
 */
function plainKeys(code: string): [string, boolean][] {
  const keys = translatedExpressions(code).flatMap(quotedKeys);
  for (const match of code.matchAll(
    /translate\.(?:instant|get|stream)\(|\.(?:showInfoToast|showNoteToast|showErrorToast|showMessage|showMessageWithDetails|showUndoToast|showLoadingSpinner|setLoadingSpinnerMessage|setLoadingProgress|showLoadingCount|setLoadingCount|showLoadingMessage|showConfirm|notice)\(/g,
  )) {
    keys.push(
      ...quotedKeys(firstArgument(code, match.index + match[0].length)),
    );
  }
  for (const match of code.matchAll(KEY_PROPERTY)) {
    // Single words such as a button's "X" are often plain text here.
    const value = code
      .slice(match.index + match[0].length)
      .match(/^(['"])[A-Z0-9]*[_.][A-Z0-9_.]*\1|^`[A-Z0-9_.]*\$\{/);
    keys.push(...quotedKeys(value?.[0] ?? ''));
  }
  return keys;
}

/**
 * Every key that can be found in the source without running it, as
 * `[key, isPrefix]`. Keys put together from a prefix and a value
 * (`'BEAN_MIX_' + …`) give their prefix.
 */
function keysUsed(source: string): [string, boolean][] {
  const { keys, code } = composedKeys(source);
  return [...keys, ...plainKeys(code)];
}

/** Every key up to each of its dots and underlines, with that sign and without. */
const STARTS_OF_KEYS = new Set(
  [...KEYS_OF.en].flatMap((key) =>
    [...key.matchAll(/[._]/g)].flatMap(({ index }) => [
      key.slice(0, index),
      key.slice(0, index + 1),
    ]),
  ),
);

/**
 * The texts that begin like a key and are none, nor the start of one. Nothing else finds a
 * key in a constant, in a table or in a call that only hands it on.
 */
function misspelledKeys(code: string): string[] {
  return quotedKeys(code)
    .map(([key]) => key)
    .filter(
      (key) =>
        STARTS_OF_KEYS.has(key.replace(/\..*/, '.')) &&
        !KEYS_OF.en.has(key) &&
        !STARTS_OF_KEYS.has(key),
    );
}

/** Groups the app reads as a whole at run time, not key by key. */
const READ_AS_GROUP = ['AI_IMPORT_PROMPT_EXAMPLES.', 'AI_IMPORT_LANG_DETECT.'];

/** A plural form, chosen at run time. */
const FORM_ENDING = /_(?:ONE|TWO|FEW|MANY|OTHER)$/;

/**
 * Whether `code` can show `key`: written out, without its form ending, or put
 * together at run time from a start (`'BEAN_MIX_' + …`, `` `CUPPING_${n}` ``)
 * or an end (`` `${label}_TOOLTIP` ``, `+ '.DISCONNECT_FAILED'`) found in it.
 * Lenient on purpose: a key this misses cannot be shown by any code.
 */
function keyShownBy(code: string): (key: string) => boolean {
  const starts = [
    ...code.matchAll(/(['"`])([A-Z][A-Z0-9_.]*)(?:\$\{|\1\s*\+)/g),
    ...code.matchAll(/(['"`])([A-Z][A-Z0-9_]*(?:\.[A-Z0-9_]+)*[._])\1/g),
  ].map((match) => match[2]);
  const ends = [...code.matchAll(/(?:\}|\+\s*['"])([._][A-Z][A-Z0-9_.]*)/g)]
    .map((match) => match[1])
    .filter((end) => !FORM_ENDING.test(end));
  return (key) => {
    const group = key.replace(FORM_ENDING, '').replace(/_COUNT$/, '');
    return (
      READ_AS_GROUP.some((start) => key.startsWith(start)) ||
      code.includes(key) ||
      code.includes(group) ||
      starts.some((start) => key.startsWith(start)) ||
      ends.some((end) => group.endsWith(end))
    );
  };
}

describe('texts in the source', () => {
  test('every key the app shows exists in English and German', () => {
    const missing: string[] = [];
    for (const { path, text: source } of sources(/\.(html|ts)$/)) {
      for (const [key, prefix] of keysUsed(withoutComments(source))) {
        for (const language of ['en', 'de'] as const) {
          const keys = KEYS_OF[language];
          // A prefix needs at least one key to complete it.
          const found = prefix
            ? [...keys].some((k) => k.startsWith(key) && k !== key)
            : keys.has(key);
          if (!found) {
            missing.push(`${path}: ${key}${prefix ? '…' : ''} (${language})`);
          }
        }
      }
    }
    assert.deepEqual([...new Set(missing)], []);
  });

  test('a text that begins like a key is one, or the start of one', () => {
    const misspelled = sources(/\.(html|ts)$/).flatMap(({ path, text }) =>
      misspelledKeys(withoutComments(text)).map((key) => `${path}: ${key}`),
    );
    assert.deepEqual([...new Set(misspelled)], []);
  });

  test('a misspelled key is found wherever it stands', () => {
    const misspelled = misspelledKeys(`
      const LOST = 'PREPARATION_DEVICE.CONNECTION_LOOST';
      const TOLD = { sent: "PREPARATION_DEVICE.SEND" };
      listener.shotStarted(shot, 'PREPARATION_DEVICE.STARTET');
      countKey('BEAN_AGE.DAYS', days); dayText(day, 'DD.MM.YYYY'); note('STOP');
    `);
    assert.deepEqual(misspelled, [
      'PREPARATION_DEVICE.CONNECTION_LOOST',
      'PREPARATION_DEVICE.SEND',
      'PREPARATION_DEVICE.STARTET',
    ]);
  });

  test('keys that a notice hands on are found too', () => {
    const keys = keysUsed("listener?.notice('A.LOST', 'toast');");
    assert.deepEqual(keys, [['A.LOST', false]]);
  });

  test('keys translated in the parameters of the pipe are found too', () => {
    const keys = keysUsed(
      `<div [attr.aria-label]="'A.OUTER' | translate: { graph: ('A.INNER' | translate) }"></div>`,
    ).map(([key]) => key);
    assert.deepEqual(keys.sort(), ['A.INNER', 'A.OUTER']);
  });

  test('keys given to pluralKey are found with each plural form', () => {
    const keys = keysUsed(
      `pluralKey('A.CALL', n, language); {{ 'A.PIPE' | pluralKey: n | translate: { count: n } }}`,
    ).map(([key]) => key);
    assert.deepEqual(
      keys.sort(),
      PLURAL_FORMS.flatMap((form) => [`A.CALL${form}`, `A.PIPE${form}`]).sort(),
    );
  });

  // Lokalise asks translators for every key, so a key nothing shows costs them work.
  test('every English key is shown by the source', () => {
    const shown = keyShownBy(
      sources(/\.(html|ts)$/)
        .map(({ text }) => withoutComments(text))
        .join('\n'),
    );
    assert.deepEqual(
      [...KEYS_OF.en].filter((key) => !shown(key)),
      [],
    );
  });

  test('a key put together at run time counts as shown', () => {
    const shown = keyShownBy(
      "pluralKey('A.COUNT', n); 'B_' + type; `C.${group}.TITLE`; `${label}_TIP`",
    );
    for (const key of ['A.COUNT_OTHER', 'B_V60', 'C.X.TITLE', 'D_TIP']) {
      assert.ok(shown(key), key);
    }
    assert.ok(!shown('E.UNUSED'));
  });

  // Lokalise starts from the English keys; German is kept by hand alongside.
  test('English and German have the same keys', () => {
    assert.deepEqual([...KEYS_OF.de].sort(), [...KEYS_OF.en].sort());
  });

  // JSON keeps only the last of two equal keys, so a copy hides which text is meant.
  test('no key stands twice in the same group of English or German', () => {
    const twice: string[] = [];
    for (const language of ['en', 'de']) {
      // Whole strings are read first, so braces inside a text are no group.
      const tokens = /"((?:[^"\\]|\\.)*)"(\s*:)?|[{}]/g;
      const groups: Set<string>[] = [];
      for (const [token, name, colon] of read(
        `src/assets/i18n/${language}.json`,
      ).matchAll(tokens)) {
        if (token === '{') {
          groups.push(new Set());
        } else if (token === '}') {
          groups.pop();
        } else if (colon && groups.at(-1)?.has(name)) {
          twice.push(`${language}: ${name}`);
        } else if (colon) {
          groups.at(-1)?.add(name);
        }
      }
    }
    assert.deepEqual(twice, []);
  });

  // Lokalise shows each form as a key of its own; a language fills the forms it needs.
  test('plural groups are complete in English and German', () => {
    const incomplete: string[] = [];
    for (const key of KEYS_OF.en) {
      if (!key.endsWith('_OTHER')) {
        continue;
      }
      const group = key.slice(0, -'_OTHER'.length);
      for (const language of ['en', 'de'] as const) {
        for (const form of PLURAL_FORMS) {
          if (!KEYS_OF[language].has(group + form)) {
            incomplete.push(`${group}${form} (${language})`);
          }
        }
      }
    }
    assert.deepEqual(incomplete, []);
  });

  test('a plural form is chosen by pluralKey, not by hand', () => {
    const byHand: string[] = [];
    for (const { path, text } of sources(/\.(html|ts)$/)) {
      const source = withoutComments(text);
      for (const match of source.matchAll(/===\s*1\s*\?\s*['"`][A-Z]/g)) {
        byHand.push(`${path}: ${source.slice(match.index, match.index + 30)}`);
      }
      for (const [key] of plainKeys(composedKeys(source).code)) {
        const group = key.replace(/_(?:ONE|TWO|FEW|MANY|OTHER)$|_$/, '');
        if (group !== key && KEYS_OF.en.has(`${group}_OTHER`)) {
          byHand.push(`${path}: ${key}`);
        }
      }
    }
    assert.deepEqual([...new Set(byHand)], []);
  });

  test('messages for users are keys, not fixed English text', () => {
    const fixed: string[] = [];
    for (const { path, text: source } of sources(/\.ts$/)) {
      for (const match of withoutComments(source).matchAll(MESSAGE_CALL)) {
        // A template with placeholders is put together from translations.
        if (!KEY.test(match[2]) && !match[2].includes('${')) {
          fixed.push(`${path}: ${match[2]}`);
        }
      }
    }
    assert.deepEqual(fixed, []);
  });

  // A message that names the cause, e.g. of a failed backup import, shows
  // it apart under "Technical details:" (UIAlert.showMessageWithDetails),
  // which these calls are not.
  test('messages for users leave the technical cause of an error to the log', () => {
    const technical: string[] = [];
    for (const { path, text: source } of sources(/\.ts$/)) {
      const code = withoutComments(source);
      for (const match of code.matchAll(MESSAGE_CALL_START)) {
        const start = match.index + match[0].length;
        const args = argumentCode(code, start);
        if (TECHNICAL_ERROR.test(args.replace(KEY_FROM_ERROR, ''))) {
          technical.push(`${path}: ${args.replace(/\s+/g, ' ').trim()}`);
        }
      }
    }
    assert.deepEqual(technical, []);
  });

  test('choices in a dialog name their buttons in the app language', () => {
    const untranslated: string[] = [];
    for (const { path, text: source } of sources(/\.html$/)) {
      for (const match of withoutComments(source).matchAll(
        /<ion-select(?=[\s>])[^>]*>/g,
      )) {
        const tag = match[0];
        // Popovers, sheets and the app's own overlays have no such buttons.
        const otherInterface =
          /interface\s*=\s*["'](?:popover|action-sheet|modal)/.test(tag) ||
          /-overlay\b|\bappEntityPicker=/.test(tag);
        if (
          !otherInterface &&
          !(tag.includes('cancelText') && tag.includes('okText'))
        ) {
          untranslated.push(`${path}: ${tag.slice(0, 80)}`);
        }
      }
    }
    assert.deepEqual(untranslated, []);
  });
});

describe('the icons of the app', () => {
  const FOLDER = 'src/assets/custom-ion-icons';
  const files = readdirSync(join(ROOT, FOLDER)).filter((file) =>
    file.endsWith('.svg'),
  );
  const registered = [
    ...read('src/generated/icon-registry.ts').matchAll(
      /name: '([^']+)',\s*path: '([^']+)'/g,
    ),
  ].map(([, name, path]) => ({ name, path }));

  // An icon that lies in the folder alone, or is listed alone, is an empty
  // place on a screen and no error anywhere.
  test('are registered as they lie in the folder', () => {
    assert.deepEqual(
      registered,
      [...files]
        .sort((a, b) => a.localeCompare(b))
        .map((path) => ({ name: path.replace(/\.svg$/, ''), path })),
    );
  });

  test('are there under each name the code asks for', () => {
    const missing = sources(/\.(html|ts)$/).flatMap(({ path, text }) =>
      [
        ...withoutComments(text).matchAll(
          /['"`](beanconqueror-[a-z\d-]*)(\$\{)?/g,
        ),
      ]
        // The start of a name that is put together needs one that begins so.
        .filter(([, name, start]) =>
          registered.every((icon) =>
            start ? !icon.name.startsWith(name) : icon.name !== name,
          ),
        )
        .map(([, name]) => `${path}: ${name}`),
    );
    // The year in review has never shown the logo it asks for.
    assert.deepEqual(missing, [
      'src/app/unwrapped/unwrapped-modal.component.html: beanconqueror-logo',
    ]);
  });

  // They stand beside Ionicons, which are drawn the same way.
  test('from Nodo are outlines in the colour of their place', () => {
    const nodo = files.filter((file) => file.includes('-nodo-'));
    assert.notEqual(nodo.length, 0);
    for (const file of nodo) {
      const svg = read(`${FOLDER}/${file}`);
      const [root] = svg.match(/^<svg [^>]*>/) ?? [''];
      for (const attribute of [
        'viewBox="0 0 24 24"',
        'fill="none"',
        'stroke="currentColor"',
        'stroke-width="1.5"',
      ]) {
        assert.ok(root.includes(attribute), `${file}: ${attribute}`);
      }
      assert.doesNotMatch(svg, /#[\da-f]{3}|\bid=|xlink|<script|<style/i, file);
    }
  });
});

/** The attributes of each `<meta name="…">` tag of src/index.html. */
function metaTags(name: string): Record<string, string>[] {
  const tags = read('src/index.html').match(/<meta\b[^>]*>/g) ?? [];
  return tags
    .map((tag) =>
      Object.fromEntries(
        [...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, key, value]) => [
          key,
          value,
        ]),
      ),
    )
    .filter((attributes) => attributes['name'] === name);
}

describe('src/index.html', () => {
  test('the viewport blocks zooming the app', () => {
    const [viewport] = metaTags('viewport');
    const settings = Object.fromEntries(
      (viewport?.['content'] ?? '')
        .split(',')
        .map((part) =>
          part.split('=').map((value) => value.trim().toLowerCase()),
        ),
    );

    assert.equal(settings['user-scalable'], 'no');
    // A capped scale also stops iOS from zooming into a focused field.
    assert.equal(Number(settings['maximum-scale']), 1);
  });
});

describe('sheets', () => {
  /** The components with the head of a sheet, class and template together. */
  const sheets = () =>
    sources(/\.component\.ts$/)
      .map(({ path, text }) => {
        const template = join(ROOT, path.replace(/\.ts$/, '.html'));
        return {
          path,
          text: existsSync(template)
            ? text + readFileSync(template, 'utf8')
            : text,
        };
      })
      .filter(({ text }) => /<app-sheet-head\b/.test(text));

  test('content that scrolls begins with the line below the head', () => {
    const without = sheets()
      .filter(({ text }) => /<ion-content\b/.test(text))
      .filter(({ text }) => !/<app-sheet-edge\b/.test(text))
      .map(({ path }) => path);
    assert.deepEqual(without, []);
  });

  test('the main key has the look of the pages, which hangs on their class', () => {
    const without = sheets()
      .filter(({ text }) => /\bbq-primary\b/.test(text))
      .filter(({ text }) => !/class: 'bq-page[' ]/.test(text))
      .map(({ path }) => path);
    assert.deepEqual(without, []);
  });
});

// The key in the head is held while a save runs; its unit test shows how.
test('Save of the bean page ignores a second tap', () => {
  const save = read('src/app/beans/bean-form/bean-form.component.html').match(
    /<app-head-save\b[^>]*>/,
  )?.[0];

  assert.match(save ?? '', /\[busy\]="busy\(\)"/);
});

// The start sequence needs a device: the messages of the data updates appear
// on Android and iOS only.
test('the start sets the app language before the data updates', () => {
  const start = withoutComments(read('src/app/app.component.ts'));
  const language = start.indexOf(
    'await this.startLanguage.useDeviceLanguage();',
  );
  const updates = start.indexOf('await this.__checkUpdate();');

  assert.ok(language >= 0 && updates >= 0);
  assert.ok(language < updates);

  // The wrapper only falls back to English; it still waits for the language.
  const service = withoutComments(
    read('src/services/i18n/start-language.service.ts'),
  );
  const wrapper = service.slice(
    service.indexOf('public async useDeviceLanguage('),
    service.indexOf('private async setDeviceLanguage('),
  );
  assert.match(wrapper, /try\s*\{\s*await this\.setDeviceLanguage\(\);/);
});

// Older Android ignores unknown path attributes, so a link would silently not
// open the app there; lint does not flag them (minSdk 26).
test('the Android manifest uses no path attributes that need API 31', () => {
  const manifest = read('android/app/src/main/AndroidManifest.xml');

  assert.doesNotMatch(manifest, /android:path(Suffix|AdvancedPattern)=/);
});
