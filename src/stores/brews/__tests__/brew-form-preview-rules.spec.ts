import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import {
  BREW_ORDER_FIELDS,
  BrewOrderField,
  DEFAULT_BREW_FIELD_ORDER,
  writtenBrewOrder,
} from '../brew-field-order-rules';
import { shownFields } from '../brew-field-rules';
import { BREW_FIELDS, BrewCard, BrewFieldKey } from '../brew-fields';
import { formPreview, PreviewFacts } from '../brew-form-preview-rules';

const { ESPRESSO, POUR_OVER } = PREPARATION_STYLE_TYPE;

/** A method with these fields of its own. */
const method = (
  on: readonly BrewOrderField[] = BREW_ORDER_FIELDS,
  style_type = POUR_OVER,
  order: readonly BrewOrderField[] = DEFAULT_BREW_FIELD_ORDER,
) => ({
  use_custom_parameters: true,
  style_type,
  manage_parameters: Object.fromEntries(on.map((key) => [key, true])),
  brew_order: writtenBrewOrder(order),
});

/** Without a machine and with nothing to work out, but for what a case says. */
const preview = (of = method(), facts: Partial<PreviewFacts> = {}) =>
  formPreview(shownFields(of, of), {
    hasMachine: false,
    hasValue: () => false,
    ...facts,
  });

const fieldsIn = (card: BrewCard, of = method(), facts = {}) =>
  preview(of, facts).cards.find((each) => each.card === card)?.fields;

describe('The preview of a form', () => {
  it('has on its head what a brew begins with, in rows', () => {
    expect(preview().head).toEqual([
      ['bean_type'],
      ['bean_weight_in', 'grind_weight'],
      ['method_of_preparation'],
      ['mill'],
      ['grind_size', 'target_weight', 'brew_quantity'],
      ['brew_ratio', 'brew_temperature'],
    ]);
  });

  it('has a row for every field that stands on the head', () => {
    const { head } = preview();
    const onHead = Object.entries(BREW_FIELDS)
      .filter(([, { before }]) => before === 'plate' || before === 'beans')
      .map(([key]) => key);

    expect<string[]>([...head.flat()].sort()).toEqual(onHead.sort());
  });

  it('has no row without a field', () => {
    expect(preview(method(['brew_time'])).head).toEqual([
      ['bean_type'],
      ['method_of_preparation'],
    ]);
  });

  it('has the cards of the form, and nothing that is worked out before there is something to it', () => {
    expect(preview().cards).toEqual([
      { card: 'brewing', fields: ['pressure_profile'] },
      { card: 'measuring', fields: [] },
      {
        card: 'grinding',
        fields: ['mill_speed', 'mill_timer'],
      },
      {
        card: 'equipment',
        fields: ['water', 'method_of_preparation_tool', 'vessel'],
      },
      {
        card: 'result',
        fields: [
          'brew_beverage_quantity',
          'brew_time',
          'coffee_first_drip_time',
          'coffee_blooming_time',
          'tds',
          'brew_temperature_time',
        ],
      },
      {
        card: 'rating',
        fields: [
          'rating',
          'note',
          'coffee_type',
          'coffee_concentration',
          'attachments',
        ],
      },
    ]);
  });

  it('has a value that is worked out beside the others as soon as it is there', () => {
    const worked: readonly BrewFieldKey[] = [
      'calculated_coffee_brew_time',
      'grams_per_liter',
      'calculated_extraction_yield',
    ];
    const without = fieldsIn('result');

    for (const key of worked) {
      const hasValue = (field: BrewFieldKey) => field === key;
      const fields = fieldsIn('result', method(), { hasValue });

      expect(fields.filter((field) => !without.includes(field)))
        .withContext(key)
        .toEqual([key]);
    }
  });

  it('has the ratio of an espresso where its result stands, as nothing says before what it is to weigh', () => {
    const espresso = method(BREW_ORDER_FIELDS, ESPRESSO);

    expect(preview(espresso).head.slice(4)).toEqual([
      ['grind_size', 'target_weight'],
      ['brew_temperature'],
    ]);
    expect(fieldsIn('result', espresso)).toContain('brew_ratio');
    expect(fieldsIn('result')).not.toContain('brew_ratio');
  });

  it('keeps the order of the user inside a card, and that of the head', () => {
    const turned = method(
      BREW_ORDER_FIELDS,
      POUR_OVER,
      [...DEFAULT_BREW_FIELD_ORDER].reverse(),
    );

    expect(fieldsIn('equipment', turned)).toEqual([
      'vessel',
      'water',
      'method_of_preparation_tool',
    ]);
    expect(preview(turned).head).toEqual(preview().head);
  });

  it('has the card of what measures in every form, and that of the machine with one', () => {
    const cardsWith = (hasMachine: boolean) =>
      preview(method([]), { hasMachine }).cards.map(({ card }) => card);

    expect(cardsWith(false)).toEqual(['measuring']);
    expect(cardsWith(true)).toEqual(['brewing', 'measuring']);
  });

  it('knows what stands in the menu', () => {
    expect(preview().menu).toEqual(['set_custom_brew_time']);
    expect(preview(method([])).menu).toEqual([]);
  });
});
