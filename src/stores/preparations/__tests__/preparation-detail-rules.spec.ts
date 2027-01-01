import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { Settings } from '../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { buildEquipmentUsage } from '../../brews/brew-usage.store';
import {
  connectsMachine,
  detailMachine,
  detailTools,
  lastSuccess,
  machineAsked,
  ownFieldSummary,
  preparationUsageFacts,
  showsNote,
  successFacts,
  usageParts,
} from '../preparation-detail-rules';
import { storedBrew, storedPreparation } from './preparation-fixtures';

const BREWS = [
  storedBrew('b1', 100, { rating: 3, grind_weight: 15, bean: 'kenia' }),
  storedBrew('b2', 300, { rating: 4.5, grind_weight: 15, bean: 'kenia' }),
  storedBrew('b3', 200, { rating: 5, grind_weight: 16, bean: 'brazil' }),
  storedBrew('b4', 400, { rating: 0, grind_weight: 15, bean: 'kenia' }),
];

describe('preparationUsageFacts', () => {
  it('sums up brews, beans, grams and the mean of the rated brews', () => {
    const usage = buildEquipmentUsage(BREWS, 'method_of_preparation').get('p1');

    expect(preparationUsageFacts(usage, BREWS)).toEqual({
      brews: 4,
      lastAt: 400,
      beans: 2,
      grams: 61,
      drunk: 0,
      meanRating: 4.2,
    });
  });

  it('has nothing to say for a method without brews', () => {
    expect(preparationUsageFacts(undefined, [])).toEqual({
      brews: 0,
      lastAt: undefined,
      beans: 0,
      grams: 0,
      drunk: 0,
      meanRating: undefined,
    });
  });
});

describe('lastSuccess', () => {
  it('is the newest brew rated from four of five stars on', () => {
    expect(lastSuccess(BREWS, 5)?.config).toEqual({
      uuid: 'b2',
      unix_timestamp: 300,
    });
  });

  it('scales the bar with the rating of the settings', () => {
    expect(lastSuccess(BREWS, 10)).toBeUndefined();
    expect(lastSuccess([storedBrew('x', 1, { rating: 8 })], 10)).toBeDefined();
    expect(lastSuccess([storedBrew('x', 1, { rating: 5.6 })], 7)).toBeDefined();
  });

  it('is none without a brew rated so', () => {
    expect(
      lastSuccess([storedBrew('x', 1, { rating: 3.9 }), 'damaged'], 5),
    ).toBeUndefined();
  });
});

describe('detailTools', () => {
  it('lists the current tools with their brews', () => {
    const preparation = storedPreparation('p1', {
      tools: [
        {
          name: 'Paper',
          archived: false,
          config: { uuid: 't1', unix_timestamp: 1 },
        },
        {
          name: 'Old',
          archived: true,
          config: { uuid: 't2', unix_timestamp: 1 },
        },
        {
          name: 'Melodrip',
          archived: false,
          config: { uuid: 't3', unix_timestamp: 1 },
        },
      ],
    });

    expect(detailTools(preparation, new Map([['t1', 1270]]))).toEqual([
      { uuid: 't1', name: 'Paper', brews: 1270 },
      { uuid: 't3', name: 'Melodrip', brews: 0 },
    ]);
  });
});

describe('showsNote and ownFieldSummary', () => {
  it('shows a note only with text', () => {
    expect(showsNote({ note: ' \n ' })).toBeFalse();
    expect(showsNote({ note: 'Rinse the paper' })).toBeTrue();
  });

  it('counts the own fields of the form as its page does, bean and method included', () => {
    const own = storedPreparation('p1', {
      use_custom_parameters: true,
      style_type: PREPARATION_STYLE_TYPE.POUR_OVER,
    });
    const template = storedPreparation('p2', { use_custom_parameters: false });
    const on = Object.entries(own.manage_parameters).filter(
      ([key, value]) => value && key !== 'set_last_coffee_brew',
    ).length;

    expect(ownFieldSummary(own, new Settings())?.inForm).toBe(on);
    expect(ownFieldSummary(template, new Settings())?.inForm).toBeUndefined();
  });

  it('does not count the water amount of an espresso, which its form does not show', () => {
    const espresso = storedPreparation('p1', {
      use_custom_parameters: true,
      style_type: PREPARATION_STYLE_TYPE.ESPRESSO,
    });
    const filter = storedPreparation('p2', {
      use_custom_parameters: true,
      style_type: PREPARATION_STYLE_TYPE.POUR_OVER,
    });

    expect(ownFieldSummary(espresso, new Settings())?.inForm).toBe(
      ownFieldSummary(filter, new Settings())?.inForm - 1,
    );
  });
});

