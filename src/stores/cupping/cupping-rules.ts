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

/** The ten values of the net, without the cupper's correction. */
export type CuppingFeature = Exclude<CuppingValue, 'cuppers_correction'>;
export const CUPPING_FEATURES = CUPPING_VALUES.filter(
  (value): value is CuppingFeature => value !== 'cuppers_correction',
);
export const CUPPING_MAX = 10;
/** Highest score: ten features and the correction, each up to 10. */
export const CUPPING_MAX_SCORE = 110;
/** − and + move a value by half a point. */
export const CUPPING_STEP = 0.5;
/** Where − and + take a feature that is not set yet. */
export const CUPPING_START = 5;

/**
 * A cupping as the page edits it: a feature is a number from 0.5 to 10 or
 * not set (null); the correction is a number from 0 to 10.
 */
export type CuppingWork = Record<CuppingFeature, number | null> & {
  cuppers_correction: number;
  notes: string;
};

function storedValue(raw: unknown): number | null {
  const value =
    typeof raw === 'number'
      ? raw
      : typeof raw === 'string' && raw.trim() !== ''
        ? Number(raw.replace(',', '.'))
        : Number.NaN;
  return Number.isFinite(value) ? value : null;
}

function isFeature(key: CuppingValue): key is CuppingFeature {
  return key !== 'cuppers_correction';
}

/**
 * The stored cupping to edit. A stored 0 is what a new entry holds, so for a
 * feature it means "not set", as does a text; a value over 10 counts as 10.
 * Nothing is rounded.
 */
export function cuppingWork(
  cupping: Partial<ICupping> | undefined,
): CuppingWork {
  const work = {
    notes: typeof cupping?.notes === 'string' ? cupping.notes : '',
  } as CuppingWork;
  for (const key of CUPPING_VALUES) {
    const value = storedValue(cupping?.[key]);
    const shown =
      value !== null && value > 0 ? Math.min(value, CUPPING_MAX) : null;
    if (isFeature(key)) {
      work[key] = shown;
    } else {
      work[key] = shown ?? 0;
    }
  }
  return work;
}

/** How many of the ten features are set. */
export function cuppingSetCount(work: CuppingWork): number {
  return CUPPING_FEATURES.filter((key) => work[key] !== null).length;
}

/** Whether anything of the sheet is filled in: a feature or a correction. */
export function cuppingRated(work: CuppingWork): boolean {
  return cuppingSetCount(work) > 0 || work.cuppers_correction > 0;
}

/** The sum of the set features and the correction, to two decimals. */
export function cuppingWorkScore(work: CuppingWork): number {
  let score = 0;
  for (const key of CUPPING_VALUES) {
    score += work[key] ?? 0;
  }
  return +score.toFixed(2);
}

/**
 * The cupping to store: values the page did not touch keep what was stored,
 * also a text or a 0, so opening and saving changes nothing; a cleared
 * feature is stored as 0, as a new entry holds it.
 */
export function cuppingToSave(
  stored: Partial<ICupping> | undefined,
  work: CuppingWork,
  touched: ReadonlySet<CuppingValue>,
): ICupping {
  const saved = { notes: work.notes } as ICupping;
  for (const key of CUPPING_VALUES) {
    saved[key] =
      !touched.has(key) && stored?.[key] !== undefined
        ? stored[key]
        : (work[key] ?? 0);
  }
  return saved;
}

/** Whether two states of the page differ. */
export function cuppingChanged(a: CuppingWork, b: CuppingWork): boolean {
  return a.notes !== b.notes || CUPPING_VALUES.some((key) => a[key] !== b[key]);
}

/** The colour of every aroma of the wheel, by its stored key. */
export function flavorColors(
  entries: readonly FlavorEntry[],
  colors = new Map<string, string>(),
): Map<string, string> {
  for (const entry of entries) {
    colors.set(String(entry.value), entry.color);
    flavorColors(entry.children ?? [], colors);
  }
  return colors;
}

/** An aroma as a list shows it; one of the wheel with its colour. */
export interface FlavorItem {
  readonly key: string;
  readonly label: string;
  readonly color?: string;
}

/**
 * The aromas of a brew or bean: the ticked ones of the wheel in the order
 * they were ticked, then the own ones; empty own aromas are left out.
 */
export function flavorItems(
  flavor: Partial<IFlavor> | undefined,
  colors: ReadonlyMap<string, string>,
  translate: (key: string) => string,
): FlavorItem[] {
  const ticked = Object.entries(flavor?.predefined_flavors ?? {})
    .filter(([, on]) => on !== false)
    .map(([key]): FlavorItem => {
      const color = colors.get(key);
      const label = translate(`CUPPING_${key}`);
      return color
        ? { key: `p${key}`, label, color }
        : { key: `p${key}`, label };
    });
  const custom = Array.isArray(flavor?.custom_flavors)
    ? flavor.custom_flavors
        .map((text, index) => ({
          key: `c${index}`,
          label: String(text).trim(),
        }))
        .filter((item) => item.label !== '')
    : [];
  return [...ticked, ...custom];
}
