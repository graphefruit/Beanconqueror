import { computed, inject, Pipe, PipeTransform, Signal } from '@angular/core';

import { Brew } from '../../classes/brew/brew';
import { BrewListRow } from '../../stores/brews/brew-list-rules';
import { BrewListStore } from '../../stores/brews/brew-list.store';
import { toLegacyBrew } from '../../stores/brews/brew-overview.store';
import { SettingsStore } from '../../stores/settings/settings.store';
import { VesselStore } from '../../stores/vessels/vessel.store';
import { WaterStore } from '../../stores/waters/water.store';

/**
 * Per row, so that a card scrolled away and back keeps its brew. Rows are
 * built anew after every change of the brews, so a brew changed in place
 * (a failed save, a repair of the stored entries) is never shown again.
 * A change of `shownWith` builds the brews again as well: the card reads
 * settings and names of other entries from the brew.
 */
const brews = new WeakMap<
  BrewListRow,
  { readonly shownWith: BrewCardsShownWith; readonly brew: Brew }
>();

/** What a card shows besides its stored brew; see `brewCardsShownWith`. */
export interface BrewCardsShownWith {
  readonly settings: unknown;
  readonly references: unknown;
  readonly waters: unknown;
  readonly vessels: unknown;
}

/**
 * Compared by its parts: views showing the same row (the brew page, the
 * brews of a bean) each have their own object and keep the brew of the row.
 */
function sameShownWith(a: BrewCardsShownWith, b: BrewCardsShownWith): boolean {
  return (
    a.settings === b.settings &&
    a.references === b.references &&
    a.waters === b.waters &&
    a.vessels === b.vessels
  );
}

/** The brew instance of a list row, built when the row is shown. */
@Pipe({ name: 'brewOfRow' })
export class BrewOfRowPipe implements PipeTransform {
  public transform(row: BrewListRow, shownWith: BrewCardsShownWith): Brew {
    const cached = brews.get(row);
    if (cached && sameShownWith(cached.shownWith, shownWith)) {
      return cached.brew;
    }
    const brew = toLegacyBrew(row.raw);
    brews.set(row, { shownWith, brew });
    return brew;
  }
}

/**
 * What a card shows besides its stored brew: the settings and the names of
 * beans, grinders, preparation methods, waters and vessels. Passed to the pipe as
 * `shownWith`, so that a change gives the cards shown new brews. Call it in
 * an injection context.
 */
export function brewCardsShownWith(): Signal<BrewCardsShownWith> {
  const settings = inject(SettingsStore).settings;
  const references = inject(BrewListStore).references;
  const waters = inject(WaterStore).entries;
  const vessels = inject(VesselStore).entries;
  return computed(() => ({
    settings: settings(),
    references: references(),
    waters: waters(),
    vessels: vessels(),
  }));
}
