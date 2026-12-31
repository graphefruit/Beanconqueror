import { reflectComponentType } from '@angular/core';

import { newBrewPage, storedBrewPage } from '../../app/brew/brew-screens';
import { BrewForm } from '../brew-screen-drivers';

/** Set by the configuration "new-brew" of the unit tests, in angular.json. */
declare const NEW_BREW: true | undefined;

describe('The drivers of the brew screens', () => {
  it('work the pages that the app opens', async () => {
    expect(BrewForm.ofNew).toBe(await newBrewPage());
    expect(BrewForm.ofStored).toBe(await storedBrewPage());
  });

  // Else a spec could hold of the form of today and count for the new one.
  it('are those of the new form in the run for it, and in no other', () => {
    expect(reflectComponentType(BrewForm.ofNew).selector).toBe(
      typeof NEW_BREW === 'undefined' ? 'brew-add' : 'app-brew-new',
    );
  });
});
