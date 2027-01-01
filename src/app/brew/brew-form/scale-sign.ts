import type { BrewFieldKey } from '../../../stores/brews/brew-fields';
import type { FieldView } from '../../../stores/brews/field-view';

/** The names of the keys that take a weight from the scale, for those that ValueTakes takes. */
const FROM_SCALE: Readonly<Partial<Record<BrewFieldKey, string>>> = {
  grind_weight: 'A11Y.SET_GRIND_DOSE_FROM_SCALE',
  bean_weight_in: 'A11Y.SET_BEAN_WEIGHT_IN_FROM_SCALE',
  brew_quantity: 'A11Y.SET_BREW_WATER_QUANTITY_FROM_SCALE',
  brew_beverage_quantity: 'A11Y.SET_BEVERAGE_QUANTITY_FROM_SCALE',
};

/** The key of the name of that key beside a number; undefined where the scale can give it none. */
export function scaleSign({
  key,
  tools,
}: Pick<FieldView, 'key' | 'tools'>): string | undefined {
  return tools.includes('scale') ? FROM_SCALE[key] : undefined;
}
