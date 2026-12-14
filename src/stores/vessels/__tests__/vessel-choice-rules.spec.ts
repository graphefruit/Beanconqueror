import { EquipmentUsage } from '../../brews/brew-usage.store';
import {
  beverageFromScale,
  prefillsVessel,
  recentVesselUuids,
  vesselChoices,
  vesselChoicesMatching,
  vesselOfMethod,
  vesselsInListOrder,
} from '../vessel-choice-rules';

const vessel = (
  name: string,
  sort_index = 0,
  finished = false,
  uuid = name,
) => ({ name, sort_index, finished, weight: 0, config: { uuid } });

const brew = (vesselUuid: unknown, at: unknown) => ({
  vessel: vesselUuid,
  config: { unix_timestamp: at },
});

const used = (brews: number, at: number): EquipmentUsage => ({
  brews,
  grindWeight: 0,
  quantity: 0,
  beans: new Set(),
  lastBrew: { config: { unix_timestamp: at } },
  speedUsed: false,
  timerUsed: false,
});

const byName = { sort: 'name', reversed: false } as const;

describe('recentVesselUuids', () => {
  it('lists each vessel once, the one used last first', () => {
    expect(
      recentVesselUuids([
        brew('carafe', 10),
        brew('mug', 30),
        brew('carafe', 40),
        brew('', 50),
        brew('cup', 20),
        null,
      ]),
    ).toEqual(['carafe', 'mug', 'cup']);
  });

  it('counts a brew without a time as the oldest', () => {
    expect(
      recentVesselUuids([{ vessel: 'old' }, brew('mug', 1), brew(7, 2)]),
    ).toEqual(['mug', 'old']);
  });
});

describe('vesselsInListOrder', () => {
  const vessels = [
    vessel('Mug', 0),
    vessel('Carafe', 2),
    vessel('Jug', 1, true),
    vessel('Cup', 1),
  ];
  const usage = new Map([
    ['Mug', used(1, 300)],
    ['Carafe', used(5, 100)],
  ]);

  it('keeps the sort of the list, without the archived vessels', () => {
    const names = (order: Parameters<typeof vesselsInListOrder>[2]) =>
      vesselsInListOrder(vessels, usage, order).map((one) => one.name);

    expect(names(byName)).toEqual(['Carafe', 'Cup', 'Mug']);
    expect(names({ sort: 'name', reversed: true })).toEqual([
      'Mug',
      'Cup',
      'Carafe',
    ]);
    expect(names({ sort: 'own', reversed: false })).toEqual([
      'Mug',
      'Cup',
      'Carafe',
    ]);
    expect(names({ sort: 'brews', reversed: false })).toEqual([
      'Carafe',
      'Mug',
      'Cup',
    ]);
    expect(names({ sort: 'lastUsed', reversed: false })).toEqual([
      'Mug',
      'Carafe',
      'Cup',
    ]);
  });
});

describe('vesselChoices', () => {
  const vessels = [
    vessel('Carafe'),
    vessel('Cup'),
    vessel('Jug', 0, true),
    vessel('Kettle'),
    vessel('Mug'),
    vessel('Pot'),
  ];

  it('offers up to three current vessels of the method and the others under All', () => {
    const choices = vesselChoices(
      vessels,
      ['Jug', 'Mug', 'gone', 'Carafe', 'Pot', 'Kettle'],
      'Mug',
      new Map(),
      byName,
    );

    expect(choices.recent.map((one) => one.name)).toEqual([
      'Mug',
      'Carafe',
      'Pot',
    ]);
    expect(choices.all.map((one) => one.name)).toEqual(['Cup', 'Kettle']);
  });

  it('keeps an archived vessel of the brew at the end of All', () => {
    const choices = vesselChoices(vessels, [], 'Jug', new Map(), byName);

    expect(choices.recent).toEqual([]);
    expect(choices.all.map((one) => one.name)).toEqual([
      'Carafe',
      'Cup',
      'Kettle',
      'Mug',
      'Pot',
      'Jug',
    ]);
  });
});

