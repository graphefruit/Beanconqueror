import { ScaleType } from '../../classes/devices/types';
import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { advance, useFakeClock } from '../../test-utils/fake-clock';
import { BARISTA_SERIES, BREW_FORM } from '../brew-modes';
import type { ReadingPath } from '../reading-path';
import { DEVICE_SILENCE_MS } from '../rules/deviceSilenceHint';
import { listenersOf, NOBODY, SayingScale } from './linked-scale';
import { PathByHand } from './path-by-hand';
import { steady, type RecorderByHand } from './recorder-by-hand';

const { ESPRESSO, POUR_OVER } = PREPARATION_STYLE_TYPE;

/**
 * What the filter takes over of a weight, and when a first drip is there, is in the specs of
 * these rules; what follows from it for a whole brew, in those of whole brews.
 */
describe('The scale of a brew', () => {
  useFakeClock();

  let hand: PathByHand;
  let brew: RecorderByHand;
  let path: ReadingPath;

  const begin = (cells?: { twoCells?: boolean }) => {
    hand = new PathByHand(cells);
    ({ brew, path } = hand);
  };

  beforeEach(() => {
    begin();
    hand.connect({ scale: true });
  });

  // The fake clock fails a test that leaves something waiting.
  afterEach(() => path.dispose());

  /** The scale is read as from the start of a brew on. */
  const read = () => {
    path.hold();
    path.recordScale();
  };
  const recorded = () =>
    brew.recorder.flow.weight.map(({ actual_weight }) => actual_weight);
  const followed = () => hand.heardOf('follow').map(([grams]) => grams);
  const amounts = () => hand.heardOf('amount');

  describe('hands each weight', () => {
    it('to the stops before it is recorded, then to the brew and to a view at last', () => {
      const turn: string[] = [];
      spyOn(hand.heard, 'push').and.callFake(([kind]) =>
        turn.push(`${kind as string} with ${recorded().length}`),
      );
      path.changes$.subscribe(({ counted }) =>
        turn.push(`${counted} shown with ${recorded().length}`),
      );
      read();
      hand.weigh(900, 0, 1);

      expect(turn).toEqual([
        'holdIfNone with 0',
        'follow with 0',
        '0 shown with 1',
        'follow with 1',
        'amount with 2',
        'firstDrip with 2',
        '1 shown with 2',
      ]);
    });

    it('to the end of the brew after its first drip, but before a view', () => {
      read();
      // Its machine is done, and nothing more than a drip has come into the cup.
      hand.is.machineHasEnded = true;
      hand.weigh(0, ...Array.from({ length: 40 }, () => 0));
      expect(hand.heardOf('ends')).toEqual([]);

      hand.heard.length = 0;
      path.changes$.subscribe(({ weight }) => hand.heard.push([weight]));
      hand.weigh(4000, 0.5);
      expect(hand.heard).toEqual([
        ['follow', 0.5],
        ['amount', 'beverage', 0.5],
        ['firstDrip', undefined],
        ['ends', 'machineEnded'],
        [0.5],
      ]);
    });

    it('on once, however often it is read anew', () => {
      read();
      read();
      hand.weigh(0, 1, 2);
      expect(recorded()).toEqual([1, 2]);
      expect(hand.told.length).toBe(2);
    });

    it('to a view alone before the brew, and once the brew has let go of it', () => {
      path.showScale();
      hand.weigh(0, 250);
      expect(hand.told).toEqual([
        jasmine.objectContaining({ weight: 250, onScale: 250 }),
      ]);
      expect(recorded()).toEqual([]);

      read();
      path.stopRecording();
      hand.weigh(1000, 251);
      expect(hand.told.at(-1).weight).toBe(251);
      expect(recorded()).toEqual([]);
    });

    it('to a brew that runs also where a view begins with it only then', () => {
      read();
      path.showScale();
      hand.weigh(0, 1);
      expect(recorded()).toEqual([1]);
      expect(hand.heardOf('holdIfNone').length).toBe(1);
    });

    /** The brew is over with the next weight, and reads the scale no more. */
    const endWithNext = () =>
      (hand.stops.follow = () => {
        hand.is.records = false;
        path.leaveScale();
      });

    it('to a view also where the brew has ended with it and reads the scale no more', () => {
      read();
      hand.weigh(900, 0, 1);
      endWithNext();
      hand.weigh(1100, 1.2);
      expect(path.latest()).toEqual(
        jasmine.objectContaining({ weight: 1.2, counted: 1.2 }),
      );
      expect(hand.told.at(-1)).toEqual(path.latest());
      expect(listenersOf(hand.scale)).toEqual(NOBODY);

      hand.weigh(1200, 1.3);
      expect(hand.told.at(-1).weight).toBe(1.2);
    });

    for (const { what, grams, ms = 1200 } of [
      { what: 'its cup is lifted', grams: -84 },
      { what: 'the scale is tared', grams: 0 },
      // The first weight of a second can be the amount, but an empty scale has none.
      { what: 'the scale is tared as a second begins', grams: 0, ms: 2000 },
      { what: 'something is put on the scale', grams: 10 },
    ]) {
      it(`to no view where the brew has ended with it as ${what}: the coffee before stays there`, () => {
        read();
        hand.weigh(900, 0, 1, 1.2);
        const { length } = hand.told;
        endWithNext();
        hand.weigh(ms, grams);

        expect(hand.told.length).toBe(length);
        const { weight, flow } = path.latest();
        expect({ weight, flow }).toEqual({
          weight: 1.2,
          flow: hand.told.at(-1).flow,
        });
      });
    }

    it('to nobody once the brew is left, whoever asks for it then', () => {
      read();
      path.dispose();
      hand.weigh(0, 1);
      expect(listenersOf(hand.scale)).toEqual(NOBODY);
      expect(followed()).toEqual([]);
    });

    it('on to no recording beside a machine that weighs the brew itself, nor where none is there', () => {
      hand.connect({
        machine: PreparationDeviceType.METICULOUS,
        scale: true,
      });
      read();
      hand.weigh(0, 18);
      expect(hand.heard).toEqual([]);
      expect(recorded()).toEqual([]);
      expect(path.latest().onScale).toBe(18);
      path.leaveScale();

      hand.connect({ scale: true });
      hand.link.connect(null);
      read();
      expect(hand.heard).toEqual([]);
      hand.link.connect(hand.scale);
      expect(listenersOf(hand.scale)).toEqual(NOBODY);
    });
  });

  describe('of which the brew refuses a weight', () => {
    beforeEach(read);

    it('has its last one recorded again, beside what the scale says', () => {
      hand.weigh(2000, 10, 10.4, 30);

      expect(followed()).toEqual([10, 10.4, 10.4]);
      expect(recorded()).toEqual([10, 10.4, 10.4]);
      expect(brew.recorder.flow.weight.at(-1).not_mutated_weight).toBe(30);
      expect(brew.recorder.accepted.at(-1).reported).toBe(30);
      const { weight, counted } = path.latest();
      expect({ weight, counted }).toEqual({ weight: 30, counted: 10.4 });
    });

    it('takes less at once in the barista mode, but all of it in the first seconds of a shot', () => {
      const jump = [20, 20, 26] as const;
      hand.weigh(7000, ...jump);
      expect(recorded())
        .withContext('form')
        .toEqual([...jump]);

      brew.throwAway();
      Object.assign(hand.mode, BARISTA_SERIES);
      hand.weigh(7000, ...jump);
      expect(recorded()).withContext('second 7').toEqual([20, 20, 20]);

      brew.throwAway();
      hand.weigh(6000, 20, 20, 300);
      expect(recorded()).withContext('second 6').toEqual([20, 20, 300]);
    });

    it('goes by the kind of the scale, of which a Lunar tells more now and then', () => {
      hand.weigh(2000, 10, 10.1);
      hand.style = POUR_OVER;
      read();
      const lunar = new SayingScale('lunar', { type: ScaleType.LUNAR });
      hand.link.connect(lunar);
      lunar.weigh(6000);
      expect(recorded()).toEqual([10, 10.1, 10.1]);
    });

    it('goes by the method that the brew began with, as does its first drip, also once its scale is back', () => {
      hand.style = POUR_OVER;
      hand.weigh(2000, 10, 10.4, 30);
      expect(recorded()).toEqual([10, 10.4, 10.4]);
      expect(hand.heardOf('firstDrip').length).toBe(3);

      path.leaveScale();
      path.recordScale();
      hand.weigh(3000, 30);
      expect(recorded()).toEqual([10, 10.4, 10.4, 10.4]);
    });

    it('has no first drip in a filter brew, also once an espresso is chosen, nor its flow', () => {
      hand.style = POUR_OVER;
      read();
      hand.style = ESPRESSO;
      // Of an espresso the same weight four times is still a flow.
      hand.weigh(2000, 10, 10, 10, 10, 10, 10, 10.3);
      hand.weigh(3000, 10.3);

      expect(hand.heardOf('firstDrip')).toEqual([]);
      expect(brew.recorder.flow.waterFlow.at(-1)?.value).toBe(0);
    });

    it('smooths what comes after an empty scale from 0 g', () => {
      hand.weigh(2000, 8, 0, 1);
      expect(
        brew.recorder.flow.weight.map(
          ({ actual_smoothed_weight }) => actual_smoothed_weight,
        ),
      ).toEqual([2.4, 0, 0.3]);
    });
  });

  describe('that the user has the brew ignore', () => {
    beforeEach(() => {
      read();
      hand.is.ignored = true;
    });

    it('has the last weight recorded again, beside the one of the scale', () => {
      hand.is.ignored = false;
      hand.weigh(2000, 19, 20);
      const [, last] = brew.recorder.flow.weight;
      hand.is.ignored = true;
      hand.weigh(2200, 50);

      // The stops ask for themselves whether it is ignored.
      expect(followed()).toEqual([19, 20, 50]);
      expect(brew.recorder.flow.weight.at(-1)).toEqual({
        ...last,
        timestamp: jasmine.any(String),
        brew_time: '2.2',
        not_mutated_weight: 50,
      });
      expect(brew.recorder.accepted.at(-1).reported).toBe(50);
      expect(path.latest().weight).toBe(50);
    });

    it('has none recorded before there was one', () => {
      hand.weigh(0, 50);
      expect(recorded()).toEqual([]);
      expect(path.latest().weight).toBe(50);
    });
  });

  describe('tells the brew its amount', () => {
    it('once a second, as the beverage of an espresso and the water of every other brew', () => {
      read();
      hand.weigh(0, ...Array.from({ length: 21 }, (_, i) => i / 10));
      expect(amounts()).toEqual([
        ['beverage', 1],
        ['beverage', 2],
      ]);

      hand.heard.length = 0;
      hand.connect({ scale: true, espresso: false });
      hand.weigh(2100, ...Array.from({ length: 10 }, (_, i) => 3 + i));
      expect(amounts()).toEqual([['water', 12]]);
    });

    it('with what the running second has added once no more weights come, and that once', () => {
      read();
      hand.weigh(900, 0, 1, 1.2, 1.4);
      expect(amounts()).toEqual([['beverage', 1]]);

      path.takeLastAmount();
      path.takeLastAmount();
      expect(amounts()).toEqual([
        ['beverage', 1],
        ['beverage', 1.4],
      ]);
    });

    it('so also where the brew has stopped with this very weight, before it was recorded', () => {
      read();
      hand.weigh(900, 0, 1);
      hand.is.records = false;
      hand.weigh(1100, 1.2);
      expect(amounts()).toEqual([
        ['beverage', 1],
        ['beverage', 1.2],
      ]);
    });
  });

  describe('finds the first drip', () => {
    beforeEach(read);
    const drips = () => hand.heardOf('firstDrip').length;

    it('with the weight that the settings say, but not in the wait for the machine', () => {
      hand.is.awaitsShot = true;
      hand.weigh(2000, 0.4, 0.6);
      expect(drips()).toBe(0);

      hand.is.awaitsShot = false;
      hand.weigh(2200, 0.4);
      expect(drips()).toBe(0);
      hand.weigh(2300, 0.5);
      expect(drips()).toBe(1);
    });

    it('neither in the barista mode nor where the brew wants none', () => {
      Object.assign(hand.mode, BARISTA_SERIES);
      hand.weigh(7000, 3);
      Object.assign(hand.mode, BREW_FORM);
      hand.is.wantsFirstDrip = false;
      hand.weigh(7100, 3.1);
      expect(drips()).toBe(0);
    });
  });

  describe('with two cells', () => {
    beforeEach(() => {
      begin({ twoCells: true });
      hand.style = POUR_OVER;
      hand.connect({ scale: true, twoWeights: true, espresso: false });
    });

    const second = (secondCell: number) => {
      hand.scale.put({ secondCell });
      hand.scale.report();
    };
    const recordedSecond = () =>
      brew.recorder.flow.weightSecond.map(({ actual_weight }) => actual_weight);

    it('has the coffee of a filter brew on the second one, each weight as it is told', () => {
      read();
      second(300);
      second(0);

      expect(recordedSecond()).toEqual([300, 0]);
      expect(amounts()).toEqual([
        ['beverage', 300],
        ['beverage', 0],
      ]);
      const { secondWeight } = path.latest();
      expect(secondWeight).toBe(0);
    });

    it('has its last weight recorded again while the brew ignores it, and none before there was one', () => {
      hand.is.ignored = true;
      read();
      second(120);
      expect(recordedSecond()).toEqual([]);

      hand.is.ignored = false;
      second(120);
      hand.is.ignored = true;
      second(300);
      expect(recordedSecond()).toEqual([120, 120]);
      expect(brew.recorder.flow.weightSecond.at(-1).not_mutated_weight).toBe(
        300,
      );
    });

    it('records nothing of the second one for an espresso', () => {
      hand.connect({ scale: true, twoWeights: true });
      read();
      second(12);
      expect(recordedSecond()).toEqual([]);
      expect(amounts()).toEqual([]);
    });
  });

  it('that is none, as in a browser, has the weight taken as it is, and a view shows 0 g', () => {
    path.madeUpWeight({ actual: 300 });
    path.madeUpWeight(steady(700));

    expect(recorded()).toEqual([300, 700]);
    expect(followed()).toEqual([]);
    expect(hand.told.map(({ weight }) => weight)).toEqual([0, 0]);
  });

  describe('that sends nothing', () => {
    const hints = () => hand.heardOf('silent');

    it('is told of after five seconds, by its name, with a hint that its first weight takes back', async () => {
      hand.is.runs = false;
      path.showScale();
      await advance(DEVICE_SILENCE_MS);

      const hint = 'DEVICE_SILENCE_HINT.SCALE';
      expect(hints()).toEqual([[hint, hand.scale.device_name]]);
      expect(path.silenceHint()).toBe(hint);

      hand.weigh(0, 3);
      expect(path.silenceHint()).toBeNull();
      expect(hints().length).toBe(1);
    });

    for (const { gone, what } of [
      { gone: false, what: '' },
      {
        gone: true,
        what: ', also when it is gone by then and the app has not noticed',
      },
    ]) {
      it(`has a hint of its own where it sends only what changes${what}`, async () => {
        hand.is.runs = false;
        hand.link.connect(
          new SayingScale('futula', { type: ScaleType.FUTULA }),
        );
        path.showScale();
        if (gone) {
          hand.link.goUnnoticed();
        }
        await advance(DEVICE_SILENCE_MS);
        expect(path.silenceHint()).toBe('DEVICE_SILENCE_HINT.SCALE_ON_CHANGE');
      });
    }

    it('is not told of when it sends a weight in time, or is read no more', async () => {
      hand.is.runs = false;
      path.showScale();
      hand.weigh(0, 0);
      await advance(DEVICE_SILENCE_MS);
      path.showScale();
      path.leaveScale();
      await advance(DEVICE_SILENCE_MS);

      expect(hints()).toEqual([]);
      expect(path.silenceHint()).toBeNull();
    });

    it('is told of once although it is read anew by then, and takes its hint along', async () => {
      hand.is.runs = false;
      path.showScale();
      await advance(DEVICE_SILENCE_MS - 1000);
      path.showScale();
      await advance(DEVICE_SILENCE_MS);
      expect(hints().length).toBe(1);

      path.leaveScale();
      expect(path.silenceHint()).toBeNull();
    });

    it('does not disturb a brew that runs, unless it came back into it', async () => {
      path.showScale();
      await advance(DEVICE_SILENCE_MS);
      expect(hints()).toEqual([]);

      hand.link.link.holdForRecording();
      hand.link.connect(null);
      hand.link.connect(hand.scale);
      path.showScale();
      await advance(DEVICE_SILENCE_MS);
      expect(hints()).toEqual([
        ['DEVICE_SILENCE_HINT.SCALE', hand.scale.device_name],
      ]);
    });

    it('leaves no gap in a brew that its machine weighs, though it came back into it', async () => {
      hand.connect({ machine: PreparationDeviceType.METICULOUS, scale: true });
      hand.link.link.holdForRecording();
      hand.link.connect(null);
      hand.link.connect(hand.scale);
      path.showScale();
      await advance(DEVICE_SILENCE_MS);
      expect(hints()).toEqual([]);
    });
  });
});
