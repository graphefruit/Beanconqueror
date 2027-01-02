import type { BeanFieldKey } from './bean-field-rows-rules';

const SORT = 'FIELDS_EFFECT_SORT';
const ARCHIVE = 'FIELDS_EFFECT_ARCHIVE';
const AI = 'FIELDS_EFFECT_AI';

/** What the app does with a field only while it is in the form of a bean. */
const EFFECTS: Readonly<Partial<Record<BeanFieldKey, readonly string[]>>> = {
  // `extendedBeanSorts`
  buyDate: [SORT],
  openDate: ['FIELDS_EFFECT_OPEN_DATE', SORT],
  bestDate: [SORT],
  // `archiveAsks`
  rating: [ARCHIVE],
  note: [ARCHIVE],
  // `FieldExtractionService`; the country comes with the variety and has no switch there.
  bean_roasting_type: [AI],
  decaffeinated: [AI],
  aromatics: [AI],
  cupping_points: [AI],
  bean_information: [AI],
  region: [AI],
  farm: [AI],
  farmer: [AI],
  elevation: [AI],
  variety: [AI],
  processing: [AI],
};

/** What else the field `key` does while it is in the form, as keys of the translations. */
export function beanFieldEffects(key: BeanFieldKey): readonly string[] {
  return EFFECTS[key] ?? [];
}
