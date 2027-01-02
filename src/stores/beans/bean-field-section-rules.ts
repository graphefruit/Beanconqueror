import { IBeanParameter } from '../../interfaces/parameter/iBeanParameter';
import { nameMatches } from '../core/name-match';
import {
  BEAN_ALWAYS_FIELDS,
  BEAN_VARIETY_FIELDS,
  beanFieldInForm,
  BeanFieldKey,
  beanFieldLabel,
} from './bean-field-rows-rules';
import { BEAN_FORM_ORDER, BeanFormSection } from './bean-form-layout-rules';

/** A field on Fields › Bean › Form, with its switch. */
export interface BeanFieldRow {
  readonly key: BeanFieldKey;
  readonly label: string;
  readonly on: boolean;
  /** Said in the place of a switch: always in the form, or beside the name. */
  readonly fixed?: string;
}

/** A section of the bean form, or its "More fields". */
export type BeanFieldPlace = BeanFormSection | 'more';

export interface BeanFieldSection {
  readonly place: BeanFieldPlace;
  readonly rows: readonly BeanFieldRow[];
  /** How many are on, in "More fields" how many are off. */
  readonly count: number;
}

const PLACES: readonly BeanFieldPlace[] = [
  'bean',
  'roast',
  'origin',
  'tasting',
  'more',
];

/** The photos stand beside the name, whatever their switch says. */
const PHOTOS: BeanFieldKey = 'attachments';

const VARIETY = new Set<BeanFieldKey>(BEAN_VARIETY_FIELDS.map(([key]) => key));

/** Each field with its section, in the order of the form: the variety brings its values. */
const ORDER: readonly Readonly<{
  key: BeanFieldKey;
  section: BeanFormSection;
}>[] = BEAN_FORM_ORDER.flatMap((field, index) => [
  field,
  ...(field.key === 'bean_information'
    ? BEAN_VARIETY_FIELDS.map(([key]) => ({ key, section: field.section }))
    : []),
  ...(field.section === 'bean' && BEAN_FORM_ORDER[index + 1]?.section !== 'bean'
    ? [{ key: PHOTOS, section: field.section }]
    : []),
]);

/** The fields that can be chosen, those of the variety only while that is in the form. */
function offered(set: Readonly<IBeanParameter>) {
  return ORDER.filter(
    ({ key }) => set.bean_information === true || !VARIETY.has(key),
  );
}

/** The field `key` with its switch. */
export function beanFieldRow(
  set: Readonly<IBeanParameter>,
  key: BeanFieldKey,
): BeanFieldRow {
  const fixed =
    key === PHOTOS
      ? 'FIELDS_BEAN_PHOTO'
      : BEAN_ALWAYS_FIELDS.includes(key)
        ? 'PREPARATION_FIELDS_ALWAYS'
        : undefined;
  return {
    key,
    label: beanFieldLabel(key),
    on: fixed !== undefined || beanFieldInForm(set, key),
    ...(fixed ? { fixed } : {}),
  };
}

/** How many fields the bean form shows with the switches `set`. */
export function beanFieldCount(set: Readonly<IBeanParameter>): number {
  return offered(set).filter(({ key }) => beanFieldRow(set, key).on).length;
}

/**
 * The fields in the sections of the bean form, and last those that wait in its "More fields";
 * a place without a field is left out. A field in `kept` stays where it was when it was
 * switched, so that no other row comes under the finger.
 */
export function beanFieldSections(
  set: Readonly<IBeanParameter>,
  kept: ReadonlyMap<BeanFieldKey, BeanFieldPlace> = new Map(),
): readonly BeanFieldSection[] {
  const places = new Map<BeanFieldPlace, BeanFieldRow[]>();
  for (const { key, section } of offered(set)) {
    const row = beanFieldRow(set, key);
    const place = kept.get(key) ?? (row.on ? section : 'more');
    places.set(place, [...(places.get(place) ?? []), row]);
  }
  return PLACES.flatMap((place) => {
    const rows = places.get(place);
    return rows
      ? [
          {
            place,
            rows,
            count: rows.filter((row) => row.on !== (place === 'more')).length,
          },
        ]
      : [];
  });
}

/** The sections with the rows whose name has a word starting with `query`, counted as found. */
export function beanFieldsFound(
  sections: readonly BeanFieldSection[],
  query: string,
  nameOf: (label: string) => string,
): readonly BeanFieldSection[] {
  if (query.trim() === '') {
    return sections;
  }
  return sections
    .map((section) => {
      const rows = section.rows.filter((row) =>
        nameMatches(nameOf(row.label), query),
      );
      return { ...section, rows, count: rows.length };
    })
    .filter(({ rows }) => rows.length > 0);
}

/**
 * What the app says about a field, where that says more than its name and what it does besides
 * (`beanFieldEffects`).
 */
export function beanFieldHint(key: BeanFieldKey): string | undefined {
  switch (key) {
    case PHOTOS:
    case 'openDate':
    case 'rating':
    case 'note':
      return undefined;
    case 'bean_information':
      return 'ENABLE_BEAN_SORT_INFORMATION_TOOLTIP';
    default:
      return `${beanFieldLabel(key)}_TOOLTIP`;
  }
}
