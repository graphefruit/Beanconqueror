import { ICupping } from '../../interfaces/cupping/iCupping';
import { IFlavor } from '../../interfaces/flavor/iFlavor';

/** Rules about the cupping of a brew or a bean, as pure functions of its data. */

export type CuppingValue = Exclude<keyof ICupping, 'notes'>;

/**
 * The cupping values in the order of the dialog. The radar chart shows the
 * first ten; the cupper's correction only counts towards the score.
 */
export const CUPPING_VALUES: readonly CuppingValue[] = [
  'dry_fragrance',
  'wet_aroma',
  'brightness',
  'flavor',
  'body',
  'finish',
  'sweetness',
  'clean_cup',
  'complexity',
  'uniformity',
  'cuppers_correction',
];

/** A cupping where every value is set, also when stored data lacks some. */
export function completeCupping(
  cupping: Partial<ICupping> | undefined,
): ICupping {
  const complete = { ...cupping, notes: cupping?.notes ?? '' } as ICupping;
  for (const value of CUPPING_VALUES) {
    complete[value] = cupping?.[value] ?? 0;
  }
  return complete;
}

/** The sum of all eleven values, to two decimals; 0 when one is no number. */
export function cuppingScore(cupping: Readonly<ICupping>): number {
  let score = 0;
  for (const value of CUPPING_VALUES) {
    score += cupping[value];
  }
  return isNaN(score) ? 0 : +score.toFixed(2);
}

/** The ten values the radar chart shows, in the order of its axes. */
export function cuppingChartValues(cupping: Readonly<ICupping>): number[] {
  return CUPPING_VALUES.filter((value) => value !== 'cuppers_correction').map(
    (value) => cupping[value],
  );
}

/** An aroma of the aroma wheel (`src/data/cupping-flavors`). */
export interface FlavorEntry {
  readonly value: number;
  /** Translation key. */
  readonly label: string;
  readonly color: string;
  /** Text colour; without it the label keeps the default colour. */
  readonly text?: string;
  readonly children?: readonly FlavorEntry[];
}

/** An aroma as the picker shows it. */
export interface ShownFlavor extends FlavorEntry {
  readonly translatedLabel: string;
  readonly display: boolean;
  readonly children: readonly ShownFlavor[];
}

/** The aroma wheel with its labels translated, every aroma shown. */
export function translatedFlavors(
  entries: readonly FlavorEntry[],
  translate: (key: string) => string,
): ShownFlavor[] {
  return entries.map((entry) => ({
    ...entry,
    translatedLabel: translate(entry.label),
    display: true,
    children: translatedFlavors(entry.children ?? [], translate),
  }));
}

/**
 * The aromas found by a search: an aroma shows when its label contains the
 * text (ignoring case) or when one of its sub-aromas shows. Without text all
 * aromas show.
 */
export function searchedFlavors(
  flavors: readonly ShownFlavor[],
  search: string,
): readonly ShownFlavor[] {
  const text = search.trim().toLowerCase();
  if (text === '') {
    return flavors;
  }
  const searched = (flavor: ShownFlavor): ShownFlavor => {
    const children = flavor.children.map(searched);
    return {
      ...flavor,
      children,
      display:
        children.some((child) => child.display) ||
        flavor.translatedLabel.toLowerCase().includes(text),
    };
  };
  return flavors.map(searched);
}

/**
 * The aromas the picker hands back: the ticked aromas of the wheel, the own
 * aromas and the own aroma still typed in the field.
 */
export function pickedFlavors(
  selected: Readonly<IFlavor['predefined_flavors']>,
  custom: readonly string[],
  typed: string,
): IFlavor {
  const predefined: IFlavor['predefined_flavors'] = {};
  for (const [key, ticked] of Object.entries(selected)) {
    if (ticked !== false) {
      predefined[key] = ticked;
    }
  }
  return {
    predefined_flavors: predefined,
    custom_flavors: typed ? [...custom, typed] : [...custom],
  };
}
