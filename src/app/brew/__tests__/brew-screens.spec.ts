import { reflectComponentType, Type } from '@angular/core';

import * as today from '../brew-screens';
import * as anew from '../brew-screens.new';

/** What the app can hand to a page as it opens it. */
function inputsOf(page: Type<unknown>): string[] {
  return reflectComponentType(page).inputs.map(
    ({ templateName }) => templateName,
  );
}

it('What a brew asks looks like the sheets of the form that the app has', () => {
  expect([today.asksToKeep, anew.asksToKeep]).toEqual([false, true]);
  expect([today.needsSetup, anew.needsSetup]).toEqual([true, false]);
  expect(Object.keys(anew).sort()).toEqual(Object.keys(today).sort());
});

for (const [which, screens] of [
  ['of today', today],
  ['that are built anew', anew],
] as const) {
  describe(`The screens of a brew ${which}`, () => {
    it('are opened, found and closed by these ids', async () => {
      expect((await screens.newBrewPage()).COMPONENT_ID).toBe('brew-add');
      expect((await screens.storedBrewPage()).COMPONENT_ID).toBe('brew-edit');
    });

    it('take what each way to a brew brings along', async () => {
      expect(inputsOf(await screens.newBrewPage())).toEqual(
        jasmine.arrayWithExactContents([
          'bean_preset',
          'brew_flow_preset',
          'brew_template',
          'loadSpecificLastPreparation',
        ]),
      );
      expect(inputsOf(await screens.storedBrewPage())).toEqual(['brew']);
    });

    it('need nothing for the barista mode', async () => {
      expect(inputsOf(await screens.baristaPage())).toEqual([]);
    });
  });
}

it('No screen of a brew has the tag of the one it takes the place of', async () => {
  const tagsOf = async (screens: typeof today | typeof anew) => {
    const { newBrewPage, storedBrewPage, baristaPage } = screens;
    const pages: Type<unknown>[] = await Promise.all([
      newBrewPage(),
      storedBrewPage(),
      baristaPage(),
    ]);
    return pages.map((page) => reflectComponentType(page).selector);
  };
  const before = await tagsOf(today);

  for (const tag of await tagsOf(anew)) {
    expect(before).not.toContain(tag);
  }
});
