import { Pipe, PipeTransform } from '@angular/core';

import { Brew } from '../../classes/brew/brew';
import { BrewListRow } from '../../stores/brews/brew-list-rules';
import { toLegacyBrew } from '../../stores/brews/brew-overview.store';

/**
 * Per row, so that a card scrolled away and back keeps its brew. Rows are
 * built anew after every change of the brews, so a brew changed in place
 * (a failed save, a repair of the stored entries) is never shown again.
 * A change of `shownWith` builds the brews again as well: the card reads
 * settings and names of other entries from the brew.
 */
const brews = new WeakMap<
  BrewListRow,
  { readonly shownWith: unknown; readonly brew: Brew }
>();

/** The brew instance of a list row, built when the row is shown. */
@Pipe({ name: 'brewOfRow' })
export class BrewOfRowPipe implements PipeTransform {
  public transform(row: BrewListRow, shownWith: unknown): Brew {
    const cached = brews.get(row);
    if (cached?.shownWith === shownWith) {
      return cached.brew;
    }
    const brew = toLegacyBrew(row.raw);
    brews.set(row, { shownWith, brew });
    return brew;
  }
}
