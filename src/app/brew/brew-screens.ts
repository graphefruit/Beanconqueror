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

/** Whether the question about an emptied bag ends in "Keep", and one message takes back all. */
export const asksToKeep: boolean = false;

/** Whether a form opens only once there is a bean, a method and a grinder to choose. */
export const needsSetup: boolean = true;
