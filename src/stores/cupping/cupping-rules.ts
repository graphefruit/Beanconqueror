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

/** An aroma found by a search, with the groups above it ("Fruit › Citrus"). */
export interface FlavorHit {
  readonly flavor: ShownFlavor;
  readonly path: string;
}

function folded(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * The aromas of every level whose name holds the text, ignoring case and
 * accents, in the order of the wheel; none without text.
 */
export function flavorHits(
  flavors: readonly ShownFlavor[],
  search: string,
  above: readonly string[] = [],
): FlavorHit[] {
  const text = folded(search.trim());
  if (text === '') {
    return [];
  }
  return flavors.flatMap((flavor) => [
    ...(folded(flavor.translatedLabel).includes(text)
      ? [{ flavor, path: above.join(' › ') }]
      : []),
    ...flavorHits(flavor.children, search, [...above, flavor.translatedLabel]),
  ]);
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

/** A cupping with its aromas, as stored on a brew or bean. */
export interface StoredCupping {
  readonly cupping: Partial<ICupping> | undefined;
  readonly flavor: StoredFlavor | undefined;
}

function tickedKeys(flavor: StoredFlavor | undefined): string[] {
  return Object.entries(flavor?.predefined_flavors ?? {})
    .filter(([, on]) => on !== false)
    .map(([key]) => key);
}

function ownAromas(flavor: StoredFlavor | undefined): string[] {
  return (flavor?.custom_flavors ?? []).filter(
    (text): text is string => typeof text === 'string',
  );
}

/**
 * `now` with what changed from `before` to `after` applied to it, counting
 * equal entries (an own aroma may be there twice): one taken here is taken
 * there; one added in both places is there once.
 */
function mergedSet(
  before: readonly string[],
  after: readonly string[],
  now: readonly string[],
): string[] {
  const count = (list: readonly string[], key: string): number =>
    list.filter((entry) => entry === key).length;
  const merged: string[] = [];
  for (const key of new Set([...now, ...after])) {
    const was = count(before, key);
    merged.push(
      ...Array<string>(
        mergedCount(was, count(after, key) - was, count(now, key) - was),
      ).fill(key),
    );
  }
  return merged;
}

/** How often an entry is there after changes in two places, never below 0. */
function mergedCount(was: number, here: number, there: number): number {
  const both = Math.sign(here) === Math.sign(there);
  const change = both
    ? Math.sign(here) * Math.max(Math.abs(here), Math.abs(there))
    : here + there;
  return Math.max(0, was + change);
}

/**
 * The cupping to save onto what is stored now, which a sync or another
 * screen may have changed since the page opened: what was changed here
 * (differs from the page as it opened) wins, all else is taken from now; the aromas merge as sets (added and
 * taken here applied to now). A conflict is a value or the note changed
 * both here and elsewhere.
 */
export function mergedCupping(
  opened: StoredCupping,
  current: StoredCupping,
  work: CuppingWork,
  flavor: StoredFlavor,
): {
  readonly cupping: ICupping;
  readonly flavor: IFlavor;
  /** What changed both here and elsewhere, with the value it has there now. */
  readonly conflicts: readonly string[];
} {
  const values = mergedValues(opened.cupping, current.cupping, work);
  const ticked = mergedSet(
    tickedKeys(opened.flavor),
    tickedKeys(flavor),
    tickedKeys(current.flavor),
  );
  return {
    cupping: values.cupping,
    flavor: {
      predefined_flavors: Object.fromEntries(ticked.map((key) => [key, true])),
      custom_flavors: mergedSet(
        ownAromas(opened.flavor),
        ownAromas(flavor),
        ownAromas(current.flavor),
      ),
    },
    conflicts: values.conflicts,
  };
}

/** The value `key` to save: changed here, else as stored now (or then). */
function mergedValue(
  key: CuppingValue,
  before: Partial<ICupping> | undefined,
  now: Partial<ICupping> | undefined,
  work: CuppingWork,
  changed: boolean,
): { readonly value: number; readonly conflict: boolean } {
  if (changed) {
    return { value: work[key] ?? 0, conflict: now?.[key] !== before?.[key] };
  }
  return {
    value: now?.[key] ?? before?.[key] ?? work[key] ?? 0,
    conflict: false,
  };
}

/** The values and note of `mergedCupping`, and whether both sides changed one. */
function mergedValues(
  before: Partial<ICupping> | undefined,
  now: Partial<ICupping> | undefined,
  work: CuppingWork,
): { readonly cupping: ICupping; readonly conflicts: readonly string[] } {
  // Changed here is what differs from the page as it opened: a value
  // stepped up and back down is not.
  const opened = cuppingWork(before);
  const notesBefore = before?.notes ?? '';
  const notesNow = now?.notes ?? '';
  const notesChanged = work.notes !== notesBefore;
  const conflicts =
    notesChanged && notesNow !== notesBefore ? [`notes:${notesNow}`] : [];
  const cupping = { notes: notesChanged ? work.notes : notesNow } as ICupping;
  for (const key of CUPPING_VALUES) {
    const merged = mergedValue(
      key,
      before,
      now,
      work,
      work[key] !== opened[key],
    );
    cupping[key] = merged.value;
    if (merged.conflict) {
      conflicts.push(`${key}:${String(now?.[key])}`);
    }
  }
  return { cupping, conflicts };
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
/** The aromas of a brew or bean as stored, also read-only. */
export interface StoredFlavor {
  readonly predefined_flavors?: Readonly<Record<string, boolean>>;
  readonly custom_flavors?: readonly unknown[];
}

export function flavorItems(
  flavor: StoredFlavor | undefined,
  colors: ReadonlyMap<string, string>,
  translate: (key: string) => string,
): FlavorItem[] {
  const keys = Object.entries(flavor?.predefined_flavors ?? {})
    .filter(([, on]) => on !== false)
    .map(([key]) => key);
  const ticked = keys
    .filter((key) => colors.has(key))
    .map((key): FlavorItem => ({
      key: `p${key}`,
      label: translate(`CUPPING_${key}`),
      color: colors.get(key),
    }));
  // A key the wheel does not know (older or other data) stands with the own
  // aromas under a name of its own, so it can be seen and removed.
  const unknown = keys
    .filter((key) => !colors.has(key))
    .map((key): FlavorItem => ({
      key: `u${key}`,
      label: translate('CUPPING.UNKNOWN_AROMA').replace('{{number}}', key),
    }));
  const custom = Array.isArray(flavor?.custom_flavors)
    ? flavor.custom_flavors
        .map((text, index) => ({
          key: `c${index}`,
          label: String(text).trim(),
        }))
        .filter((item) => item.label !== '')
    : [];
  return [...ticked, ...custom, ...unknown];
}
