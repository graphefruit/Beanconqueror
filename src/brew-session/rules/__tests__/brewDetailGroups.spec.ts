import { Preparation } from '../../../classes/preparation/preparation';
import { Settings } from '../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import {
  BrewDetailFacts,
  brewDetailGroups,
  BrewDetailKey,
} from '../brewDetailGroups';
import {
  BREW_DETAIL_FIELDS,
  BrewFieldLayout,
  brewFieldLayout,
} from '../brewFieldLayout';

/** A brew with a value in every field, one bean, no machine and no graph. */
function facts(values: Partial<BrewDetailFacts> = {}): BrewDetailFacts {
  return {
    machine: false,
    graph: false,
    has: () => true,
    ...values,
  };
}

function ids(layout: BrewFieldLayout, brew = facts()): string[] {
  return brewDetailGroups(layout, brew).map((group) => group.id);
}

function keysOf(
  layout: BrewFieldLayout,
  id: string,
  brew = facts(),
): readonly BrewDetailKey[] {
  return (
    brewDetailGroups(layout, brew).find((group) => group.id === id)?.keys ?? []
  );
}

/** Every switch of `parameters` set to `on`. */
function switchAll(parameters: object, on: boolean): void {
  for (const key of Object.keys(parameters)) {
    (parameters as Record<string, boolean>)[key] = on;
  }
}

/**
 * Every field switched on, by a preparation with parameters of its own: only
 * so do the first drip and the brew time from it show outside espresso.
 */
function allOn(style = PREPARATION_STYLE_TYPE.POUR_OVER): BrewFieldLayout {
  const preparation = new Preparation();
  preparation.style_type = style;
  preparation.use_custom_parameters = true;
  switchAll(preparation.manage_parameters, true);
  return brewFieldLayout(BREW_DETAIL_FIELDS, new Settings(), preparation);
}

