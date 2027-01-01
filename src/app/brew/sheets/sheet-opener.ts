import type { DraftField } from '../../../stores/brews/brew-draft';
import type { BrewSheet } from '../brew-form/told';

/** What somebody has tapped to open a sheet, and what it ends above. */
export interface SheetAsked {
  readonly field?: DraftField;
  /** Which of several beans, from 0 on. */
  readonly bean?: number;
  /** The bar of a brew that is under way, which stays in use; see openSheet(). */
  readonly above?: HTMLElement;
  /** Opens another one over it. */
  readonly leadTo: (sheet: BrewSheet) => void;
}

/**
 * Opens one sheet of the form of a brew and brings its answer into the brew. It runs in the
 * injection context of the form, so it takes what it needs with `inject()` before its first
 * `await`: the brew from BrewEntryState and what to do with it from BrewEntryEditor. The sheet
 * itself gets data and answers; it knows neither of them.
 *
 * It is done once the sheet has closed: the focus goes back to the key that was tapped then,
 * unless it gives `true`, as it has led it somewhere else.
 */
export type SheetOpener = (
  asked: SheetAsked,
) => Promise<boolean | void> | boolean | void;

/** The module of a sheet, loaded by its first tap. */
export interface SheetModule {
  readonly open: SheetOpener;
}
