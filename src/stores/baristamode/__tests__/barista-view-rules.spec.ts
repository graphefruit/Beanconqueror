import {
  BrewFlow,
  IBrewRealtimeWaterFlow,
} from '../../../classes/brew/brewFlow';
import { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import { IBaristamodeBrew } from '../../../interfaces/brew/iBaristamodeBrew';
import { IConnectedPreparationDevice } from '../../../interfaces/preparationDevices/iConnectedPreparationDevice';
import { countedReads } from '../../../test-utils/counted-reads';
import { shotOf } from '../../../test-utils/stand-in-session';
import { stopEntries } from '../../preparations/machine-rules';
import { shotFields } from '../barista-shot-rules';
import {
  flowFigures,
  machineShots,
  programCells,
  shotRow,
} from '../barista-view-rules';
import { ingestShot } from '../baristamode-brew.store';

/** The start of a day in the time of the device, and of the one before it, in milliseconds. */
const TODAY = new Date(2026, 11, 14).getTime();
const YESTERDAY = new Date(2026, 11, 13).getTime();
const at = (hour: number, minute = 0, day = TODAY) =>
  day / 1000 + (hour * 60 + minute) * 60;

/** A shot of the first program that its weight has stopped at 36 g, as the store hands it out. */
function stored(
  uuid: string,
  unix_timestamp: number,
  different: Partial<Record<keyof IBaristamodeBrew, unknown>> = {},
): IBaristamodeBrew {
  return ingestShot(
    JSON.stringify({
      config: { uuid, unix_timestamp },
      method_of_preparation: 'machine',
      pressure_profile: 'P1',
      brew_time: 28,
      brew_beverage_quantity: 36.4,
      desired_beverage_quantity: 36,
      stopped_by_weight: true,
      ...different,
    }),
  );
}

const machine = (
  customParams: Record<string, unknown> = {},
): IConnectedPreparationDevice => ({
  type: PreparationDeviceType.SANREMO_YOU,
  url: 'http://machine',
  bluetoothId: '',
  bluetoothName: '',
  customParams,
});

describe('A shot in its row', () => {
  it('has its time, its program, its weight and how far that is from the target', () => {
    expect(shotRow(stored('a', at(8, 12)))).toEqual({
      uuid: 'a',
      at: at(8, 12),
      program: 'P1',
      grams: 36.4,
      miss: 0.4,
      seconds: 28,
    });
  });

  for (const { name, different, grams, miss } of [
    {
      name: 'below its target',
      different: { brew_beverage_quantity: 35.8 },
      grams: 35.8,
      miss: -0.2,
    },
    {
      name: 'at its target',
      different: { brew_beverage_quantity: 36 },
      grams: 36,
      miss: 0,
    },
    {
      name: 'without a target',
      different: { desired_beverage_quantity: 0 },
      grams: 36.4,
      miss: undefined,
    },
    {
      name: 'that nobody has weighed',
      different: { brew_beverage_quantity: 0 },
      grams: undefined,
      miss: undefined,
    },
    {
      name: 'whose numbers an older version has stored as text',
      different: {
        brew_beverage_quantity: '36,4',
        desired_beverage_quantity: '36,0',
      },
      grams: 36.4,
      miss: 0.4,
    },
  ]) {
    it(`has the weight of one ${name}`, () => {
      const row = shotRow(stored('a', at(8), different));
      expect([row.grams, row.miss]).toEqual([grams, miss]);
    });
  }

  it('is there also of a shot that could not be stored', () => {
    const shot = shotOf({
      measured: { time: { seconds: 28, milliseconds: 0 }, beverage: 36.4 },
      program: 'P1',
      target: { grams: 36, by: 'machine' },
    });
    const fields = shotFields(shot, {
      preparation: 'machine',
      water: 41,
      away: [],
    });
    const config = { uuid: '', unix_timestamp: at(8, 12) };
    expect(shotRow({ ...fields, config })).toEqual({
      ...shotRow(stored('a', at(8, 12))),
      uuid: '',
    });
  });

  it('has no program where the machine has named none', () => {
    for (const pressure_profile of ['', null]) {
      expect(shotRow(stored('a', at(8), { pressure_profile })).program).toBe(
        '',
      );
    }
  });
});

describe('The shots of a machine', () => {
  const shots = [
    stored('early', at(0)),
    stored('last night', at(23, 59, YESTERDAY)),
    stored('late', at(9, 41)),
    stored('of another machine', at(9), { method_of_preparation: 'other' }),
    stored('second', at(7, 58), {
      pressure_profile: 'P2',
      desired_beverage_quantity: 40,
      brew_beverage_quantity: 40.3,
    }),
  ];

  it('are those of today that it has pulled, the newest first', () => {
    const { today } = machineShots(shots, 'machine', TODAY);
    expect(today.map(({ uuid }) => uuid)).toEqual(['late', 'second', 'early']);
  });

  it('are none on a day without one, nor of a machine that has pulled none', () => {
    const tomorrow = new Date(2026, 11, 15).getTime();
    expect(machineShots(shots, 'machine', tomorrow).today).toEqual([]);
    expect(machineShots(shots, 'none', TODAY)).toEqual({
      today: [],
      lastHits: new Map(),
      lagShots: [],
    });
  });

  it('are walked through once, however much is asked of them', () => {
    const { list, reads } = countedReads(shots);
    programCells(machine(), machineShots(list, 'machine', TODAY));
    expect(reads()).toBe(shots.length);
  });

  it('show without one that has lost its time, which can be the last of none', () => {
    const damaged = stored('damaged', 0, { config: null });
    const { today, lastHits } = machineShots([damaged], 'machine', TODAY);
    expect([today, lastHits.size]).toEqual([[], 0]);
  });
});

describe('The programs of a machine', () => {
  const cellsOf = (
    shots: readonly IBaristamodeBrew[],
    params: Record<string, unknown> = {},
  ) => programCells(machine(params), machineShots(shots, 'machine', TODAY));

  it('are the four of the machine, with the weights they stop at', () => {
    const cells = cellsOf([], {
      stopAtWeightP1: 36,
      stopAtWeightP3: 32.5,
      // That of a new brew in the form, which is another one.
      brewStopAtWeightM: 20,
    });
    expect(cells.map(({ stop }) => [stop.program, stop.weight])).toEqual([
      ['P1', 36],
      ['P2', 0],
      ['P3', 32.5],
      ['M', 0],
    ]);
  });

  it('stand as the page of the machine has them', () => {
    const params = {
      stopAtWeightP1: 36,
      residualLagTimeP1: 0.8,
      residualLagTimeP1SetAt: at(8),
      residualLagTimeP2: 1.1,
    };
    const shots = [
      stored('before that', at(7)),
      stored('a', at(8, 12)),
      stored('b', at(8, 30), { brew_beverage_quantity: 35.9 }),
      stored('c', at(9), { pressure_profile: 'P2' }),
      stored('by hand', at(9, 5), { stopped_by_weight: false }),
      stored('elsewhere', at(9, 10), { method_of_preparation: 'other' }),
    ];
    expect(cellsOf(shots, params).map(({ stop }) => stop)).toEqual(
      stopEntries(machine(params), shots, 'machine').filter(
        ({ mode }) => mode === 'barista',
      ),
    );
  });

  describe('say of the last shot', () => {
    const lastHit = (shots: readonly IBaristamodeBrew[]) =>
      cellsOf(shots)[0].lastHit;

    it('how it hit the target it had', () => {
      expect(
        lastHit([
          stored('a', at(8), { brew_beverage_quantity: 35 }),
          stored('b', at(9)),
        ]),
      ).toEqual({ miss: 0.4, at: at(9), isOfToday: true });
    });

    it('that it was not today', () => {
      expect(lastHit([stored('a', at(18, 5, YESTERDAY))])).toEqual({
        miss: 0.4,
        at: at(18, 5, YESTERDAY),
        isOfToday: false,
      });
    });

    it('the same whatever the order they are stored in', () => {
      const [a, b] = [
        stored('a', at(9)),
        stored('b', at(8), { brew_beverage_quantity: 35 }),
      ];
      expect(lastHit([a, b])).toEqual(lastHit([b, a]));
      expect(lastHit([a, b])?.miss).toBe(0.4);
    });

    it('nothing of one that somebody has ended by hand, whose row does', () => {
      const byHand = stored('a', at(9), {
        brew_beverage_quantity: 24,
        stopped_by_weight: false,
      });
      expect(lastHit([stored('b', at(8)), byHand])).toEqual({
        miss: 0.4,
        at: at(8),
        isOfToday: true,
      });
      expect(shotRow(byHand).miss).toBe(-12);
    });

    it('nothing of one whose end an older version has not noted', () => {
      const older = stored('a', at(9), { stopped_by_weight: undefined });
      expect(lastHit([older])).toBeUndefined();
    });

    it('nothing of one that nobody has weighed, nor of one without a target', () => {
      expect(
        lastHit([
          stored('weighed', at(7)),
          stored('not weighed', at(8), { brew_beverage_quantity: 0 }),
          stored('without a target', at(9), { desired_beverage_quantity: 0 }),
        ]),
      ).toEqual({ miss: 0.4, at: at(7), isOfToday: true });
    });

    it('of each program alone, and nothing before there was one', () => {
      const cells = cellsOf([
        stored('a', at(8)),
        stored('b', at(9), {
          pressure_profile: 'P3',
          brew_beverage_quantity: 35.9,
        }),
      ]);
      expect(cells.map(({ lastHit: hit }) => hit?.miss)).toEqual([
        0.4,
        undefined,
        -0.1,
        undefined,
      ]);
    });
  });

  it('say how their lags do: still learning, settled and varying', () => {
    const pulled = (program: string, weights: readonly number[]) =>
      weights.map((brew_beverage_quantity, i) =>
        stored(`${program} ${i}`, at(8, i), {
          pressure_profile: program,
          brew_beverage_quantity,
        }),
      );
    const cells = cellsOf([
      ...pulled('P1', [36.4, 35.8, 36.1, 36.3, 36]),
      ...pulled('P2', [36.9, 36.5]),
      ...pulled('P3', [36.2, 35.1, 37.1]),
    ]);
    expect(
      cells.map(({ stop }) => [stop.lag.summary.state, stop.lag.summary.shots]),
    ).toEqual([
      ['settled', 5],
      ['learning', 2],
      ['unstable', 3],
      ['learning', 0],
    ]);
  });
});

describe('How a whole shot has flowed', () => {
  const flow = new BrewFlow();
  flow.realtimeFlow = [0, 1.4, 2.1, 1.7].map(
    (flow_value) => ({ flow_value }) as IBrewRealtimeWaterFlow,
  );

  it('is its average and its peak', () => {
    expect(flowFigures(shotOf({ averageFlow: 1.6, flow }), [])).toEqual({
      average: 1.6,
      peak: 2.1,
    });
  });

  it('is not known where the scale was gone by the end, or nothing flowed onto one', () => {
    expect(
      flowFigures(shotOf({ averageFlow: 1.6, flow }), ['scale']),
    ).toBeUndefined();
    expect(flowFigures(shotOf(), [])).toBeUndefined();
  });

  it('is known where only the machine was gone by then', () => {
    expect(
      flowFigures(shotOf({ averageFlow: 1.6, flow }), ['machine']),
    ).toBeDefined();
  });
});
