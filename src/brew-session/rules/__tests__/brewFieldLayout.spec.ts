import { Preparation } from '../../../classes/preparation/preparation';
import { Settings } from '../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import {
  BREW_ORDER_FIELDS,
  BrewOrderField,
  movedBrewFields,
  newInstallBrewOrder,
  readBrewFieldOrder,
  writtenBrewOrder,
} from '../../../stores/brews/brew-field-order-rules';
import {
  BREW_DETAIL_FIELDS,
  BREW_FORM_FIELDS,
  BrewFieldKey,
  brewFieldLayout,
  BrewFieldTable,
  EMPTY_BREW_FIELD_LAYOUT,
} from '../brewFieldLayout';

type Phase = 'before' | 'while' | 'after';

function filterMethod(): Preparation {
  const preparation = new Preparation();
  preparation.style_type = PREPARATION_STYLE_TYPE.POUR_OVER;
  return preparation;
}

function espressoMethod(): Preparation {
  const preparation = new Preparation();
  preparation.style_type = PREPARATION_STYLE_TYPE.ESPRESSO;
  return preparation;
}

function switches(_target: Settings | Preparation): Record<string, boolean> {
  return _target.manage_parameters as unknown as Record<string, boolean>;
}

function switchAllOn(_target: Settings | Preparation): void {
  for (const key of Object.keys(_target.manage_parameters)) {
    switches(_target)[key] = true;
  }
}

function setOrder(
  _target: Settings | Preparation,
  _phase: Phase,
  _orders: Record<string, unknown>,
): void {
  Object.assign(_target.brew_order[_phase], _orders);
}

function sortAs(_target: Settings | Preparation, _fields: BrewOrderField[]) {
  Object.assign(_target.brew_order, writtenBrewOrder(_fields));
}

function keysOf(_table: BrewFieldTable): BrewFieldKey[] {
  return _table.map((entry) => entry.key);
}

