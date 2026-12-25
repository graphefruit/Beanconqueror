import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import {
  BREW_ORDER_FIELDS,
  BrewOrderField,
  DEFAULT_BREW_FIELD_ORDER,
  writtenBrewOrder,
} from '../brew-field-order-rules';
import { BREW_FIELDS, BrewCard } from '../brew-fields';
import { formPreview } from '../brew-form-preview-rules';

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

const fieldsIn = (card: BrewCard, of = method()) =>
  formPreview(of, false).cards.find((each) => each.card === card)?.fields;

describe('The preview of a form', () => {
  it('has on its head what a brew begins with, in rows', () => {
    expect(formPreview(method(), false).head).toEqual([
      ['bean_type'],
      ['method_of_preparation', 'mill'],
      ['grind_size', 'grind_weight', 'brew_quantity'],
      ['brew_ratio', 'brew_temperature'],
    ]);
  });

  it('has a row for every field that stands on the head', () => {
    const { head } = formPreview(method(), false);
    const onHead = Object.entries(BREW_FIELDS)
      .filter(([, { before }]) => before === 'plate')
      .map(([key]) => key);

    expect<string[]>([...head.flat()].sort()).toEqual(onHead.sort());
  });

  it('has no row without a field', () => {
    expect(formPreview(method(['brew_time']), false).head).toEqual([
      ['bean_type'],
      ['method_of_preparation'],
    ]);
  });

  it('has the cards of the form, and nothing that is only worked out later', () => {
    expect(formPreview(method(), false).cards).toEqual([
      { card: 'brewing', fields: ['pressure_profile'] },
      { card: 'measuring', fields: [] },
      {
        card: 'grinding',
        fields: ['bean_weight_in', 'mill_speed', 'mill_timer'],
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
          'brew_temperature_time',
          'tds',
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

  it('has the ratio of an espresso where its result stands, as nothing says before what it is to weigh', () => {
    const espresso = method(BREW_ORDER_FIELDS, ESPRESSO);

    expect(formPreview(espresso, false).head.slice(2)).toEqual([
      ['grind_size', 'grind_weight'],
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
    expect(formPreview(turned, false).head).toEqual(
      formPreview(method(), false).head,
    );
  });

  it('has the card of what measures in every form, and that of the machine with one', () => {
    const cardsWith = (hasMachine: boolean) =>
      formPreview(method([]), hasMachine).cards.map(({ card }) => card);

    expect(cardsWith(false)).toEqual(['measuring']);
    expect(cardsWith(true)).toEqual(['brewing', 'measuring']);
  });

  it('knows what stands in the menu', () => {
    expect(formPreview(method(), false).menu).toEqual(['set_custom_brew_time']);
    expect(formPreview(method([]), false).menu).toEqual([]);
  });
});