describe('usageParts', () => {
  it('names brews, the last brew, beans, kilograms, litres and the mean rating', () => {
    expect(
      usageParts({
        brews: 412,
        lastAt: 400,
        beans: 23,
        grams: 6200,
        drunk: 41_234,
        meanRating: 4.2,
      }),
    ).toEqual([
      { kind: 'brews', value: 412 },
      { kind: 'last', value: 400 },
      { kind: 'beans', value: 23 },
      { kind: 'kg', value: 6.2 },
      { kind: 'litres', value: 41.2 },
      { kind: 'rating', value: 4.2 },
    ]);
  });

  it('leaves out kilograms and litres that round to 0.0', () => {
    expect(
      usageParts({
        brews: 1,
        lastAt: undefined,
        beans: 0,
        grams: 18,
        drunk: 49,
        meanRating: undefined,
      }),
    ).toEqual([{ kind: 'brews', value: 1 }]);
  });

  it('leaves out what is not known, and says "0 brews" alone', () => {
    expect(
      usageParts({
        brews: 2,
        lastAt: -1,
        beans: 0,
        grams: 0,
        drunk: 0,
        meanRating: undefined,
      }),
    ).toEqual([{ kind: 'brews', value: 2 }]);
    expect(
      usageParts({
        brews: 0,
        lastAt: undefined,
        beans: 0,
        grams: 0,
        drunk: 0,
        meanRating: undefined,
      }),
    ).toEqual([{ kind: 'brews', value: 0 }]);
  });
});

describe('successFacts', () => {
  it('takes dose, water, time, grind size and rating of the brew', () => {
    expect(
      successFacts(
        storedBrew('b1', 300, {
          bean: 'kenia',
          grind_weight: 15,
          brew_quantity: 250,
          brew_beverage_quantity: 230,
          brew_time: 165,
          grind_size: '24',
          rating: 4.5,
        }),
        false,
      ),
    ).toEqual({
      uuid: 'b1',
      at: 300,
      bean: 'kenia',
      dose: 15,
      water: 250,
      seconds: 165,
      grind: '24',
      mill: '',
      rating: 4.5,
    });
  });

  it('takes the beverage of an espresso, and of several beans the first', () => {
    const facts = successFacts(
      storedBrew('b2', 0, {
        bean: '',
        bean_parts: [{ bean: 'brazil' }, { bean: 'kenia' }],
        grind_weight: 18,
        brew_quantity: 0,
        brew_beverage_quantity: 36,
      }),
      true,
    );

    expect(facts.bean).toBe('brazil');
    expect(facts.water).toBe(36);
  });

  it('knows no water, and no time of a brew without them', () => {
    const facts = successFacts(
      storedBrew('b3', -5, { grind_weight: 15 }),
      false,
    );

    expect(facts.water).toBe(0);
    expect(facts.at).toBeUndefined();
    expect(facts.seconds).toBe(0);
    expect(facts.grind).toBe('');
    expect(facts.bean).toBeUndefined();
  });

  it('reads what older data keeps as text, and what is null or missing', () => {
    const facts = successFacts(
      storedBrew('b4', 300, {
        grind_weight: '15',
        brew_quantity: '250',
        brew_time: null,
        grind_size: 15,
        mill: 'm1',
        rating: '4',
      }),
      false,
    );

    expect(facts.dose).toBe(15);
    expect(facts.water).toBe(250);
    expect(facts.seconds).toBe(0);
    expect(facts.grind).toBe('15');
    expect(facts.mill).toBe('m1');
    expect(facts.rating).toBe(4);
  });
});

