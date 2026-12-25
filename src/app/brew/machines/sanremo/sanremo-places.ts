import { computed, inject, type Signal } from '@angular/core';

import type { ChoiceOption } from '../../../../components/ui/choice-sheet/choice-sheet.component';
import type { AppText } from '../../../../interfaces/i18n/appText';
import {
  sanremoPlaceGroups,
  type SanremoPlaceRow,
} from '../../../../stores/brews/sanremo-brew-rules';
import { SanremoLibraryStore } from '../../../../stores/sanremo/sanremo-library.store';
import { SanremoProfileStore } from '../../../../stores/sanremo/sanremo-profile.store';
import { machineSlots } from '../../../../stores/sanremo/slot-journal-rules';
import type { MachineChoice } from '../machine-face';

/** The places of YOUmod, by whether the machine brings a profile on them along. */
export type SanremoPlaces = ReturnType<typeof sanremoPlaceGroups>;

/**
 * What the app knows of each place: the profile that is there from the start, or the one that
 * the app has loaded. The machine itself tells neither.
 *
 * @param method the uuid of the method that has the machine
 */
export function sanremoPlaces(method: () => string): Signal<SanremoPlaces> {
  const library = inject(SanremoLibraryStore);
  const journal = inject(SanremoProfileStore);
  return computed(() =>
    sanremoPlaceGroups(
      library.builtinNames(),
      machineSlots(journal.slots(), method()),
    ),
  );
}

/** The place that is chosen, in its box. */
export interface PlaceView {
  /** "Place 12 · Gentle & Sweet", or the word that asks for one. */
  readonly shown: string;
  /** What the app knows of the profile there: "loaded from BeanConqueror". */
  readonly origin: string;
  readonly said: string;
}

export function placeView(
  slot: number | undefined,
  { own, builtin }: SanremoPlaces,
  t: AppText,
): PlaceView {
  const row = [...own, ...builtin].find(({ place }) => place === slot);
  if (!row) {
    const shown = t('SANREMO_BREW.PLACE_CHOOSE');
    return { shown, origin: t('SANREMO_BREW.PROGRAM_PLACE'), said: shown };
  }
  const number = t('SANREMO_BREW.PLACE', { place: slot });
  const name = row.name ?? t('SANREMO_BREW.PLACE_NAMELESS');
  const origin = t(row.detailKey);
  return {
    shown: `${number} · ${name}`,
    origin,
    said: [number, name, origin].join(', '),
  };
}

/** All of them to choose from, those first that hold what somebody has put there. */
export function placeChoice(
  slot: number | undefined,
  { own, builtin }: SanremoPlaces,
  t: AppText,
): MachineChoice<number> {
  const options = (
    rows: readonly SanremoPlaceRow[],
    head: string,
  ): readonly ChoiceOption<number>[] =>
    rows.map(({ place, name, detailKey }, at) => ({
      value: place,
      mark: String(place),
      label: name ?? t('SANREMO_BREW.PLACE', { place }),
      hint: t(detailKey),
      ...(at === 0 && { head: t(head) }),
    }));
  return {
    title: t('SANREMO_BREW.PLACE_TITLE'),
    intro: t('SANREMO_BREW.PLACE_INTRO'),
    options: [
      ...options(own, 'SANREMO_BREW.PLACE_GROUP_OWN'),
      ...options(builtin, 'SANREMO_BREW.PLACE_GROUP_BUILTIN'),
    ],
    value: slot,
  };
}
