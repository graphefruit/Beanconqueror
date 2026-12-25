import {
  CardFacts,
  CardOfFields,
  cardsOf,
  FieldMethod,
  fieldsAt,
  shownFields,
} from './brew-field-rules';
import type { BrewCard, BrewFieldKey } from './brew-fields';

/** Where the fields of a method stand in the form before a brew: what the preview of it draws. */
export interface FormPreview {
  /** The rows of the dark head. */
  readonly head: readonly (readonly BrewFieldKey[])[];
  readonly cards: readonly CardOfFields[];
  /** In the menu of the title row. */
  readonly menu: readonly BrewFieldKey[];
}

/** On the head each field has its place, whatever order somebody has chosen. */
const ROWS_OF_HEAD: readonly (readonly BrewFieldKey[])[] = [
  ['bean_type'],
  ['method_of_preparation', 'mill'],
  ['grind_size', 'grind_weight', 'brew_quantity'],
  ['brew_ratio', 'brew_temperature'],
];

/** @param hasMachine the method has a machine, whose line stands in the form as well */
export function formPreview(
  method: FieldMethod,
  hasMachine: boolean,
): FormPreview {
  const shown = shownFields(method, method);
  const facts: CardFacts = {
    done: false,
    stored: false,
    severalBeans: false,
    grindInWords: false,
    firstRecipe: false,
    // What an espresso is to weigh, its machine or an earlier brew says, not its fields.
    leadsToAmount: shown.includes('brew_quantity'),
    timeSet: false,
    filled: new Set<BrewCard>(
      hasMachine ? ['brewing', 'measuring'] : ['measuring'],
    ),
    hasValue: () => false,
  };
  const onHead = fieldsAt('plate', shown, facts);
  return {
    head: ROWS_OF_HEAD.map((row) =>
      row.filter((key) => onHead.includes(key)),
    ).filter((row) => row.length > 0),
    cards: cardsOf(shown, facts),
    menu: fieldsAt('menu', shown, facts),
  };
}