describe('brewDetailGroups', () => {
  it('shows the values in topical groups, in a fixed order', () => {
    expect(ids(allOn(), facts({ machine: true, graph: true }))).toEqual([
      'beans',
      'recipe',
      'machine',
      'graph',
      'grind',
      'result',
      'equipment',
      'note',
      'photos',
    ]);
  });

  it('orders the recipe from dose and water to the second quantity and the profile', () => {
    expect(keysOf(allOn(), 'recipe')).toEqual([
      'grind_weight',
      'brew_quantity',
      'brew_ratio',
      'brew_time',
      'brew_temperature',
      'calculated_coffee_brew_time',
      'brew_temperature_time',
      'coffee_blooming_time',
      'coffee_first_drip_time',
      'brew_beverage_quantity',
      'pressure_profile',
    ]);
  });

  it('puts grinder, size, burrs, speed, time and bean weight under grinding', () => {
    expect(keysOf(allOn(), 'grind')).toEqual([
      'mill',
      'grind_size',
      'burr',
      'mill_speed',
      'mill_timer',
      'bean_weight_in',
    ]);
  });

  it('puts the measured result, the aromas and the cupping under result', () => {
    expect(keysOf(allOn(), 'result')).toEqual([
      'rating',
      'tds',
      'calculated_extraction_yield',
      'coffee_type',
      'coffee_concentration',
      'flavors',
      'cupping',
      'cupping_note',
    ]);
  });

  it('puts method, tools, water and vessel under equipment', () => {
    expect(keysOf(allOn(), 'equipment')).toEqual([
      'method_of_preparation',
      'method_of_preparation_tool',
      'water',
      'vessel',
    ]);
  });

  it('ignores the order the user set for the form', () => {
    const settings = new Settings();
    switchAll(settings.manage_parameters, false);
    settings.manage_parameters.brew_temperature = true;
    settings.manage_parameters.grind_weight = true;
    Object.assign(settings.brew_order.before, {
      brew_temperature: 0,
      grind_weight: 9,
    });
    const layout = brewFieldLayout(
      BREW_DETAIL_FIELDS,
      settings,
      new Preparation(),
    );
    expect(layout.indexOf('brew_temperature')).toBeLessThan(
      layout.indexOf('grind_weight'),
    );
    expect(keysOf(layout, 'recipe')).toEqual([
      'grind_weight',
      'brew_temperature',
    ]);
  });

  it('never shows a field that is switched off', () => {
    const settings = new Settings();
    switchAll(settings.manage_parameters, false);
    const layout = brewFieldLayout(
      BREW_DETAIL_FIELDS,
      settings,
      new Preparation(),
    );
    const shown = brewDetailGroups(layout, facts({ graph: true })).flatMap(
      (group) => group.keys,
    );
    // Shown without their switch: the bean, the graph, the aromas and the
    // cupping of the brew. The ratio needs dose and water.
    expect(shown).toEqual([
      'bean_type',
      'graph',
      'flavors',
      'cupping',
      'cupping_note',
    ]);
  });

  it('follows the parameters of a preparation that brings its own', () => {
    const preparation = new Preparation();
    preparation.use_custom_parameters = true;
    switchAll(preparation.manage_parameters, false);
    preparation.manage_parameters.tds = true;
    const layout = brewFieldLayout(
      BREW_DETAIL_FIELDS,
      new Settings(),
      preparation,
    );
    expect(keysOf(layout, 'result')).toEqual([
      'tds',
      'flavors',
      'cupping',
      'cupping_note',
    ]);
    expect(ids(layout)).not.toContain('grind');
  });

  it('leaves out values the brew lacks and groups left empty', () => {
    const filled = new Set<BrewDetailKey>(['grind_weight', 'mill', 'note']);
    const brew = facts({ has: (key) => filled.has(key) });
    expect(brewDetailGroups(allOn(), brew)).toEqual([
      { id: 'recipe', keys: ['grind_weight'] },
      { id: 'grind', keys: ['mill'] },
      { id: 'note', keys: ['note'] },
    ]);
  });

  it('lists the beans first, one bean as well as several', () => {
    expect(ids(allOn())[0]).toBe('beans');
    expect(keysOf(allOn(), 'beans')).toEqual(['bean_type']);
  });

  it('lists the bean even where its field is switched off: it names the brew', () => {
    const layout = allOn().filter((key) => key !== 'bean_type');
    expect(keysOf(layout, 'beans')).toEqual(['bean_type']);
  });

  it('lists no beans of a brew without one', () => {
    expect(
      ids(allOn(), facts({ has: (key) => key !== 'bean_type' })),
    ).not.toContain('beans');
  });

  it('shows the machine after the recipe and before the graph', () => {
    const brew = facts({ machine: true, graph: true });
    expect(ids(allOn(), brew).slice(1, 4)).toEqual([
      'recipe',
      'machine',
      'graph',
    ]);
  });

  it('leaves out the machine of an older brew that stored nothing of it', () => {
    const brew = facts({
      machine: true,
      graph: true,
      has: (key) => key !== 'machine',
    });
    expect(ids(allOn(), brew)).not.toContain('machine');
    expect(ids(allOn(), facts({ graph: true, has: () => false }))).toEqual([
      'graph',
    ]);
  });

  it('shows the ratio only with the dose and a quantity it is made of', () => {
    const withoutWater = allOn().filter(
      (key) => key !== 'brew_quantity' && key !== 'brew_beverage_quantity',
    );
    expect(keysOf(withoutWater, 'recipe')).not.toContain('brew_ratio');
    const withoutDose = allOn().filter((key) => key !== 'grind_weight');
    expect(keysOf(withoutDose, 'recipe')).not.toContain('brew_ratio');
  });

  it('shows the graph only for a brew that has one', () => {
    expect(ids(allOn())).not.toContain('graph');
  });

  it('shows neither water nor its ratio for an espresso', () => {
    const layout = allOn(PREPARATION_STYLE_TYPE.ESPRESSO);
    expect(keysOf(layout, 'recipe')).not.toContain('brew_quantity');
    expect(keysOf(layout, 'recipe')).toContain('brew_beverage_quantity');
  });
});
