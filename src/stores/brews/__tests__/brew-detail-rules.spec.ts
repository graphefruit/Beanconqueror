import { Preparation } from '../../../classes/preparation/preparation';
import { Settings } from '../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import {
  BrewDetailFacts,
  brewDetailGroups,
  BrewDetailKey,
} from '../brew-detail-rules';
import type { BrewOrderField } from '../brew-field-order-rules';
import { shownFields } from '../brew-field-rules';
import type { BrewFieldKey } from '../brew-fields';

/** A brew of this app with a value in every field, one bean, no machine and no graph. */
function facts(values: Partial<BrewDetailFacts> = {}): BrewDetailFacts {
  return {
    machine: false,
    graph: false,
    method: true,
    has: (key) => key !== 'source',
    ...values,
  };
}

function ids(fields: readonly BrewFieldKey[], brew = facts()): string[] {
  return brewDetailGroups(fields, brew).map((group) => group.id);
}

function keysOf(
  fields: readonly BrewFieldKey[],
  id: string,
  brew = facts(),
): readonly BrewDetailKey[] {
  return (
    brewDetailGroups(fields, brew).find((group) => group.id === id)?.keys ?? []
  );
}

/** Every switch of `parameters` set to `on`. */
function switchAll(parameters: object, on: boolean): void {
  for (const key of Object.keys(parameters)) {
    (parameters as Record<string, boolean>)[key] = on;
  }
}

/**
 * Every field switched on but `off`, by a preparation with parameters of its
 * own: only so do the first drip and the brew time from it show outside
 * espresso.
 */
function allOn(
  off: readonly BrewOrderField[] = [],
  style = PREPARATION_STYLE_TYPE.POUR_OVER,
): BrewFieldKey[] {
  const preparation = new Preparation();
  preparation.style_type = style;
  preparation.use_custom_parameters = true;
  switchAll(preparation.manage_parameters, true);
  for (const key of off) {
    preparation.manage_parameters[key] = false;
  }
  return shownFields(new Settings(), preparation);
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

  it('ends the equipment with the app a brew came from, without any switch', () => {
    expect(
      keysOf([], 'equipment', facts({ method: false, has: () => true })),
    ).toEqual(['source']);
    expect(
      keysOf(allOn(), 'equipment', facts({ has: () => true })).at(-1),
    ).toBe('source');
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
    const fields = shownFields(settings, new Preparation());
    expect(fields.indexOf('brew_temperature')).toBeLessThan(
      fields.indexOf('grind_weight'),
    );
    expect(keysOf(fields, 'recipe')).toEqual([
      'grind_weight',
      'brew_temperature',
    ]);
  });

  it('never shows a field that is switched off', () => {
    const settings = new Settings();
    switchAll(settings.manage_parameters, false);
    const shown = brewDetailGroups(
      shownFields(settings, new Preparation()),
      facts({ graph: true, method: false }),
    ).flatMap((group) => group.keys);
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
    const fields = shownFields(new Settings(), preparation);
    expect(keysOf(fields, 'result')).toEqual([
      'tds',
      'flavors',
      'cupping',
      'cupping_note',
    ]);
    expect(ids(fields)).not.toContain('grind');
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
    expect(keysOf(allOn(['bean_type']), 'beans')).toEqual(['bean_type']);
  });

  it('leaves out the method that an older version has switched off, though a form has it', () => {
    const fields = allOn(['method_of_preparation']);
    expect(fields).toContain('method_of_preparation');
    expect(keysOf(fields, 'equipment', facts({ method: false }))).toEqual([
      'method_of_preparation_tool',
      'water',
      'vessel',
    ]);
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
    const without = (...off: BrewOrderField[]) => keysOf(allOn(off), 'recipe');
    expect(without('brew_quantity', 'brew_beverage_quantity')).not.toContain(
      'brew_ratio',
    );
    expect(without('grind_weight')).not.toContain('brew_ratio');
    expect(without('brew_quantity')).toContain('brew_ratio');
  });

  it('shows the graph only for a brew that has one', () => {
    expect(ids(allOn())).not.toContain('graph');
  });

  it('shows neither water nor its ratio for an espresso', () => {
    const fields = allOn([], PREPARATION_STYLE_TYPE.ESPRESSO);
    expect(keysOf(fields, 'recipe')).not.toContain('brew_quantity');
    expect(keysOf(fields, 'recipe')).toContain('brew_beverage_quantity');
  });
});
