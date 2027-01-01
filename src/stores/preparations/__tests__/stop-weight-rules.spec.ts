import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { SanremoYOUMode } from '../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import {
  brewStopProgram,
  chosenStop,
  fixedStop,
  keepsFormStop,
  newBrewStop,
  programVolume,
  StartChoice,
  startStop,
  stopModes,
  stopOffKind,
  stopPrograms,
  stopStart,
  stopWeight,
  stopWeightParam,
  volumeTooSmall,
} from '../stop-weight-rules';
import { storedBrew } from './preparation-fixtures';

const SANREMO = PreparationDeviceType.SANREMO_YOU;

function sanremoBrew(
  uuid: string,
  at: number,
  bean: string,
  mode: SanremoYOUMode,
  stopAtWeight: number,
  preparation = 'p1',
): Record<string, unknown> {
  return storedBrew(uuid, at, {
    bean,
    method_of_preparation: preparation,
    // The measured weight must never become the start.
    brew_beverage_quantity: stopAtWeight + 1.7,
    preparationDeviceBrew: {
      type: SANREMO,
      params: { selectedMode: mode, stopAtWeight },
    },
  });
}

const P1 = SanremoYOUMode.PROFILE_P1_CONTROLLING;
const P2 = SanremoYOUMode.PROFILE_P2_CONTROLLING;

function choice(fields: Partial<StartChoice> = {}): StartChoice {
  return {
    start: 'bean',
    bean: 'daterra',
    preparation: 'p1',
    type: SANREMO,
    program: 'P1',
    ...fields,
  };
}

describe('stopModes and stopPrograms', () => {
  it('has the barista mode only on the Sanremo YOU', () => {
    expect(stopModes(SANREMO)).toEqual(['barista', 'brew']);
    expect(stopModes(PreparationDeviceType.MOVE2)).toEqual(['brew']);
    expect(stopModes(PreparationDeviceType.XENIA)).toEqual(['brew']);
    expect(stopModes(PreparationDeviceType.METICULOUS)).toEqual([]);
    expect(stopModes(PreparationDeviceType.NONE)).toEqual([]);
  });

  it('gives the Sanremo YOU its programs and the others one', () => {
    expect(stopPrograms(SANREMO)).toEqual(['P1', 'P2', 'P3', 'M']);
    expect(stopPrograms(PreparationDeviceType.MOVE2)).toEqual(['single']);
  });
});

describe('stopWeightParam and stopWeight', () => {
  it('keeps the fields of the barista mode and gives new brews their own', () => {
    expect(stopWeightParam('barista', 'P2')).toBe('stopAtWeightP2');
    expect(stopWeightParam('brew', 'P2')).toBe('brewStopAtWeightP2');
    expect(stopWeightParam('brew', 'single')).toBe('brewStopAtWeight');
  });

  it('reads anything but a weight as off', () => {
    const params = {
      stopAtWeightP1: 36,
      stopAtWeightP2: '40',
      stopAtWeightP3: -1,
      brewStopAtWeightP1: 38.5,
    };

    expect(stopWeight(params, 'barista', 'P1')).toBe(36);
    expect(stopWeight(params, 'barista', 'P2')).toBe(0);
    expect(stopWeight(params, 'barista', 'P3')).toBe(0);
    expect(stopWeight(params, 'barista', 'M')).toBe(0);
    expect(stopWeight(params, 'brew', 'P1')).toBe(38.5);
  });
});

describe('stopStart', () => {
  it('keeps what was chosen', () => {
    expect(stopStart({ stopWeightStart: 'fixed' })).toBe('fixed');
    expect(stopStart({ stopWeightStart: 'bean' })).toBe('bean');
    expect(stopStart({ stopWeightStart: 'general' })).toBe('general');
  });

  it('starts from the last brew, as before, when nothing was stored', () => {
    expect(stopStart({})).toBe('last');
    expect(stopStart({ stopWeightStart: 'whatever' })).toBe('last');
  });
});

describe('brewStopProgram', () => {
  it('reads the program of a Sanremo YOU from its mode', () => {
    expect(brewStopProgram(SANREMO, P1)).toBe('P1');
    expect(brewStopProgram(SANREMO, SanremoYOUMode.MANUAL_CONTROLLING)).toBe(
      'M',
    );
  });

  it('has none when the app does not stop the shot', () => {
    expect(brewStopProgram(SANREMO, SanremoYOUMode.LISTENING)).toBeUndefined();
    expect(
      brewStopProgram(SANREMO, SanremoYOUMode.SLOT_CONTROLLING),
    ).toBeUndefined();
    expect(
      brewStopProgram(PreparationDeviceType.METICULOUS, undefined),
    ).toBeUndefined();
  });

  it('gives Move 2 and Xenia their one program', () => {
    expect(brewStopProgram(PreparationDeviceType.MOVE2, undefined)).toBe(
      'single',
    );
    expect(brewStopProgram(PreparationDeviceType.XENIA, undefined)).toBe(
      'single',
    );
  });
});

