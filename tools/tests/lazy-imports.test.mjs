import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

/** App sources without their tests and what only tests use. */
function sourceFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return ['__tests__', 'test-utils'].includes(entry.name)
        ? []
        : sourceFiles(path);
    }
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts')
      ? [path]
      : [];
  });
}

/** Files with a value import or re-export of a module matching `specifier`. */
function staticImporters(files, specifier) {
  // `import type` leaves no code behind.
  const pattern = new RegExp(
    `^\\s*(?:import(?!\\s+type\\b)[^;]*?from\\s*|import\\s*|export[^;]*?from\\s*)['"]${specifier}['"]`,
    'm',
  );
  return files.filter((file) => pattern.test(readFileSync(file, 'utf8')));
}

const files = sourceFiles('src');

test('the app sources are found', () => {
  assert.ok(files.length > 100);
});

// On import the plugin watches every change of the page on Android, which costs a large share of
// the main thread while lists scroll. It may load only where the location is read.
test('the geolocation plugin loads only on demand', () => {
  assert.deepEqual(staticImporters(files, '@capacitor\\/geolocation'), []);
});

// A static import would put the library into the start bundle, compiled at every start, for the
// few who import or export.
test('zip.js loads only on demand', () => {
  assert.deepEqual(staticImporters(files, '@zip\\.js\\/zip\\.js'), []);
});

// The app loads Swiper beside the database at its start (AppComponent), so the start bundle is
// smaller; a static import would bring it back.
test('Swiper loads only on demand', () => {
  assert.deepEqual(staticImporters(files, 'swiper\\/element\\/bundle'), []);
});

// The brew form, edit and detail with their graphs are a fifth of the start bundle; they load when
// first opened, and the app loads the form after its first frame (UIBrewHelper.loadBrewForm). The
// page of the barista mode holds the form as well, and the start bundle names it (brew-screens.ts).
test('the brew form, edit, detail and the barista mode load only on demand', () => {
  const pages = [
    'brew-add/brew-add.component',
    'brew-edit/brew-edit.component',
    'brew-detail/brew-detail.component',
    'barista/barista.page',
    'brew-form/brew-new.page',
    'brew-form/brew-stored.page',
    'barista-live/barista-live.page',
  ];
  assert.deepEqual(
    staticImporters(files, `[^'"]*\\/(?:${pages.join('|')})`),
    [],
  );
});

const helpers = files.filter((file) =>
  file.startsWith(join('src', 'services')),
);

// Opened through the helpers from every tab; the pages that show the form beside their list are
// lazy routes of their own and may import it.
test('the helpers load the bean form and detail only on demand', () => {
  assert.deepEqual(
    staticImporters(
      helpers,
      '[^\'"]*\\/(?:bean-form\\/bean-form|beans-detail\\/beans-detail)\\.component',
    ),
    [],
  );
});

// EntityChooser loads the chooser of beans, grinders … by the tap on its field. Only the fields of
// the older brew form bring theirs along.
test('only the older brew form imports a chooser', () => {
  const choosers = [
    'bean-chooser',
    'bean-modal-select',
    'mill-modal-select',
    'preparation-modal-select',
    'preparation-tool-modal-select',
    'vessel-chooser',
    'water-modal-select',
  ];
  assert.deepEqual(
    staticImporters(files, `[^'"]*\\/(?:${choosers.join('|')})\\.component`),
    [
      join('src', 'app', 'vessel', 'vessel-field', 'vessel-field.component.ts'),
      ...['brew-bean-parts', 'brew-brewing'].map((part) =>
        join('src', 'components', 'brews', part, `${part}.component.ts`),
      ),
      join('src', 'directive', 'entity-picker.directive.ts'),
    ],
  );
});

// The list of all the fields of a brew belongs to its form. The quick repeat asks it as well, and
// the start bundle holds that.
test('the helpers load the fields of a brew only on demand', () => {
  assert.deepEqual(
    staticImporters(helpers, '[^\'"]*\\/brew-fields?(?:-rules)?'),
    [],
  );
});
