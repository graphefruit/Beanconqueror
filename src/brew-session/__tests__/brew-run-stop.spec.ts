import type { BrewFlow } from '../../classes/brew/brewFlow';
import { SCALE_TIMER_COMMAND } from '../../classes/devices/bluetoothDevice';
import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import type { ISettings } from '../../interfaces/settings/iSettings';
import { advance, useFakeClock } from '../../test-utils/fake-clock';
import type { BrewEvent } from '../brew-session';
import { RecordedScale } from './recorded-devices';
import { SessionByHand } from './session-by-hand';

/**
 * How a brew stops and goes on: what counts, and who hears of it when. What its devices are told
 * and what is in its shot is in the specs of whole brews.
 */
describe('A brew session that stops its brew', () => {
  let hand: SessionByHand;
  let scale: RecordedScale;
  /** What happens, in turn, with the time that the brew has by then. */
  let happened: string[];
  let told: BrewEvent[];
  /** Bloom and first drip as the form has them. */
  let marks: number[];

  useFakeClock();

  beforeEach(() => open());

  afterEach(() => hand.run.dispose());

  function open(settings: Partial<ISettings> = {}): void {
    hand?.run.dispose();
    [happened, told, marks] = [[], [], []];
    hand = new SessionByHand({
      settings,
      marks: () => marks,
      clockSetBySession: () => note('the form takes the time'),
    });
    scale = new RecordedScale();
    hand.connect(scale);
    spyOn(scale, 'setTimer').and.callFake((command) => {
      note(`the scale gets ${command}`);
      return Promise.resolve();
    });
    hand.run.events$.subscribe((event) => {
      told.push(event);
      note(event.kind);
    });
  }

  function note(what: string): void {
    const { seconds, milliseconds } = hand.run.clock.now();
    happened.push(`${what}, ${seconds}.${milliseconds} s`);
  }

  /** It runs for that long. */
  async function brew(ms: number): Promise<void> {
    hand.run.progress.begins('button');
    hand.run.parts.readingPath.hold();
    hand.run.parts.readingPath.recordScale();
    hand.run.clock.start();
    await advance(ms);
    happened.length = 0;
  }

  const stops = () =>
    told
      .filter((event) => event.kind === 'stopped')
      .map(({ shot }) => shot.stoppedBy);

  it('stops it once, for what has ended it first, however often its end is reported', async () => {
    await brew(2000);

    hand.run.stop('button');
    // The machine reports its end after the tap, and goes on doing so.
    hand.run.stop('machineEnded');
    hand.run.stop('machineEnded');

    expect(stops()).toEqual(['button']);
    expect(
      happened.filter((what) => what.includes(SCALE_TIMER_COMMAND.STOP)).length,
    ).toBe(1);
  });

  it('has the time of that very moment before anybody hears of it, and a view hears of it last', async () => {
    open({ brew_milliseconds: true });
    await brew(2345);

    hand.run.stop('button');

    expect(happened).toEqual([
      `the scale gets ${SCALE_TIMER_COMMAND.STOP}, 2.345 s`,
      'the form takes the time, 2.345 s',
      'stopped, 2.345 s',
    ]);
  });

  it('has its time among what was measured, until it goes on', async () => {
    await brew(3000);
    expect(hand.run.measured()).toEqual({});

    hand.run.stop('button');
    expect(hand.run.measured()).toEqual({
      time: { seconds: 3, milliseconds: 0 },
    });

    hand.run.resume('button');
    expect(hand.run.measured()).toEqual({});
  });

  it('ends a brew that is to be saved and gives its shot, as that of one that is over', async () => {
    await brew(3000);

    const shot = hand.run.endForSaving();

    expect(shot).toEqual(
      jasmine.objectContaining({
        stoppedBy: 'saving',
        measured: { time: { seconds: 3, milliseconds: 0 } },
      }),
    );
    expect(stops()).toEqual(['saving']);
    expect(hand.run.endForSaving()).toEqual(shot);
    expect(stops().length).toBe(1);
  });

  describe('in a new form, whose machine stops at the weight of the plan,', () => {
    const driver = {
      getResidualLagTime: () => 0,
      isConnected: () => true,
      getPressure: () => undefined,
      stopShot: () => Promise.resolve(),
    };
    const stopAt = (stopAtWeight: number) =>
      hand.connectMachine({
        type: PreparationDeviceType.MOVE2,
        connected: true,
        driver,
        params: { stopAtWeight },
      });
    const weigh = async (...weights: number[]) => {
      for (const grams of weights) {
        scale.put({ brew: grams });
        await advance(1000);
        scale.report();
      }
    };
    const begin = async (grams: number) => {
      stopAt(grams);
      await brew(2000);
      hand.run.parts.weightStops.start();
      await weigh(2, 4, 6);
    };
    const sent = () =>
      hand.happened.filter((line) => line.startsWith('Stop of the machine at'));

    it('goes by the one that the plan has by then', async () => {
      await begin(36);

      stopAt(5);
      expect(hand.run.stopsAt()).toEqual({ grams: 5, by: 'machine' });
      scale.report();

      expect(sent()).toEqual(['Stop of the machine at 6 g']);
    });

    // Another screen can hold the machine as well, so the driver may be the very same.
    it('keeps that of its start once the machine went, as for another method that has one of that kind', async () => {
      await begin(12);

      hand.moments$.next({ kind: 'goes' });
      stopAt(5);
      expect(hand.run.stopsAt()).toEqual({ grams: 12, by: 'machine' });
      scale.report();
      expect(sent()).toEqual([]);

      await weigh(12);
      expect(sent()).toEqual(['Stop of the machine at 12 g']);
    });

    it('takes none from another method where it has begun without one', async () => {
      await begin(0);

      hand.moments$.next({ kind: 'goes' });
      stopAt(5);
      expect(hand.run.stopsAt()).toBeNull();
      await weigh(8);

      expect(sent()).toEqual([]);
    });
  });

  it('counts one of two cups twice while it runs, also once it went on, but not in between', async () => {
    const onScale = () => {
      scale.report();
      return hand.run.readings.latest().onScale;
    };
    hand.choose({ oneOfTwoCups: true });
    hand.run.parts.holdScale();
    await brew(2000);
    scale.put({ brew: 10 });
    expect(onScale()).toBe(20);

    hand.run.stop('button');
    expect(onScale()).toBe(10);

    hand.run.resume('button');
    expect(onScale()).toBe(20);
  });

  describe('and lets it go on', () => {
    const pauses = () => hand.run.parts.recorder.flow.pauses;
    /** It stops now, and goes on after so many milliseconds. */
    const pauseFor = async (ms: number) => {
      hand.run.stop('button');
      await advance(ms);
      hand.run.resume('button');
    };

    it('has its devices before its clock runs, and tells a view last', async () => {
      await brew(2000);
      hand.run.stop('button');
      happened.length = 0;

      hand.run.resume('button');

      expect(happened).toEqual([
        `the scale gets ${SCALE_TIMER_COMMAND.START}, 2.0 s`,
        'the form takes the time, 2.0 s',
        'resumed, 2.0 s',
      ]);
      await advance(1000);
      expect(hand.run.clock.now().seconds).toBe(3);
    });

    it('once, also where somebody asks for it again', async () => {
      await brew(2000);
      await pauseFor(1000);
      happened.length = 0;

      hand.run.resume('scaleButton');

      expect(happened).toEqual([]);
    });

    it('stops anew after that, for another reason', async () => {
      await brew(2000);
      await pauseFor(1000);
      await advance(1000);
      hand.run.stop('machineEnded');

      expect(stops()).toEqual(['button', 'machineEnded']);
    });

    describe('keeps for the graph', () => {
      it('where it has stopped and for how long', async () => {
        open({ brew_milliseconds: true });
        await brew(12_300);
        await pauseFor(4500);

        const pause = { start: 12.3, duration: 4.5 };
        expect(pauses()).toEqual([pause]);
        expect(hand.chart.pauses).toEqual([pause]);
      });

      it('whole seconds where it counts no milliseconds', async () => {
        await brew(12_300);
        await pauseFor(2000);

        // A drip tapped in second 12 after that lies after the pause.
        expect(pauses()).toEqual([{ start: 11.999, duration: 2 }]);
      });

      it('that a mark was set in that very second, but before the stop', async () => {
        await brew(12_000);
        marks = [0, 12];
        await pauseFor(2000);

        expect(pauses()).toEqual([{ start: 12, duration: 2 }]);
      });

      it('no pause where it has never stopped, nor one that does not end', async () => {
        await pauseFor(0);
        expect(pauses()).toBeUndefined();

        await brew(3000);
        hand.run.stop('button');
        await advance(2000);
        expect(pauses()).toBeUndefined();
      });
    });

    it('also in the graph of an older brew, whose file lacks most of the series', async () => {
      hand.run.parts.recorder.load({ weight: [] } as BrewFlow);
      hand.run.progress.waits('machine');
      hand.run.clock.start();
      await advance(3000);

      await pauseFor(1000);

      expect(hand.run.state().phase).toBe('running');
      expect(pauses().length).toBe(1);
    });
  });

  it('has nothing to save before a brew', () => {
    expect(hand.run.endForSaving()).toBeUndefined();
    expect(told).toEqual([]);
  });
});