describe('chosenStop and fixedStop', () => {
  it('reads the chosen weight of a brew, a Xenia from its script', () => {
    expect(chosenStop({ type: SANREMO, params: { stopAtWeight: 36 } })).toEqual(
      { weight: 36 },
    );
    expect(
      chosenStop({
        type: PreparationDeviceType.XENIA,
        params: {
          scriptAtWeightReachedNumber: 40,
          brew_by_weight_active: true,
        },
      }),
    ).toEqual({ weight: 40, brewByWeight: true });
    expect(chosenStop({ type: SANREMO, params: null })).toEqual({ weight: 0 });
  });

  it('reads the fixed value of a program for new brews', () => {
    expect(fixedStop({ brewStopAtWeightP2: 40 }, SANREMO, 'P2')).toEqual({
      weight: 40,
    });
    expect(
      fixedStop(
        { brewStopAtWeight: 36, brewByWeightActive: true },
        PreparationDeviceType.XENIA,
        'single',
      ),
    ).toEqual({ weight: 36, brewByWeight: true });
  });
});

describe('startStop', () => {
  const fixed = { weight: 36 };
  const brews = [
    sanremoBrew('b1', 100, 'daterra', P1, 38),
    sanremoBrew('b2', 300, 'kenia', P1, 40),
    sanremoBrew('b3', 200, 'daterra', P1, 37),
    sanremoBrew('b4', 400, 'daterra', P2, 45),
    sanremoBrew('b5', 500, 'daterra', P1, 50, 'p2'),
  ];

  it('takes the fixed value when chosen', () => {
    expect(startStop(brews, choice({ start: 'fixed' }), fixed)).toEqual({
      weight: 36,
      from: 'fixed',
      brew: '',
    });
  });

  it('takes the weight chosen in the newest brew of the bean on this program', () => {
    expect(startStop(brews, choice(), fixed)).toEqual({
      weight: 37,
      from: 'bean',
      brew: 'b3',
    });
  });

  it('takes the newest brew on this program with any bean like last time', () => {
    expect(startStop(brews, choice({ start: 'last' }), fixed)).toEqual({
      weight: 40,
      from: 'last',
      brew: 'b2',
    });
  });

  it('falls back to the fixed value without a brew of the bean', () => {
    expect(startStop(brews, choice({ bean: 'brazil' }), fixed).from).toBe(
      'fixed',
    );
    expect(startStop(brews, choice({ bean: '' }), fixed)).toEqual({
      weight: 36,
      from: 'fixed',
      brew: '',
    });
    expect(startStop([], choice({ start: 'last' }), fixed).weight).toBe(36);
  });

  it('takes a stop that was off as off', () => {
    const off = [sanremoBrew('b9', 900, 'daterra', P1, 0)];

    expect(startStop(off, choice(), fixed)).toEqual({
      weight: 0,
      from: 'bean',
      brew: 'b9',
    });
  });

  it('reads no brew of another machine, a place or a damaged entry', () => {
    const others = [
      null,
      'text',
      storedBrew('x1', 999, {
        bean: 'daterra',
        preparationDeviceBrew: {
          type: PreparationDeviceType.MOVE2,
          params: { stopAtWeight: 30 },
        },
      }),
      sanremoBrew('x2', 998, 'daterra', SanremoYOUMode.SLOT_CONTROLLING, 31),
      storedBrew('x3', 997, { bean: 'daterra', preparationDeviceBrew: null }),
    ];

    expect(startStop(others, choice(), fixed).from).toBe('fixed');
  });

  it('keeps the first stored of two brews made at the same time', () => {
    const same = [
      sanremoBrew('first', 100, 'daterra', P1, 33),
      sanremoBrew('second', 100, 'daterra', P1, 34),
    ];

    expect(startStop(same, choice(), fixed).brew).toBe('first');
  });

  it('carries a Xenia its "Brew by weight" from the same brew', () => {
    const xenia = storedBrew('x', 100, {
      bean: 'daterra',
      preparationDeviceBrew: {
        type: PreparationDeviceType.XENIA,
        params: {
          scriptAtWeightReachedNumber: 42,
          brew_by_weight_active: true,
        },
      },
    });

    expect(
      startStop(
        [xenia],
        choice({ type: PreparationDeviceType.XENIA, program: 'single' }),
        { weight: 36, brewByWeight: false },
      ),
    ).toEqual({ weight: 42, brewByWeight: true, from: 'bean', brew: 'x' });
  });
});

