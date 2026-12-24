import { computed, signal } from '@angular/core';

import type { BrewReading } from '../brew-session';
import { ReadingPath } from '../reading-path';
import type { Suppliers } from '../rules/measure-sources';
import { ESPRESSO, RecorderByHand, steady } from './recorder-by-hand';

const NOBODY: Suppliers = {
  weight: null,
  secondWeight: null,
  pressure: null,
  temperature: null,
  water: null,
};

/** What whole brews tell, and when, is in brew-readings.characterization.spec.ts. */
describe('What is measured of a brew', () => {
  let brew: RecorderByHand;
  /** Who measures now and is in reach. */
  let suppliers: ReturnType<typeof signal<Suppliers>>;
  let scale: { weighs: boolean; grams: number };
  let isToCome: boolean;
  let path: ReadingPath;
  let told: BrewReading[];

  beforeEach(() => {
    brew = new RecorderByHand();
    suppliers = signal(NOBODY);
    scale = { weighs: false, grams: 0 };
    isToCome = false;
    path = new ReadingPath({
      seconds: () => brew.seconds,
      suppliers,
      shotIsToCome: () => isToCome,
      scale: { weighs: () => scale.weighs, weight: () => scale.grams },
      recorder: brew.recorder,
    });
    told = [];
    path.changes$.subscribe((reading) => told.push(reading));
  });

  const measuredBy = (devices: Partial<Suppliers>) =>
    suppliers.set({ ...NOBODY, ...devices });
  /** The brew takes a weight, and the scale shows another one. */
  const weigh = (taken: number, shown = taken) => {
    brew.recorder.weight(steady(taken), ESPRESSO, shown);
    path.take('scale', { weight: shown });
  };

  it('is nothing but the time before a device has told something', () => {
    measuredBy({ weight: 'scale', pressure: 'pressureSensor' });
    expect(path.latest()).toEqual({ seconds: 0 });
  });

  it('is told once for each reading of a device, with all that the others have told before', () => {
    measuredBy({ pressure: 'pressureSensor', temperature: 'thermometer' });
    brew.at(4200);
    path.take('pressureSensor', { pressure: 8.5 });
    path.take('thermometer', { temperature: 92.1 });
    path.take('pressureSensor', { pressure: 8.6 });

    expect(told).toEqual([
      { seconds: 4, pressure: 8.5 },
      { seconds: 4, pressure: 8.5, temperature: 92.1 },
      { seconds: 4, pressure: 8.6, temperature: 92.1 },
    ]);
    expect(path.latest()).toEqual(told.at(-1));
  });

  it('is told once also where a machine tells several values', () => {
    measuredBy({ pressure: 'machine', temperature: 'machine' });
    path.take('machine', { pressure: 9, temperature: 93 });

    expect(told).toEqual([{ seconds: 0, pressure: 9, temperature: 93 }]);
  });

  it('is told once in each second in which nobody tells anything', () => {
    for (const ms of [10, 990, 1000, 1010, 1990, 2000]) {
      brew.at(ms);
      path.ticked();
    }

    expect(told.map(({ seconds }) => seconds)).toEqual([1, 2]);
  });

  it('is told no second a second time that a reading has told already', () => {
    measuredBy({ pressure: 'machine' });
    brew.at(1000);
    path.take('machine', { pressure: 9 });
    path.ticked();

    expect(told.length).toBe(1);
  });

  describe('by whoever weighs it', () => {
    it('has the flow with the last weight and that of all of them, to two decimals', () => {
      measuredBy({ weight: 'scale' });
      brew.pour(0, 3, 0.1734);
      path.take('scale', { weight: 5 });

      const { flow, averageFlow } = path.latest();
      const last = brew.recorder.flow.realtimeFlow.at(-1).flow_value;
      expect(flow).toBe(Number(last.toFixed(2)));
      expect(flow).toBeGreaterThan(1);
      expect(averageFlow).toBe(Number(brew.recorder.averageFlow().toFixed(2)));
    });

    it('flows with 0 g/s before the first weight is recorded, also with the file of a first graph', () => {
      measuredBy({ weight: 'scale' });
      path.take('scale', { weight: 18 });
      expect(path.latest()).toEqual({
        seconds: 0,
        weight: 18,
        flow: 0,
        averageFlow: 0,
      });

      delete brew.recorder.flow.realtimeFlow;
      path.take('scale', { weight: 18 });
      expect(path.latest().flow).toBe(0);
    });

    it('keeps the flow that its weight came with until there is another one', () => {
      measuredBy({ weight: 'scale' });
      brew.pour(0, 2, 0.2);
      path.take('scale', { weight: 3.8 });
      const { flow } = path.latest();

      brew.weigh(2000, [3.8, 3.8, 3.8]);
      path.ticked();
      expect(path.latest().flow).withContext('nobody has told that').toBe(flow);
      path.take('scale', { weight: 3.8 });
      expect(path.latest().flow).toBeLessThan(flow);
    });

    it('is the weight of the machine where that weighs, whatever stands on the scale', () => {
      measuredBy({ weight: 'machine' });
      Object.assign(scale, { weighs: true, grams: 18.04 });
      path.take('scale', { weight: 18 });
      expect(path.latest()).toEqual({ seconds: 0, onScale: 18 });

      path.take('machine', { weight: 21.37 });
      const { weight, onScale } = path.latest();
      expect({ weight, onScale }).toEqual({ weight: 21.37, onScale: 18 });
    });

    it('has the second cell of a scale beside the first one', () => {
      measuredBy({ weight: 'scale', secondWeight: 'scale' });
      brew.recorder.secondWeight(steady(0));
      brew.at(1000);
      brew.recorder.secondWeight(steady(4));
      path.take('scale', { secondWeight: 4 });

      expect(path.latest()).toEqual({
        seconds: 1,
        secondWeight: 4,
        secondFlow: 4,
      });
    });
  });

  describe('as the brew counts it', () => {
    beforeEach(() => measuredBy({ weight: 'scale' }));

    it('is the last weight that the brew has taken', () => {
      weigh(12.1);
      weigh(12.4);
      expect(path.latest().counted).toBe(12.4);
    });

    it('stays while a weight is refused or ignored, as that of a lifted cup', () => {
      weigh(12.4);
      weigh(12.4, -84);

      const { weight, counted } = path.latest();
      expect({ weight, counted }).toEqual({ weight: -84, counted: 12.4 });
    });

    it('is nothing before the start, whatever stands on the scale', () => {
      path.take('scale', { weight: 250 });
      expect(path.latest().weight).toBe(250);
      expect('counted' in path.latest()).toBeFalse();
    });

    it('is nothing while the shot is still to come', () => {
      isToCome = true;
      weigh(84);
      expect('counted' in path.latest()).toBeFalse();

      isToCome = false;
      expect(path.latest().counted).toBe(84);
    });

    it('is nothing while nobody weighs, and goes on once somebody does again', () => {
      weigh(12.4);
      measuredBy({});
      expect(path.latest()).toEqual({ seconds: 0 });

      measuredBy({ weight: 'scale' });
      expect(path.latest().counted).toBe(12.4);
    });

    it('is that of the machine where that weighs', () => {
      measuredBy({ weight: 'machine' });
      brew.recorder.weight(steady(20.37), ESPRESSO);
      expect(path.latest().counted).toBe(20.4);
    });
  });

  it('lacks what a machine has told that answers no more, though it is connected', () => {
    measuredBy({ pressure: 'machine', temperature: 'machine' });
    path.take('machine', { pressure: 9, temperature: 93 });
    path.lose('machine');
    expect(path.latest()).toEqual({ seconds: 0 });

    path.take('machine', { pressure: 8 });
    expect(path.latest()).toEqual({ seconds: 0, pressure: 8 });
  });

  describe('of a device that is gone', () => {
    beforeEach(() => {
      measuredBy({ weight: 'scale', pressure: 'pressureSensor' });
      path.take('pressureSensor', { pressure: 8.5 });
      weigh(12.4);
    });

    it('is left out at once', () => {
      measuredBy({ weight: 'scale' });
      const { pressure, weight } = path.latest();
      expect({ pressure, weight }).toEqual({
        pressure: undefined,
        weight: 12.4,
      });
    });

    for (const { when, notice } of [
      { when: 'the app has told so', notice: () => path.followDevices() },
      {
        when: 'a second has passed meanwhile',
        notice: () => {
          brew.at(1000);
          path.ticked();
        },
      },
    ]) {
      it(`is none any more when that is back, but only its next reading, once ${when}`, () => {
        measuredBy({ weight: 'scale' });
        notice();
        measuredBy({ weight: 'scale', pressure: 'pressureSensor' });
        expect(path.latest().pressure).toBeUndefined();

        path.take('pressureSensor', { pressure: 3 });
        expect(path.latest().pressure).toBe(3);
      });
    }
  });

  it('goes with its recording, but for what lies on the scale', () => {
    measuredBy({ weight: 'scale', pressure: 'pressureSensor' });
    path.take('pressureSensor', { pressure: 8.5 });
    weigh(12.4);
    brew.recorder.clear();
    path.forget();

    expect(path.latest()).toEqual({ seconds: 0, weight: 12.4 });
  });

  it('is told to nobody any more once the brew is left', () => {
    let isOver = false;
    path.changes$.subscribe({ complete: () => (isOver = true) });
    path.dispose();
    path.take('scale', { weight: 5 });

    expect(told).toEqual([]);
    expect(isOver).toBeTrue();
  });

  it('is no signal: whoever has asked for it once is not told again', () => {
    measuredBy({ pressure: 'machine' });
    let asked = 0;
    const view = computed(() => {
      asked++;
      return path.latest().pressure;
    });
    view();
    measuredBy({});
    path.take('machine', { pressure: 9 });
    view();

    expect(asked).toBe(1);
  });
});