describe('vesselChoicesMatching', () => {
  const choices = {
    recent: [vessel('Hario jug')],
    all: [vessel('Glass carafe'), vessel('Espresso cup'), vessel('Jug, old')],
  };

  it('keeps the sections without a search', () => {
    expect(vesselChoicesMatching(choices, '  ')).toBe(choices);
  });

  it('lists the vessels whose name has a word starting so, under "All"', () => {
    expect(vesselChoicesMatching(choices, 'jug')).toEqual({
      recent: [],
      all: [vessel('Hario jug'), vessel('Jug, old')],
    });
    expect(vesselChoicesMatching(choices, 'xyz')).toEqual({
      recent: [],
      all: [],
    });
  });
});

describe('vesselOfMethod', () => {
  const vessels = [vessel('Carafe'), vessel('Jug', 0, true)];

  it('takes the current vessel used last with the method', () => {
    expect(vesselOfMethod(['gone', 'Jug', 'Carafe'], vessels)).toBe('Carafe');
  });

  it('takes no vessel when the method has none that is current', () => {
    expect(vesselOfMethod(['Jug'], vessels)).toBe('');
    expect(vesselOfMethod([], vessels)).toBe('');
  });
});

describe('beverageFromScale', () => {
  it('subtracts the empty vessel', () => {
    expect(beverageFromScale(459.4, 238, false)).toEqual({
      quantity: 459.4 - 238,
      note: 'subtracted',
    });
  });

  it('does not subtract after the app tared the scale with a load', () => {
    expect(beverageFromScale(265, 238, true)).toEqual({
      quantity: 265,
      note: 'tared_start',
    });
  });

  it('does not subtract when the scale minus the vessel is 0 or less', () => {
    expect(beverageFromScale(221.4, 238, false)).toEqual({
      quantity: 221.4,
      note: 'tared',
    });
    expect(beverageFromScale(238, 238, false)).toEqual({
      quantity: 238,
      note: 'tared',
    });
  });

  it('never gives a quantity below 0', () => {
    expect(beverageFromScale(-3, 238, false).quantity).toBe(0);
    expect(beverageFromScale(-3, 238, true).quantity).toBe(0);
    expect(beverageFromScale(-3, 0, false)).toEqual({
      quantity: 0,
      note: undefined,
    });
  });

  it('takes the scale as it is without a vessel', () => {
    expect(beverageFromScale(221.4, 0, true)).toEqual({
      quantity: 221.4,
      note: undefined,
    });
  });
});

describe('prefillsVessel', () => {
  const fields = (setLast: boolean, vessel: boolean, inForm = true) => ({
    manage_parameters: { set_last_coffee_brew: setLast, vessel: inForm },
    default_last_coffee_parameters: { vessel },
  });

  it('follows the general prefill without fields of the method', () => {
    expect(prefillsVessel(undefined, fields(true, true))).toBeTrue();
    expect(prefillsVessel(undefined, fields(true, false))).toBeFalse();
    expect(prefillsVessel(undefined, fields(false, true))).toBeFalse();
    expect(
      prefillsVessel(
        { use_custom_parameters: false, ...fields(true, false) },
        fields(true, true),
      ),
    ).toBeTrue();
  });

  it('follows the prefill of a method with its own fields', () => {
    expect(
      prefillsVessel(
        { use_custom_parameters: true, ...fields(true, true) },
        fields(false, false),
      ),
    ).toBeTrue();
    expect(
      prefillsVessel(
        { use_custom_parameters: true, ...fields(true, false) },
        fields(true, true),
      ),
    ).toBeFalse();
    // Its own fields without prefill: the general prefill decides.
    expect(
      prefillsVessel(
        { use_custom_parameters: true, ...fields(false, true) },
        fields(true, false),
      ),
    ).toBeFalse();
  });

  it('takes no vessel while the vessel is out of the form', () => {
    expect(prefillsVessel(undefined, fields(true, true, false))).toBeFalse();
    // A method with its own fields brings its own form.
    expect(
      prefillsVessel(
        { use_custom_parameters: true, ...fields(false, true, false) },
        fields(true, true),
      ),
    ).toBeFalse();
    expect(
      prefillsVessel(
        { use_custom_parameters: true, ...fields(true, true) },
        fields(true, true, false),
      ),
    ).toBeTrue();
  });
});