describe('brewFieldLayout', () => {
  let settings: Settings;

  beforeEach(() => {
    settings = new Settings();
  });

  it('lists the stored parts one after the other without sections, the blocks before the first measured field', () => {
    // The blocks stand where "While brewing" began, for a filter method and
    // an espresso alike.
    expect(brewFieldLayout(BREW_FORM_FIELDS, settings, filterMethod())).toEqual(
      [
        'bean_type',
        'grind_weight',
        'mill',
        'grind_size',
        'method_of_preparation',
        'brew_temperature',
        'blocks',
        'brew_time',
        'coffee_blooming_time',
        'brew_quantity',
        'brew_beverage_quantity',
        'rating',
        'note',
        'set_custom_brew_time',
      ],
    );
    expect(
      brewFieldLayout(BREW_FORM_FIELDS, settings, espressoMethod()),
    ).toEqual([
      'bean_type',
      'grind_weight',
      'mill',
      'grind_size',
      'method_of_preparation',
      'brew_temperature',
      'blocks',
      'brew_time',
      'calculated_coffee_brew_time',
      'coffee_blooming_time',
      'coffee_first_drip_time',
      'brew_beverage_quantity',
      'rating',
      'note',
      'set_custom_brew_time',
    ]);
  });

  it('orders equal numbers like the brew form, whose table holds every parameter once', () => {
    const parameters = BREW_FORM_FIELDS.filter(
      (entry) => entry.key === entry.sortedAs && entry.key !== 'blocks',
    ).map((entry) => entry.key);

    expect(readBrewFieldOrder({})).toEqual(parameters as BrewOrderField[]);
  });

  it('sorts the brew form of a new installation by topic', () => {
    Object.assign(settings.brew_order, newInstallBrewOrder());

    expect(brewFieldLayout(BREW_FORM_FIELDS, settings, filterMethod())).toEqual(
      [
        'bean_type',
        'method_of_preparation',
        'mill',
        'grind_size',
        'grind_weight',
        'brew_quantity',
        'brew_temperature',
        'blocks',
        'brew_time',
        'coffee_blooming_time',
        'brew_beverage_quantity',
        'rating',
        'note',
        'set_custom_brew_time',
      ],
    );
  });

  it('sorts across the former sections by the flat list', () => {
    switchAllOn(settings);
    sortAs(settings, [
      'rating',
      'brew_time',
      ...BREW_ORDER_FIELDS.filter(
        (key) => key !== 'rating' && key !== 'brew_time',
      ),
    ]);

    const form = brewFieldLayout(BREW_FORM_FIELDS, settings, filterMethod());

    // The brew time is the first measured field, so the blocks precede it.
    expect(form.slice(0, 4)).toEqual([
      'rating',
      'blocks',
      'brew_time',
      'grind_size',
    ]);
  });

  it('applies the switches and the order of a preparation with custom parameters', () => {
    const preparation = filterMethod();
    preparation.use_custom_parameters = true;
    preparation.manage_parameters.grind_size = false;
    preparation.manage_parameters.water = true;
    setOrder(preparation, 'before', { water: 0, brew_temperature: 1 });
    // The global settings no longer count for this preparation.
    settings.manage_parameters.grind_size = true;
    settings.manage_parameters.water = false;
    setOrder(settings, 'before', { grind_size: 0 });

    // The brew temperature and the bean share the number 1: the order of
    // the brew form decides.
    expect(
      brewFieldLayout(BREW_FORM_FIELDS, settings, preparation).slice(0, 6),
    ).toEqual([
      'water',
      'brew_temperature',
      'bean_type',
      'grind_weight',
      'mill',
      'method_of_preparation',
    ]);

    preparation.use_custom_parameters = false;
    expect(
      brewFieldLayout(BREW_FORM_FIELDS, settings, preparation).slice(0, 6),
    ).toEqual([
      'grind_size',
      'bean_type',
      'grind_weight',
      'mill',
      'method_of_preparation',
      'brew_temperature',
    ]);
  });

  it('shows, hides and places every parameter by the switches and the list that apply', () => {
    for (const custom of [false, true]) {
      for (const key of BREW_ORDER_FIELDS) {
        const globalSettings = new Settings();
        // Espresso for the first drip time, a filter method for the amount
        // of water.
        const preparation =
          key === 'coffee_first_drip_time' ? espressoMethod() : filterMethod();
        preparation.use_custom_parameters = custom;
        const configured = custom ? preparation : globalSettings;
        switchAllOn(configured);
        sortAs(configured, [
          key,
          ...BREW_ORDER_FIELDS.filter((other) => other !== key),
        ]);

        for (const table of [BREW_FORM_FIELDS, BREW_DETAIL_FIELDS]) {
          if (!table.some((entry) => entry.key === key)) {
            continue;
          }
          const context = `${key}, custom parameters: ${custom}`;
          const shown = brewFieldLayout(table, globalSettings, preparation);
          // Only the blocks, before a measured field, and entries placed
          // with the same parameter (the graph with the brew time) can come
          // first.
          const first = shown
            .slice(0, shown.indexOf(key))
            .filter((entry) => entry !== 'blocks');
          expect(shown).withContext(context).toContain(key);
          for (const entry of first) {
            expect(table.find((each) => each.key === entry).sortedAs)
              .withContext(context)
              .toBe(key);
          }

          switches(configured)[key] = false;
          expect(brewFieldLayout(table, globalSettings, preparation))
            .withContext(context)
            .not.toContain(key);
          switches(configured)[key] = true;
        }
      }
    }
  });

  it('keeps the blocks out of the list and right before the first shown measured field', () => {
    switchAllOn(settings);
    const order = readBrewFieldOrder(newInstallBrewOrder());
    sortAs(settings, movedBrewFields(order, order.indexOf('tds'), 0));

    const form = brewFieldLayout(BREW_FORM_FIELDS, settings, filterMethod());

    // The TDS went first, so the blocks precede it.
    expect(form.slice(0, 3)).toEqual([
      'blocks',
      'tds',
      'calculated_extraction_yield',
    ]);

    settings.manage_parameters.tds = false;
    const withoutTds = brewFieldLayout(
      BREW_FORM_FIELDS,
      settings,
      filterMethod(),
    );
    const blocks = withoutTds.indexOf('blocks');
    expect(withoutTds.slice(blocks - 1, blocks + 2)).toEqual([
      'coffee_concentration',
      'blocks',
      'brew_time',
    ]);
    expect(withoutTds.filter((key) => key === 'blocks').length).toBe(1);
  });

  it('places the blocks after the last field when no measured field is shown', () => {
    for (const key of [
      'brew_time',
      'coffee_blooming_time',
      'coffee_first_drip_time',
      'brew_temperature_time',
      'brew_beverage_quantity',
      'tds',
    ]) {
      switches(settings)[key] = false;
    }

    const form = brewFieldLayout(BREW_FORM_FIELDS, settings, filterMethod());

    expect(form.slice(-3)).toEqual(['note', 'set_custom_brew_time', 'blocks']);
  });

  it('places the machine of the details like the blocks of the form', () => {
    const details = brewFieldLayout(
      BREW_DETAIL_FIELDS,
      settings,
      espressoMethod(),
    );

    expect(details.indexOf('blocks')).toBe(
      details.indexOf('brew_temperature') + 1,
    );
  });

  it('places the graph of the details with the brew time and never leaves it out', () => {
    const preparation = filterMethod();
    settings.manage_parameters.brew_temperature_time = true;
    setOrder(settings, 'while', {
      brew_temperature_time: 3,
      brew_time: 1,
      coffee_blooming_time: 2,
    });
    const timed = (layout: readonly BrewFieldKey[]) =>
      layout.filter((key) =>
        [
          'graph',
          'brew_time',
          'coffee_blooming_time',
          'brew_temperature_time',
        ].includes(key),
      );
    expect(
      timed(brewFieldLayout(BREW_DETAIL_FIELDS, settings, preparation)),
    ).toEqual([
      'graph',
      'brew_time',
      'coffee_blooming_time',
      'brew_temperature_time',
    ]);

    for (const key of Object.keys(settings.manage_parameters)) {
      switches(settings)[key] = false;
    }
    // Bean age and brew ratio are shown without their switch.
    expect(brewFieldLayout(BREW_DETAIL_FIELDS, settings, preparation)).toEqual([
      'bean_age',
      'brew_ratio',
      'blocks',
      'graph',
    ]);
    // The form runs the graph inside its blocks.
    expect(brewFieldLayout(BREW_FORM_FIELDS, settings, preparation)).toEqual([
      'blocks',
    ]);
  });

  it('shows the first drip time and the coffee brew time for espresso, or for any method with custom parameters', () => {
    const timed = (preparation: Preparation) =>
      brewFieldLayout(BREW_FORM_FIELDS, settings, preparation).filter((key) =>
        [
          'brew_time',
          'calculated_coffee_brew_time',
          'coffee_blooming_time',
          'coffee_first_drip_time',
        ].includes(key),
      );
    expect(timed(espressoMethod())).toEqual([
      'brew_time',
      'calculated_coffee_brew_time',
      'coffee_blooming_time',
      'coffee_first_drip_time',
    ]);
    expect(timed(filterMethod())).toEqual([
      'brew_time',
      'coffee_blooming_time',
    ]);

    // Globally the coffee brew time also needs the brew time.
    settings.manage_parameters.brew_time = false;
    expect(timed(espressoMethod())).toEqual([
      'coffee_blooming_time',
      'coffee_first_drip_time',
    ]);

    // A preparation with custom parameters needs the first drip time only.
    const preparation = filterMethod();
    preparation.use_custom_parameters = true;
    preparation.manage_parameters.brew_time = false;
    preparation.manage_parameters.coffee_first_drip_time = true;
    expect(timed(preparation)).toEqual([
      'calculated_coffee_brew_time',
      'coffee_blooming_time',
      'coffee_first_drip_time',
    ]);
  });

  it('replaces the amount of water by the beverage quantity for espresso', () => {
    expect(
      brewFieldLayout(BREW_FORM_FIELDS, settings, filterMethod()),
    ).toContain('brew_quantity');
    expect(
      brewFieldLayout(BREW_FORM_FIELDS, settings, espressoMethod()),
    ).not.toContain('brew_quantity');
  });

  it('shows the extraction yield right after the TDS when ground coffee, beverage quantity and TDS are on', () => {
    settings.manage_parameters.tds = true;
    setOrder(settings, 'after', { tds: 0 });
    const form = brewFieldLayout(BREW_FORM_FIELDS, settings, filterMethod());
    expect(form.indexOf('calculated_extraction_yield')).toBe(
      form.indexOf('tds') + 1,
    );

    for (const parameter of ['grind_weight', 'brew_beverage_quantity']) {
      switches(settings)[parameter] = false;
      expect(brewFieldLayout(BREW_FORM_FIELDS, settings, filterMethod()))
        .withContext(parameter)
        .not.toContain('calculated_extraction_yield');
      switches(settings)[parameter] = true;
    }
  });

  it('places the bean age and the brew ratio of the details with the bean, also when the bean is hidden', () => {
    setOrder(settings, 'before', { bean_type: 20 });
    const beanPart = (layout: readonly BrewFieldKey[]) =>
      layout.slice(0, layout.indexOf('graph'));
    expect(
      beanPart(brewFieldLayout(BREW_DETAIL_FIELDS, settings, espressoMethod())),
    ).toEqual([
      'grind_weight',
      'mill',
      'grind_size',
      'method_of_preparation',
      'brew_temperature',
      'bean_type',
      'bean_age',
      'brew_ratio',
      'blocks',
    ]);

    settings.manage_parameters.bean_type = false;
    expect(
      beanPart(brewFieldLayout(BREW_DETAIL_FIELDS, settings, espressoMethod())),
    ).toEqual([
      'grind_weight',
      'mill',
      'grind_size',
      'method_of_preparation',
      'brew_temperature',
      'bean_age',
      'brew_ratio',
      'blocks',
    ]);
  });

  it('has every parameter of the order in the brew form, and all but the custom brew time in the details', () => {
    const form: string[] = keysOf(BREW_FORM_FIELDS);
    const details: string[] = keysOf(BREW_DETAIL_FIELDS);
    const parameters: readonly string[] = BREW_ORDER_FIELDS;
    expect(form.filter((key) => parameters.includes(key)).sort()).toEqual(
      [...parameters].sort(),
    );
    expect(details.filter((key) => parameters.includes(key)).sort()).toEqual(
      parameters.filter((key) => key !== 'set_custom_brew_time').sort(),
    );
    expect(new Set(form).size).toBe(form.length);
    expect(new Set(details).size).toBe(details.length);
  });

  it('has an empty layout for views that have not loaded their data yet', () => {
    expect(EMPTY_BREW_FIELD_LAYOUT).toEqual([]);
  });
});
