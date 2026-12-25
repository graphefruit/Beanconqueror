import {
  BARISTA_SERIES,
  BREW_FORM,
  STORED_BREW,
  type BrewMode,
} from './brew-modes';

/** What only the old form needs of a brew session. The file goes with that form. */

const NEW_BREW: BrewMode = { ...BREW_FORM, stopWeight: 'heldAtStart' };
const EDITED_BREW: BrewMode = { ...STORED_BREW, stopWeight: 'heldAtStart' };

/**
 * That of the old form, which learns only from its inputs what page it serves. The weight at
 * which a shot ends is typed there while the coffee flows, so that of the start counts.
 */
export function modeOfFormerForm(page: {
  readonly barista: boolean;
  readonly edits: boolean;
}): BrewMode {
  if (page.barista) {
    return BARISTA_SERIES;
  }
  return page.edits ? EDITED_BREW : NEW_BREW;
}
