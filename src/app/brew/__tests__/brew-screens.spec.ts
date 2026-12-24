import { reflectComponentType, Type } from '@angular/core';

import { baristaPage, newBrewPage, storedBrewPage } from '../brew-screens';

/** What the app can hand to a page as it opens it. */
function inputsOf(page: Type<unknown>): string[] {
  return reflectComponentType(page).inputs.map(
    ({ templateName }) => templateName,
  );
}

describe('The screens of a brew', () => {
  it('are opened, found and closed by these ids', async () => {
    expect((await newBrewPage()).COMPONENT_ID).toBe('brew-add');
    expect((await storedBrewPage()).COMPONENT_ID).toBe('brew-edit');
  });

  it('take what each way to a brew brings along', async () => {
    expect(inputsOf(await newBrewPage())).toEqual(
      jasmine.arrayWithExactContents([
        'bean_preset',
        'brew_flow_preset',
        'brew_template',
        'loadSpecificLastPreparation',
      ]),
    );
    expect(inputsOf(await storedBrewPage())).toEqual(['brew']);
  });

  it('need nothing for the barista mode', async () => {
    expect(inputsOf(await baristaPage())).toEqual([]);
  });
});
