/**
 * The screens of a brew as they are built anew, under the names of brew-screens.ts. The
 * build "new-brew" puts this file in the place of that one, so an app holds either these
 * screens or those, and never both. It goes once they are the only ones.
 */
export const newBrewPage = () =>
  import('./brew-form/brew-new.page').then(({ BrewNewPage }) => BrewNewPage);

export const storedBrewPage = () =>
  import('./brew-form/brew-stored.page').then(
    ({ BrewStoredPage }) => BrewStoredPage,
  );

export const baristaPage = () =>
  import('../baristamode/barista-live/barista-live.page').then(
    ({ BaristaLivePage }) => BaristaLivePage,
  );

export const asksToKeep: boolean = true;

/** Its rows lead to what is missing. */
export const needsSetup: boolean = false;
