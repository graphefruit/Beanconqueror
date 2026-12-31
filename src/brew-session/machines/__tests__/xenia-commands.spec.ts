import {
  OVERVIEW,
  runScript,
  SET_VALUES,
  STOP_SCRIPT,
  XeniaStub,
} from '../../__tests__/xenia-stub';
import { advance } from '../../../test-utils/fake-clock';
import type { MachineStopCause } from '../../rules/machine-stop-rules';
import { FirstXeniaStub } from './first-xenia-stub';
import { Told } from './noted-brew';
import { useXenia } from './use-xenia';

const START_FAILED = 'PREPARATION_DEVICE.TYPE_XENIA.SCRIPT_START_FAILED';
const START_RETRY = 'PREPARATION_DEVICE.TYPE_XENIA.SCRIPT_START_RETRY';
const STOP_FAILED = 'PREPARATION_DEVICE.TYPE_XENIA.SCRIPT_STOP_FAILED';
const EXECUTE = '/api/v2/scripts/execute';
const STOP = '/api/v2/scripts/stop';

/** What a Xenia is told in a brew, and what becomes of it. */
describe('XeniaBrewMachine, told what to do', () => {
  const xenia = useXenia();
  const { connect, listen, start, received, commands, asked, notes, notices } =
    xenia;

  for (const { version, Stub } of [
    { version: 'first', Stub: FirstXeniaStub },
    { version: 'second', Stub: XeniaStub },
  ]) {
    describe(`with the ${version} version of its interface`, () => {
      it('runs the script of the start, is read twice a second and looked at after two', async () => {
        await connect({}, Stub);
        await start();
        await advance(3000);

        expect(received()).toEqual([[0, runScript(3)]]);
        expect(asked()).toEqual([
          [0, OVERVIEW],
          [500, OVERVIEW],
          [1000, OVERVIEW],
          [1500, OVERVIEW],
          [2000, OVERVIEW],
          [2000, OVERVIEW],
          [2500, SET_VALUES],
          [2500, OVERVIEW],
          [3000, OVERVIEW],
        ]);
        const reading = (ms: number): Told => [
          ms,
          'frame',
          { pressure: ms / 1000, temperature: 92.7 },
        ];
        expect(xenia.brew.told).toEqual([
          [0, 'note', 'Start script - Bloom (3)'],
          ...[0, 500, 1000, 1500, 2000].map(reading),
          [2500, 'frame', { targetTemperature: 93.4 }],
          ...[2500, 3000].map(reading),
        ]);
      });

      it('runs a script at the first drip and one at the weight', async () => {
        await connect({ firstDrip: 4, atWeight: 5, grams: 34 }, Stub);
        await start();
        await advance(8000);
        await xenia.machine.firstDrip();
        await advance(20_000);
        expect(await xenia.machine.stop('weightReached')).toBe('sent');

        expect(received()).toEqual([
          [0, runScript(3)],
          [8000, runScript(4)],
          [28_000, runScript(5)],
        ]);
        expect(xenia.brew.news()).toEqual([
          [0, 'note', 'Start script - Bloom (3)'],
          [8000, 'note', 'First drip script - Long pull (4)'],
          [28_000, 'note', 'Weight reached script - Ramp down (5)'],
        ]);
      });

      it('tells whether a script runs, also in its pause without pressure', async () => {
        await connect({ bar: () => 0 }, Stub);
        expect(await xenia.machine.brewsOn()).toBeFalse();
        await start();
        await advance(5000);
        expect(await xenia.machine.brewsOn()).toBeTrue();
        await xenia.machine.stop('brewOver');
        expect(await xenia.machine.brewsOn()).toBeFalse();
      });

      it('is stopped at the weight without a script for it, without any more flow, or by hand', async () => {
        await connect({ grams: 34 }, Stub);
        for (const [cause, note] of [
          ['weightReached', 'Weight reached'],
          ['ranDry', 'No more flow'],
          ['brewOver', 'Pause button'],
        ] as [MachineStopCause, string][]) {
          await start();
          await advance(5000);
          expect(await xenia.machine.stop(cause)).toBe('sent');
          xenia.end();
          expect(received().slice(-2)).toEqual([
            [0, runScript(3)],
            [5000, STOP_SCRIPT],
          ]);
          expect(notes().at(-1)).toBe(
            `Stop script (${note}) - general STOP (0)`,
          );
          expect(notices()).toEqual([]);
        }
      });
    });
  }

  describe('its start', () => {
    it('is told a second time when the script does not run, but no third', async () => {
      await connect();
      xenia.stub.ignoresScripts = true;
      await start();
      await advance(10_000);

      expect(received()).toEqual([
        [0, runScript(3)],
        [2000, runScript(3)],
      ]);
      expect(xenia.brew.news()).toEqual([
        [0, 'note', 'Start script - Bloom (3)'],
        [2000, 'notice', START_RETRY],
        [2000, 'note', 'Start script - again - Bloom (3)'],
      ]);
    });

    it('is told to have failed each time, and noted so', async () => {
      await connect();
      xenia.stub.silent.add(EXECUTE);
      listen();
      await expectAsync(xenia.machine.start()).toBeRejectedWithError(
        'Failed to fetch',
      );
      await advance(10_000);

      expect(commands()).toEqual([runScript(3), runScript(3)]);
      expect(xenia.brew.news()).toEqual([
        [0, 'note', 'Start script - Bloom (3) - failed'],
        [0, 'notice', START_FAILED],
        [2000, 'notice', START_RETRY],
        [2000, 'note', 'Start script - again - Bloom (3) - failed'],
        [2000, 'notice', START_FAILED],
      ]);
    });

    it('sends nothing without a script for it, nor while the brew has no choice', async () => {
      await connect({ start: 0, firstDrip: 4, atWeight: 5, grams: 34 });
      for (let round = 0; round < 2; round++) {
        await start();
        await advance(3000);
        await xenia.machine.firstDrip();
        expect(xenia.machine.weightStop()).toBeNull();
        expect(xenia.brew.news()).toEqual([]);
        expect(xenia.brew.frames().length).toBe(8);
        xenia.choice = undefined;
      }
      expect(commands()).toEqual([]);
      expect(await xenia.machine.stop('weightReached')).toBe('sent');
      expect(commands()).toEqual([STOP_SCRIPT]);
    });

    it('goes out also where nobody listens, and then only once', async () => {
      await connect();
      xenia.stub.ignoresScripts = true;
      await xenia.machine.start();
      await advance(5000);
      expect(commands()).toEqual([runScript(3)]);
      expect(xenia.stub.asked).toEqual([]);
    });

    it('goes out before the first question', async () => {
      await connect();
      const requests = (window.fetch as jasmine.Spy).calls;
      requests.reset();
      await start();
      await advance();
      const paths = requests.allArgs().map(([url]) => new URL(url).pathname);
      expect(paths).toEqual([EXECUTE, OVERVIEW]);
    });

    it('is not repeated when the look after two seconds gets no answer', async () => {
      await connect();
      xenia.stub.ignoresScripts = true;
      await start();
      await advance(1900);
      xenia.stub.silent.add(OVERVIEW);
      await advance(200);
      xenia.stub.silent.delete(OVERVIEW);
      await advance(5000);
      expect(commands()).toEqual([runScript(3)]);
      expect(notices()).toEqual([]);
    });

    it('is not repeated when the look after two seconds gets an error for an answer', async () => {
      await connect();
      xenia.stub.ignoresScripts = true;
      await start();
      await advance(1900);
      xenia.stub.failing.add(OVERVIEW);
      await advance(5000);
      expect(commands()).toEqual([runScript(3)]);
      expect(notices()).toEqual([]);
    });

    it('takes the scripts as they are chosen by then', async () => {
      await connect({ firstDrip: 4 });
      xenia.stub.ignoresScripts = true;
      xenia.choice.scriptStartId = 5;
      await start();
      xenia.choice.scriptStartId = 2;
      await advance(2000);
      xenia.choice.scriptAtFirstDripId = 3;
      await xenia.machine.firstDrip();
      expect(commands()).toEqual([runScript(5), runScript(2), runScript(3)]);
      expect(notes()).toEqual([
        'Start script - Ramp down (5)',
        'Start script - again - general 2 (2)',
        'First drip script - Bloom (3)',
      ]);
    });

    it('is looked at two seconds later at the earliest when it comes after the listening', async () => {
      await connect();
      xenia.stub.ignoresScripts = true;
      listen();
      await advance(700);
      await xenia.machine.start();
      await advance(5000);
      expect(received()).toEqual([
        [700, runScript(3)],
        [3000, runScript(3)],
      ]);
    });

    it('is not repeated once the shot was stopped', async () => {
      await connect({ grams: 34 });
      await start();
      await advance(1000);
      await xenia.machine.stop('weightReached');
      await advance(5000);
      expect(commands()).toEqual([runScript(3), STOP_SCRIPT]);
      expect(notices()).toEqual([]);
    });

    it('is not repeated either when that stop did not get through', async () => {
      await connect({ grams: 34 });
      xenia.stub.ignoresScripts = true;
      xenia.stub.silent.add(STOP);
      await start();
      await xenia.machine.stop('weightReached');
      await advance(5000);
      expect(commands()).toEqual([runScript(3), STOP_SCRIPT]);
      expect(notices()).toEqual([STOP_FAILED]);
    });

    it('is not repeated when the stop comes while the app looks', async () => {
      await connect();
      xenia.stub.ignoresScripts = true;
      await start();
      await advance(1900);
      xenia.stub.answersAfter = 300;
      await advance(200);
      void xenia.machine.stop('brewOver');
      await advance(300);
      xenia.stub.answersAfter = 0;
      await advance(5000);
      expect(commands()).toEqual([runScript(3), STOP_SCRIPT]);
    });

    for (const { what, none } of [
      { what: 'is set to none', none: { scriptStartId: 0 } },
      { what: 'is gone with the choice', none: undefined },
    ]) {
      it(`is not repeated when its script ${what} meanwhile`, async () => {
        await connect();
        xenia.stub.ignoresScripts = true;
        await start();
        xenia.choice = none && { ...xenia.choice, ...none };
        await advance(5000);
        expect(commands()).toEqual([runScript(3)]);
        expect(notices()).toEqual([]);
      });
    }

    it('is noted with words for a script that is gone', async () => {
      await connect({ start: 7 });
      await start();
      expect(notes()).toEqual(['Start script - Script not found (7)']);
    });
  });

  for (const way of ['silent', 'failing'] as const) {
    it(`counts as one that stands where it does not tell whether a script runs (${way})`, async () => {
      await connect();
      await start();
      xenia.stub[way].add(OVERVIEW);
      expect(await xenia.machine.brewsOn()).toBeFalse();
    });
  }

  it('runs also the first script of the machine, which has the id 1', async () => {
    await connect({ start: 1, firstDrip: 1, atWeight: 1, grams: 34 });
    await start();
    await xenia.machine.firstDrip();
    await xenia.machine.stop('weightReached');
    expect(commands()).toEqual([runScript(1), runScript(1), runScript(1)]);
    expect(notes().at(-1)).toBe('Weight reached script - general 1 (1)');
  });

  it('runs none of its scripts in a brew that goes on with it without a start by the app, and is stopped at the weight', async () => {
    await connect({ firstDrip: 4, atWeight: 5, grams: 34 });
    listen(true);
    await xenia.machine.firstDrip();
    await advance(5000);
    expect(commands()).toEqual([]);
    expect(await xenia.machine.stop('weightReached')).toBe('sent');
    expect(commands()).toEqual([STOP_SCRIPT]);
  });

  describe('its script for the first drip', () => {
    it('is told to have failed, and noted so', async () => {
      await connect({ firstDrip: 4 });
      await start();
      xenia.stub.silent.add(EXECUTE);
      const dripped = xenia.machine.firstDrip();
      xenia.end();
      await expectAsync(dripped).toBeRejectedWithError('Failed to fetch');
      expect(notes().at(-1)).toBe('First drip script - Long pull (4) - failed');
      expect(notices()).toEqual([START_FAILED]);
    });

    it('does not run when none is chosen, nor without one for the start', async () => {
      await connect();
      await start();
      await xenia.machine.firstDrip();
      xenia.choice.scriptAtFirstDripId = 4;
      xenia.choice.scriptStartId = 0;
      await xenia.machine.firstDrip();
      expect(commands()).toEqual([runScript(3)]);
      expect(notes().length).toBe(1);
    });

    it('does not run once the shot was stopped, also when the brew goes on', async () => {
      await connect({ firstDrip: 4, grams: 34 });
      await start();
      await xenia.machine.stop('weightReached');
      await xenia.machine.firstDrip();
      expect(notes().length).toBe(2);
      for (let pause = 0; pause < 2; pause++) {
        listen(true);
        await xenia.machine.firstDrip();
      }
      expect(commands()).toEqual([runScript(3), STOP_SCRIPT]);
    });

    it('runs after a pause in which the machine was told nothing', async () => {
      await connect({ firstDrip: 4 });
      await start();
      listen(true);
      await xenia.machine.firstDrip();
      expect(commands()).toEqual([runScript(3), runScript(4)]);
    });

    it('does not run without a shot', async () => {
      await connect({ firstDrip: 4 });
      await xenia.machine.firstDrip();
      await start();
      xenia.end();
      await xenia.machine.firstDrip();
      expect(commands()).toEqual([runScript(3)]);
    });

    it('runs once for a shot, also when the brew goes on, and again in the next one', async () => {
      await connect({ firstDrip: 4 });
      for (let shot = 0; shot < 2; shot++) {
        xenia.stub.received.length = 0;
        await start();
        await xenia.machine.firstDrip();
        await xenia.machine.firstDrip();
        listen(true);
        await xenia.machine.firstDrip();
        expect(commands()).toEqual([runScript(3), runScript(4)]);
      }
    });
  });

  describe('its stop', () => {
    it('goes out once for each shot', async () => {
      await connect({ atWeight: 5, grams: 34 });
      await start();
      await xenia.machine.stop('weightReached');
      xenia.end();
      expect(await xenia.machine.stop('brewOver')).toBe('sent');
      expect(commands()).toEqual([runScript(3), runScript(5)]);
      expect(notes().length).toBe(2);

      // Another start, and a brew that goes on, can each be stopped again.
      xenia.stub.received.length = 0;
      await xenia.machine.start();
      await xenia.machine.stop('brewOver');
      listen(true);
      await xenia.machine.stop('brewOver');
      expect(commands()).toEqual([runScript(3), STOP_SCRIPT, STOP_SCRIPT]);
    });

    it('is no script any more for a brew that goes on after it, until the next start', async () => {
      await connect({ atWeight: 5, grams: 34 });
      await start();
      await xenia.machine.stop('brewOver');
      listen(true);
      expect(await xenia.machine.stop('weightReached')).toBe('sent');
      expect(commands()).toEqual([runScript(3), STOP_SCRIPT, STOP_SCRIPT]);

      xenia.stub.received.length = 0;
      await start();
      await xenia.machine.stop('weightReached');
      expect(commands()).toEqual([runScript(3), runScript(5)]);
    });

    for (const { stop, cause, options, path, notice, note } of [
      {
        stop: 'the script at the weight',
        cause: 'weightReached',
        options: { atWeight: 5, grams: 34 },
        path: EXECUTE,
        notice: START_FAILED,
        note: 'Weight reached script - Ramp down (5)',
      },
      {
        stop: 'the stop at the weight',
        cause: 'weightReached',
        options: { grams: 34 },
        path: STOP,
        notice: STOP_FAILED,
        note: 'Stop script (Weight reached) - general STOP (0)',
      },
      {
        stop: 'the stop by hand',
        cause: 'brewOver',
        options: { atWeight: 5, grams: 34 },
        path: STOP,
        notice: STOP_FAILED,
        note: 'Stop script (Pause button) - general STOP (0)',
      },
    ] as const) {
      it(`tells that ${stop} did not get through, also after the end, and notes it so`, async () => {
        await connect(options);
        await start();
        xenia.stub.silent.add(path);
        const stopped = xenia.machine.stop(cause);
        xenia.end();
        expect(await stopped).toBe('failed');
        expect(notices()).toEqual([notice]);
        expect(notes().at(-1)).toBe(`${note} - failed`);
      });
    }

    it('goes out again after one that failed, whatever asks for it', async () => {
      await connect({ atWeight: 5, grams: 34 });
      await start();
      xenia.stub.silent.add(EXECUTE).add(STOP);
      expect(await xenia.machine.stop('weightReached')).toBe('failed');
      expect(await xenia.machine.stop('brewOver')).toBe('failed');
      xenia.stub.silent.clear();
      expect(await xenia.machine.stop('brewOver')).toBe('sent');
      expect(await xenia.machine.stop('brewOver')).toBe('sent');
      expect(commands()).toEqual([
        runScript(3),
        runScript(5),
        STOP_SCRIPT,
        STOP_SCRIPT,
      ]);
      expect(notices()).toEqual([START_FAILED, STOP_FAILED]);
    });

    for (const { does, goOn } of [
      { does: 'goes on', goOn: () => listen(true) },
      { does: 'is started anew', goOn: () => void start() },
    ]) {
      it(`does not go out again by itself when the brew ${does} before it fails`, async () => {
        await connect({ grams: 34 });
        await start();
        xenia.stub.answersAfter = 3000;
        xenia.stub.silent.add(STOP);
        void xenia.machine.stop('weightReached');
        await advance(1000);
        void xenia.machine.stop('brewOver');
        goOn();
        await advance(10_000);
        xenia.end();
        await advance(3000);
        const stops = commands().filter((command) => command === STOP_SCRIPT);
        expect(stops.length).toBe(1);
      });
    }

    it('is sent also where nobody listens, and without a script for the start', async () => {
      await connect({ start: 0 });
      expect(await xenia.machine.stop('brewOver')).toBe('sent');
      expect(commands()).toEqual([STOP_SCRIPT]);
    });
  });

  describe('its weight', () => {
    const TARGET = { grams: 34, lag: 1.35 };

    beforeEach(() => connect({ grams: 34 }));

    it('is waited for itself, or looked ahead to by the lag of the machine, as it is chosen', () => {
      expect(xenia.machine.weightStop()).toEqual({ ...TARGET, ahead: false });
      xenia.choice.brew_by_weight_active = undefined;
      expect(xenia.machine.weightStop()).toEqual({ ...TARGET, ahead: false });
      xenia.choice.brew_by_weight_active = true;
      Object.assign(xenia.stub.connection.customParams, {
        residualLagTime: 0.8,
      });
      expect(xenia.machine.weightStop()).toEqual({
        ...TARGET,
        lag: 0.8,
        ahead: true,
      });
    });

    it('stops nothing while there is none, nor without a script for the start', () => {
      xenia.choice.scriptStartId = 0;
      expect(xenia.machine.weightStop()).toBeNull();
      xenia.choice.scriptStartId = 1;
      xenia.choice.scriptAtWeightReachedNumber = 0;
      expect(xenia.machine.weightStop()).toBeNull();
    });

    it('counts while it is still typed', () => {
      xenia.choice.scriptAtWeightReachedNumber = '36.5' as unknown as number;
      expect(xenia.machine.weightStop().grams).toBe(36.5);
      xenia.choice.scriptAtWeightReachedNumber = '' as unknown as number;
      expect(xenia.machine.weightStop()).toBeNull();
    });
  });
});
