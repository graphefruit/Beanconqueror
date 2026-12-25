/**
 * The screens that a brew is entered or recorded in. Only this file says which ones they
 * are; each loads when it is opened.
 */
export const newBrewPage = () =>
  import('./brew-add/brew-add.component').then(
    ({ BrewAddComponent }) => BrewAddComponent,
  );

export const storedBrewPage = () =>
  import('./brew-edit/brew-edit.component').then(
    ({ BrewEditComponent }) => BrewEditComponent,
  );

export const baristaPage = () =>
  import('../baristamode/barista/barista.page').then(
    ({ BaristaPage }) => BaristaPage,
  );

/** What a stored brew asks looks like the sheets of its form. */
export const asksFlat: boolean = false;
