import { computed, Signal } from '@angular/core';

import { TranslateService } from '@ngx-translate/core';

import { appTextScale } from '../../classes/angular/text-scale';
import { windowSizes } from '../../classes/angular/window-size';
import { valuesAsList } from '../../components/ui/card-values/card-values-rules';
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

/** The score apart from the rest of its text ("of 110", the features set). */
function cuppingScoreFigure(
  cupping: Partial<ICupping> | undefined,
  translate: TranslateService,
  language: string,
): { readonly number: string; readonly unit: string } | undefined {
  const work = cuppingWork(cupping);
  if (!cuppingRated(work)) {
    return undefined;
  }
  const score = numberText(cuppingWorkScore(work), language, {
    min: 1,
    max: 1,
  });
  const count = cuppingSetCount(work);
  const text = translate.instant(
    count < 10 ? 'CUPPING.SCORE_PART' : 'CUPPING.SCORE_SHOWN',
    { score, count },
  ) as string;
  return { number: score, unit: text.replace(score, '').trim() };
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
  const figure = cuppingScoreFigure(cupping, translate, language);
  return figure && `${figure.number} ${figure.unit}`;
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

/** The aromas of one main group of the wheel, or the own ones. */
export interface FlavorGroup {
  readonly key: string;
  readonly title: string;
  readonly items: FlavorItem[];
}

/** The main group of every aroma of the wheel, by its stored key. */
const MAIN_GROUP = new Map<string, FlavorEntry>();
for (const main of FLAVOR_WHEEL) {
  const mark = (entry: FlavorEntry): void => {
    MAIN_GROUP.set(String(entry.value), main);
    entry.children?.forEach(mark);
  };
  mark(main);
}

/**
 * The aromas by the main groups of the wheel, in its order, the own ones
 * last; a ticked main group itself reads "Fruit (general)".
 */
export function groupedFlavors(
  flavor: StoredFlavor | undefined,
  translate: TranslateService,
): FlavorGroup[] {
  const groups = new Map<string, FlavorGroup>();
  for (const main of FLAVOR_WHEEL) {
    groups.set(String(main.value), {
      key: String(main.value),
      title: translate.instant(main.label) as string,
      items: [],
    });
  }
  const own: FlavorGroup = {
    key: 'own',
    title: translate.instant('CUSTOM_FLAVORS_AROMAS') as string,
    items: [],
  };
  for (const item of shownFlavors(flavor, translate)) {
    const main = item.key.startsWith('p')
      ? MAIN_GROUP.get(item.key.slice(1))
      : undefined;
    if (!main) {
      own.items.push(item);
    } else if (String(main.value) === item.key.slice(1)) {
      groups.get(String(main.value)).items.unshift({
        ...item,
        label: translate.instant('CUPPING.GENERAL', {
          name: item.label,
        }) as string,
      });
    } else {
      groups.get(String(main.value)).items.push(item);
    }
  }
  return [...groups.values(), own].filter((group) => group.items.length > 0);
}

/**
 * The cupping of a brew or bean as a value of its details: the score, or
 * "No features yet" when only aromas or a note are there, or "Cupping" for
 * none at all. It opens the cupping; its arrow stands at the end of the cell.
 */
export function cuppingCell(
  label: string,
  cupping: Partial<ICupping> | undefined,
  flavor: StoredFlavor | undefined,
  translate: TranslateService,
  language: string,
  info?: CardValue['info'],
): CardValue {
  const begun =
    shownFlavors(flavor, translate).length > 0 ||
    (typeof cupping?.notes === 'string' && cupping.notes.trim() !== '');
  const figure = cuppingScoreFigure(cupping, translate, language);
  const shown = figure
    ? `${figure.number} ${figure.unit}`
    : (translate.instant(
        begun ? 'CUPPING.NO_FEATURES_YET' : 'POPOVER_BREWS_OPTION_CUPPING',
      ) as string);
  return {
    key: 'cupping',
    label,
    shown,
    ...(figure ? { figure } : {}),
    link: true,
    edge: true,
    wide: true,
    ...(info ? { info } : {}),
  };
}

/**
 * Large text for the tasting page: from 200 %, and on a phone of 320 from
 * 130 %. Then the net is left out and the score's parts take a line each.
 */
export function cuppingBig(textScale: number, width: number): boolean {
  // 130 % measures a hair below 1.3 in layout units.
  return (
    valuesAsList(textScale) ||
    (width <= 320 && Math.round(textScale * 100) >= 130)
  );
}

/** `cuppingBig` for the text size and window now, following both. */
export function cuppingBigNow(): Signal<boolean> {
  const textScale = appTextScale();
  const windowSize = windowSizes();
  return computed(() => {
    windowSize();
    return cuppingBig(textScale(), window.innerWidth);
  });
}

/**
 * The text up to its last word, and that word: kept on one line with what
 * follows it (the (i)), so that never wraps alone.
 */
export function lastWordApart(text: string): [string, string] {
  const at = text.lastIndexOf(' ') + 1;
  return [text.slice(0, at), text.slice(at)];
}