describe('programVolume and volumeTooSmall', () => {
  const doses = { key1: 45, key2: 38, key3: 0, keyTea: 200 };

  it('reads the volume of programs 1 to 3; manual has none', () => {
    expect(programVolume(doses, 'P1')).toBe(45);
    expect(programVolume(doses, 'P2')).toBe(38);
    expect(programVolume(doses, 'P3')).toBeUndefined();
    expect(programVolume(doses, 'M')).toBeUndefined();
    expect(programVolume(null, 'P1')).toBeUndefined();
    expect(programVolume({ key1: '45' }, 'P1')).toBeUndefined();
  });

  it('warns when the volume is not above the weight', () => {
    expect(volumeTooSmall(38, 40)).toBeTrue();
    expect(volumeTooSmall(40, 40)).toBeTrue();
    expect(volumeTooSmall(45, 40)).toBeFalse();
    expect(volumeTooSmall(38, 0)).toBeFalse();
    expect(volumeTooSmall(undefined, 40)).toBeFalse();
  });
});

describe('keepsFormStop', () => {
  it('keeps the weight the form took for a machine connected before', () => {
    // "Like last time" never stored, no fixed value set: as the app did before.
    expect(keepsFormStop({}, 'P3')).toBeTrue();
    expect(keepsFormStop({}, 'single')).toBeTrue();
  });

  it('takes the fixed value once it was set, also 0 = off', () => {
    expect(keepsFormStop({ brewStopAtWeightP3: 0 }, 'P3')).toBeFalse();
    expect(keepsFormStop({ brewStopAtWeight: 33 }, 'single')).toBeFalse();
  });

  it('takes the fixed value when a start was chosen', () => {
    expect(keepsFormStop({ stopWeightStart: 'bean' }, 'P1')).toBeFalse();
    expect(keepsFormStop({ stopWeightStart: 'fixed' }, 'P1')).toBeFalse();
    expect(keepsFormStop({ stopWeightStart: 'last' }, 'P1')).toBeTrue();
  });
});

describe('newBrewStop', () => {
  const P1 = SanremoYOUMode.PROFILE_P1_CONTROLLING;
  const brews = [
    sanremoBrew('a', 1, 'kenya', P1, 38),
    sanremoBrew('b', 2, 'brazil', P1, 42),
  ];

  function stopFor(
    customParams: Record<string, unknown>,
    brew: { bean?: string; mode?: SanremoYOUMode; preparation?: string } = {},
  ) {
    return newBrewStop(
      {
        bean: brew.bean ?? 'kenya',
        preparation: brew.preparation ?? 'p1',
        machine: { type: SANREMO, params: { selectedMode: brew.mode ?? P1 } },
        customParams,
      },
      (preparation) => (preparation === 'p1' ? brews : []),
    );
  }

  it('starts by the machine page: per bean, like last time or fixed', () => {
    expect(stopFor({ stopWeightStart: 'bean' })).toEqual({
      weight: 38,
      from: 'bean',
      brew: 'a',
    });
    expect(stopFor({ stopWeightStart: 'last' })).toEqual({
      weight: 42,
      from: 'last',
      brew: 'b',
    });
    expect(
      stopFor({ stopWeightStart: 'fixed', brewStopAtWeightP1: 36 }),
    ).toEqual({ weight: 36, from: 'fixed', brew: '' });
  });

  it('keeps the stop the form took from the last brew when nothing says otherwise', () => {
    const P3 = SanremoYOUMode.PROFILE_P3_CONTROLLING;

    expect(stopFor({}, { mode: P3 })).toBe('form');
    expect(stopFor({ brewStopAtWeightP3: 0 }, { mode: P3 })).toEqual({
      weight: 0,
      from: 'fixed',
      brew: '',
    });
  });

  it('has none for a machine or a mode the app does not stop, nor without a preparation', () => {
    expect(stopFor({}, { mode: SanremoYOUMode.LISTENING })).toBeUndefined();
    expect(stopFor({}, { preparation: '' })).toBeUndefined();
    const other = (machine: object | undefined) =>
      newBrewStop(
        { bean: 'kenya', preparation: 'p1', machine, customParams: {} },
        () => brews,
      );
    expect(other(undefined)).toBeUndefined();
    expect(other({ type: PreparationDeviceType.METICULOUS })).toBeUndefined();
    expect(other({ type: PreparationDeviceType.MOVE2 })).toBeUndefined();
  });
});

describe('stopOffKind', () => {
  it('lets a Sanremo program run to its end, up to its volume when known', () => {
    expect(stopOffKind(SANREMO, 'P1', 45)).toBe('volume');
    expect(stopOffKind(SANREMO, 'P2', undefined)).toBe('program');
  });

  it('leaves the manual program and a Move 2 to be stopped by hand', () => {
    expect(stopOffKind(SANREMO, 'M', undefined)).toBe('hand');
    expect(stopOffKind(PreparationDeviceType.MOVE2, 'single', undefined)).toBe(
      'hand',
    );
  });

  it('lets a Xenia run its script as chosen', () => {
    expect(stopOffKind(PreparationDeviceType.XENIA, 'single', undefined)).toBe(
      'script',
    );
  });
});