describe('connectsMachine', () => {
  it('offers to connect a machine type or an espresso method that has none', () => {
    expect(
      connectsMachine(
        storedPreparation('p1', { type: PREPARATION_TYPES.SANREMO_YOU }),
      ),
    ).toBeTrue();
    expect(
      connectsMachine(
        storedPreparation('p1', {
          type: PREPARATION_TYPES.PORTAFILTER,
          style_type: PREPARATION_STYLE_TYPE.ESPRESSO,
        }),
      ),
    ).toBeTrue();
  });

  it('offers nothing for a filter, an archived method or one with a machine', () => {
    expect(
      connectsMachine(
        storedPreparation('p1', {
          type: PREPARATION_TYPES.V60,
          style_type: PREPARATION_STYLE_TYPE.POUR_OVER,
        }),
      ),
    ).toBeFalse();
    expect(
      connectsMachine(
        storedPreparation('p1', {
          type: PREPARATION_TYPES.XENIA,
          finished: true,
        }),
      ),
    ).toBeFalse();
    expect(
      connectsMachine(
        storedPreparation('p1', {
          type: PREPARATION_TYPES.XENIA,
          connectedPreparationDevice: {
            type: PreparationDeviceType.XENIA,
            url: 'http://xenia',
            customParams: {},
          } as IPreparation['connectedPreparationDevice'],
        }),
      ),
    ).toBeFalse();
  });
});

describe('detailMachine', () => {
  const machine = (type: PreparationDeviceType, finished = false) =>
    storedPreparation('p1', {
      finished,
      connectedPreparationDevice: {
        type,
        url: 'http://machine',
        customParams: {},
      } as IPreparation['connectedPreparationDevice'],
    });

  it('is none without a connected machine', () => {
    expect(detailMachine(storedPreparation('p1'), 'checking')).toBeUndefined();
  });

  it('says the state of a machine that can be switched, and offers to switch it on in standby', () => {
    const sanremo = machine(PreparationDeviceType.SANREMO_YOU);

    expect(detailMachine(sanremo, 'off')).toEqual({
      type: PreparationDeviceType.SANREMO_YOU,
      bluetooth: false,
      state: 'standby',
      switchable: true,
      switchOn: true,
    });
    expect(detailMachine(sanremo, 'on')?.switchOn).toBeFalse();
    expect(detailMachine(sanremo, 'checking')?.switchable).toBeTrue();
    expect(detailMachine(sanremo, 'checking')?.state).toBeUndefined();
    expect(detailMachine(sanremo, 'offline')?.state).toBe('offline');
  });

  it('switches no archived machine, and names the way of the others', () => {
    expect(
      detailMachine(machine(PreparationDeviceType.SANREMO_YOU, true), 'off')
        ?.switchOn,
    ).toBeFalse();
    expect(
      detailMachine(machine(PreparationDeviceType.SANREMO_YOU, true), 'off')
        ?.switchable,
    ).toBeFalse();
    expect(detailMachine(machine(PreparationDeviceType.MOVE2), 'off')).toEqual({
      type: PreparationDeviceType.MOVE2,
      bluetooth: true,
      state: undefined,
      switchable: false,
      switchOn: false,
    });
  });
});

describe('machineAsked', () => {
  const sanremo = (url: string) =>
    storedPreparation('p1', {
      connectedPreparationDevice: {
        type: PreparationDeviceType.SANREMO_YOU,
        url,
        bluetoothId: '',
        bluetoothName: '',
        customParams: {},
      },
    });

  it('stays the same for another note, and changes with the method or its machine', () => {
    const asked = machineAsked(sanremo('http://a'));

    const noted: IPreparation = { ...sanremo('http://a'), note: 'new' };
    expect(machineAsked(noted)).toBe(asked);
    expect(machineAsked(sanremo('http://b'))).not.toBe(asked);
    expect(
      machineAsked({
        ...sanremo('http://a'),
        config: { ...sanremo('').config, uuid: 'p2' },
      }),
    ).not.toBe(asked);
    expect(machineAsked(storedPreparation('p1'))).not.toBe(asked);
  });
});
