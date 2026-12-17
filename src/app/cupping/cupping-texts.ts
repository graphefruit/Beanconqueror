import { TranslateService } from '@ngx-translate/core';

import { CardValue } from '../../components/ui/card-values/card-values.component';
import WHEEL from '../../data/cupping-flavors/cupping-flavors.json';
import { ICupping } from '../../interfaces/cupping/iCupping';
import { numberText } from '../../stores/core/number-text';
import {
  cuppingRated,
  cuppingSetCount,
  cuppingWork,
  cuppingWorkScore,
  flavorColors,
  FlavorEntry,
  FlavorItem,
  flavorItems,
  StoredFlavor,
} from '../../stores/cupping/cupping-rules';

/** The aroma wheel, as stored with the app. */
export const FLAVOR_WHEEL: readonly FlavorEntry[] = WHEEL;
const WHEEL_COLORS = flavorColors(FLAVOR_WHEEL);

/** The aromas of a brew or bean in the app language, with their colours. */
export function shownFlavors(
  flavor: StoredFlavor | undefined,
  translate: TranslateService,
): FlavorItem[] {
  return flavorItems(
    flavor,
    WHEEL_COLORS,
    (key) => translate.instant(key) as string,
  );
}

/**
 * The score of a cupping as a detail shows it, "80,5 of 110", with the
 * features set while not all are ("· 3 of 10 features"); undefined when
 * nothing of the sheet is filled in.
 */
export function cuppingScoreText(
  cupping: Partial<ICupping> | undefined,
  translate: TranslateService,
  language: string,
): string | undefined {
  const work = cuppingWork(cupping);
  if (!cuppingRated(work)) {
    return undefined;
  }
  const score = numberText(cuppingWorkScore(work), language, {
    min: 1,
    max: 1,
  });
  const count = cuppingSetCount(work);
  return translate.instant(
    count < 10 ? 'CUPPING.SCORE_PART' : 'CUPPING.SCORE_SHOWN',
    { score, count },
  ) as string;
}

/** The aromas as a value of a detail or card, those of the wheel with their colour. */
export function flavorCells(
  key: string,
  label: string,
  flavor: StoredFlavor | undefined,
  translate: TranslateService,
): CardValue[] {
  const flavors = shownFlavors(flavor, translate);
  return flavors.length
    ? [
        {
          key,
          label,
          shown: flavors.map((each) => each.label).join(' · '),
          flavors,
          flavorsAll: true,
          wide: true,
        },
      ]
    : [];
}
