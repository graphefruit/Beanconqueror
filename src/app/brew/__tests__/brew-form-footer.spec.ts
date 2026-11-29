import { signal } from '@angular/core';

import { BrewAddComponent } from '../brew-add/brew-add.component';
import { BrewEditComponent } from '../brew-edit/brew-edit.component';

describe('brew form footer', () => {
  for (const [name, type] of [
    ['adding', BrewAddComponent],
    ['editing', BrewEditComponent],
  ] as const) {
    it(`goes while the keyboard is shown when ${name} a brew`, () => {
      const form: BrewAddComponent | BrewEditComponent = Object.assign(
        Object.create(type.prototype),
        { showFooter: signal(true) },
      );

      form.hideFooter();
      expect(form.showFooter()).toBeFalse();

      form.showFooterAgain();
      expect(form.showFooter()).toBeTrue();
    });
  }
});
