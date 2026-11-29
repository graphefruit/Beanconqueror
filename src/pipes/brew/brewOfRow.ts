import { Pipe, PipeTransform } from '@angular/core';

import { Brew } from '../../classes/brew/brew';
import { BrewListRow } from '../../stores/brews/brew-list-rules';
import { toLegacyBrew } from '../../stores/brews/brew-overview.store';

/**
 * Per stored entry, so that a card keeps its brew while the entry is
 * unchanged; a changed brew is a new entry.
 */
const brews = new WeakMap<object, Brew>();

/** The brew instance of a list row, built when the row is shown. */
@Pipe({ name: 'brewOfRow' })
export class BrewOfRowPipe implements PipeTransform {
  public transform(row: BrewListRow): Brew {
    let brew = brews.get(row.raw);
    if (!brew) {
      brew = toLegacyBrew(row.raw);
      brews.set(row.raw, brew);
    }
    return brew;
  }
}
