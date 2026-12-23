import { jsonResponse } from '../../__tests__/fake-network';
import {
  OVERVIEW,
  runScript,
  SET_VALUES,
  STOP_SCRIPT,
  XeniaStub,
} from '../../__tests__/xenia-stub';
import { XeniaDevice } from '../../../classes/preparationDevice/xenia/xeniaDevice';
import { UILog } from '../../../services/uiLog';
import {
  advance,
  pendingTimers,
  useFakeClock,
} from '../../../test-utils/fake-clock';
import { itKnownWrong } from '../../../test-utils/known-wrong';
import type { MachineStopCause } from '../brew-machine';
import { XeniaBrewMachine, XeniaChoice } from '../xenia';
import { FirstXeniaStub } from './first-xenia-stub';
import { methodOf, NotedBrew, Told } from './noted-brew';

const START_FAILED = 'PREPARATION_DEVICE.TYPE_XENIA.SCRIPT_START_FAILED';
const START_RETRY = 'PREPARATION_DEVICE.TYPE_XENIA.SCRIPT_START_RETRY';
const STOP_FAILED = 'PREPARATION_DEVICE.TYPE_XENIA.SCRIPT_STOP_FAILED';
const EXECUTE = '/api/v2/scripts/execute';
const STOP = '/api/v2/scripts/stop';

type Options = ConstructorParameters<typeof XeniaStub>[0];

/** Through the real driver, on a network with nothing but the machine. */
describe('XeniaBrewMachine', () => {
  let stub: XeniaStub;
  let driver: XeniaDevice;
  let machine: XeniaBrewMachine;
  /** What is chosen in the form now. */
  let choice: XeniaChoice | undefined;
  let brew: NotedBrew;
  let end: () => void;
  let began: number;

  useFakeClock();

  beforeEach(() => {
    end = () => undefined;
    // The driver writes down there what it cannot ask.
    spyOn(UILog, 'getInstance').and.returnValue({
      error: () => undefined,
    } as unknown as UILog);
  });

  afterEach(() => {
    end();
    expect(pendingTimers()).withContext('left behind').toEqual([]);
  });

  /** Connects to a machine, as the form does before a brew. */
  const connect = async (options: Options = {}, Stub = XeniaStub) => {
    stub = new Stub(options);
    stub.install();
    driver = new XeniaDevice(undefined, methodOf(stub));
    driver.mapScriptsAndSaveTemp(await driver.getScripts());
    stub.asked.length = 0;
    choice = { ...stub.brewParams } as unknown as XeniaChoice;
    machine = new XeniaBrewMachine(driver, {
      choice: () => choice,
      nameOfGeneral: (script) => `general ${script}`,
    });
  };
  const listen = (resumed = false) => {
    brew = new NotedBrew();
    began = Date.now();
    end = machine.listen(brew, resumed);
  };
  /** As a brew does on a tap. */
  const start = async () => {
    listen();
    await machine.start();
  };
  /** What reached the machine since the brew began, each with its milliseconds. */
  const received = () =>
    stub.received.map(({ at, command }) => [at - began, command]);
  const commands = () => stub.received.map(({ command }) => command);
  const asked = () =>
    stub.asked.map(({ at, command }) => [at - began, command]);
  const notes = () => brew.all('note');
  const notices = () => brew.all('notice');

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
        expect(brew.told).toEqual([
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
        await machine.firstDrip();
        await advance(20_000);
        expect(await machine.stop('weightReached')).toBe('sent');

        expect(received()).toEqual([
          [0, runScript(3)],
          [8000, runScript(4)],
          [28_000, runScript(5)],
        ]);
        expect(brew.news()).toEqual([
          [0, 'note', 'Start script - Bloom (3)'],
          [8000, 'note', 'First drip script - Long pull (4)'],
          [28_000, 'note', 'Weight reached script - Ramp down (5)'],
        ]);
      });

      it('is stopped at the weight without a script for it, or by hand', async () => {
        await connect({ grams: 34 }, Stub);
        for (const [cause, note] of [
          ['weightReached', 'Weight reached'],
          ['brewOver', 'Pause button'],
        ] as [MachineStopCause, string][]) {
          await start();
          await advance(5000);
          expect(await machine.stop(cause)).toBe('sent');
          end();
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
      stub.ignoresScripts = true;
      await start();
      await advance(10_000);

      expect(received()).toEqual([
        [0, runScript(3)],
        [2000, runScript(3)],
      ]);
      expect(brew.news()).toEqual([
        [0, 'note', 'Start script - Bloom (3)'],
        [2000, 'notice', START_RETRY],
        [2000, 'note', 'Start script - again - Bloom (3)'],
      ]);
    });

    it('is told to have failed each time, and noted all the same', async () => {
      await connect();
      stub.silent.add(EXECUTE);
      listen();
      await expectAsync(machine.start()).toBeRejectedWithError(
        'Failed to fetch',
      );
      await advance(10_000);

      expect(commands()).toEqual([runScript(3), runScript(3)]);
      expect(brew.news()).toEqual([
        [0, 'note', 'Start script - Bloom (3)'],
        [0, 'notice', START_FAILED],
        [2000, 'notice', START_RETRY],
        [2000, 'note', 'Start script - again - Bloom (3)'],
        [2000, 'notice', START_FAILED],
      ]);
    });

    it('sends nothing without a script for it, nor while the brew has no choice', async () => {
      await connect({ start: 0, firstDrip: 4, atWeight: 5, grams: 34 });
      for (let round = 0; round < 2; round++) {
        await start();
        await advance(3000);
        await machine.firstDrip();
        expect(machine.weightStop()).toBeNull();
        expect(brew.news()).toEqual([]);
        expect(brew.frames().length).toBe(8);
        choice = undefined;
      }
      expect(commands()).toEqual([]);
      expect(await machine.stop('weightReached')).toBe('sent');
      expect(commands()).toEqual([STOP_SCRIPT]);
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
      stub.ignoresScripts = true;
      await start();
      await advance(1900);
      stub.silent.add(OVERVIEW);
      await advance(200);
      stub.silent.delete(OVERVIEW);
      await advance(5000);
      expect(commands()).toEqual([runScript(3)]);
      expect(notices()).toEqual([]);
    });

    it('takes the scripts as they are chosen by then', async () => {
      await connect({ firstDrip: 4 });
      stub.ignoresScripts = true;
      choice.scriptStartId = 5;
      await start();
      choice.scriptStartId = 2;
      await advance(2000);
      choice.scriptAtFirstDripId = 3;
      await machine.firstDrip();
      expect(commands()).toEqual([runScript(5), runScript(2), runScript(3)]);
      expect(notes()).toEqual([
        'Start script - Ramp down (5)',
        'Start script - again - general 2 (2)',
        'First drip script - Bloom (3)',
      ]);
    });

    it('is looked at two seconds later at the earliest when it comes after the listening', async () => {
      await connect();
      stub.ignoresScripts = true;
      listen();
      await advance(700);
      await machine.start();
      await advance(5000);
      expect(received()).toEqual([
        [700, runScript(3)],
        [3000, runScript(3)],
      ]);
    });

    itKnownWrong(
      'is not repeated once the shot was stopped',
      'the look after two seconds finds no script running and starts it again',
      async () => {
        await connect({ grams: 34 });
        await start();
        await advance(1000);
        await machine.stop('weightReached');
        await advance(5000);
        expect(commands()).toEqual([runScript(3), STOP_SCRIPT]);
      },
    );

    itKnownWrong(
      'is noted with words for a script that is gone',
      'its name is "undefined"',
      async () => {
        await connect({ start: 7 });
        await start();
        expect(notes()).toEqual(['Start script - Script not found (7)']);
      },
    );
  });

  describe('its script for the first drip', () => {
    it('is told to have failed, and noted all the same', async () => {
      await connect({ firstDrip: 4 });
      await start();
      stub.silent.add(EXECUTE);
      const dripped = machine.firstDrip();
      end();
      await expectAsync(dripped).toBeRejectedWithError('Failed to fetch');
      expect(notes().at(-1)).toBe('First drip script - Long pull (4)');
      expect(notices()).toEqual([START_FAILED]);
    });

    it('does not run when none is chosen, nor without one for the start', async () => {
      await connect();
      await start();
      await machine.firstDrip();
      choice.scriptAtFirstDripId = 4;
      choice.scriptStartId = 0;
      await machine.firstDrip();
      expect(commands()).toEqual([runScript(3)]);
      expect(notes().length).toBe(1);
    });

    itKnownWrong(
      'does not run without a shot',
      'it runs whenever the time of the first drip is entered',
      async () => {
        await connect({ firstDrip: 4 });
        await machine.firstDrip();
        expect(commands()).toEqual([]);
      },
    );
  });

  describe('its stop', () => {
    it('goes out once for each shot', async () => {
      await connect({ atWeight: 5, grams: 34 });
      await start();
      await machine.stop('weightReached');
      end();
      expect(await machine.stop('brewOver')).toBe('sent');
      expect(commands()).toEqual([runScript(3), runScript(5)]);
      expect(notes().length).toBe(2);

      // Another start, and a brew that goes on, can each be stopped again.
      stub.received.length = 0;
      await machine.start();
      await machine.stop('brewOver');
      listen(true);
      await machine.stop('brewOver');
      expect(commands()).toEqual([runScript(3), STOP_SCRIPT, STOP_SCRIPT]);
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
      it(`tells that ${stop} did not get through, also after the end, and notes it`, async () => {
        await connect(options);
        await start();
        stub.silent.add(path);
        const stopped = machine.stop(cause);
        end();
        expect(await stopped).toBe('failed');
        expect(notices()).toEqual([notice]);
        expect(notes().at(-1)).toBe(note);
      });
    }

    itKnownWrong(
      'goes out again after one that failed',
      'the failed one counts as sent',
      async () => {
        await connect({ grams: 34 });
        await start();
        stub.silent.add(STOP);
        await machine.stop('weightReached');
        stub.silent.delete(STOP);
        expect(await machine.stop('brewOver')).toBe('sent');
      },
    );

    it('is sent also where nobody listens, and without a script for the start', async () => {
      await connect({ start: 0 });
      expect(await machine.stop('brewOver')).toBe('sent');
      expect(commands()).toEqual([STOP_SCRIPT]);
    });
  });

  describe('its weight', () => {
    const TARGET = { program: 'single', grams: 34, lag: 1.35 } as const;

    beforeEach(() => connect({ grams: 34 }));

    it('is waited for itself, or looked ahead to by the lag of the machine, as it is chosen', () => {
      expect(machine.weightStop()).toEqual({ ...TARGET, ahead: false });
      choice.brew_by_weight_active = undefined;
      expect(machine.weightStop()).toEqual({ ...TARGET, ahead: false });
      choice.brew_by_weight_active = true;
      Object.assign(stub.connection.customParams, { residualLagTime: 0.8 });
      expect(machine.weightStop()).toEqual({
        ...TARGET,
        lag: 0.8,
        ahead: true,
      });
    });

    it('stops nothing while there is none, nor without a script for the start', () => {
      choice.scriptStartId = 0;
      expect(machine.weightStop()).toBeNull();
      choice.scriptStartId = 1;
      choice.scriptAtWeightReachedNumber = 0;
      expect(machine.weightStop()).toBeNull();
    });

    it('counts while it is still typed', () => {
      choice.scriptAtWeightReachedNumber = '36.5' as unknown as number;
      expect(machine.weightStop().grams).toBe(36.5);
      choice.scriptAtWeightReachedNumber = '' as unknown as number;
      expect(machine.weightStop()).toBeNull();
    });
  });

  describe('its readings', () => {
    it('are numbers to a hundredth, also where the machine sends text', async () => {
      await connect();
      (window.fetch as jasmine.Spy).and.resolveTo(
        jsonResponse({ BG_SENS_TEMP_A: '92.678', PU_SENS_PRESS: 8.614 }),
      );
      listen();
      await advance();
      expect(brew.frames()).toEqual([{ pressure: 8.61, temperature: 92.68 }]);
    });

    it('stop while it does not answer, and go on after that', async () => {
      await connect();
      await start();
      await advance(3000);
      const { length } = brew.frames();
      stub.silent.add(OVERVIEW);
      await advance(2000);
      expect(brew.frames().length).toBe(length);
      stub.silent.delete(OVERVIEW);
      await advance(2000);
      expect(brew.frames().length).toBe(length + 4);
      expect(notices()).toEqual([]);
    });

    itKnownWrong(
      'stop while it answers with an error',
      'each such answer counts as 0 bar and 0 degrees',
      async () => {
        await connect();
        await start();
        await advance(3000);
        const { length } = brew.frames();
        stub.failing.add(OVERVIEW);
        await advance(2000);
        expect(brew.frames().slice(length)).toEqual([]);
      },
    );

    for (const { celsius, told } of [
      { celsius: 70, told: [] },
      { celsius: 70.1, told: [70.1] },
      { celsius: 93.456, told: [93.46] },
    ]) {
      it(`${told.length > 0 ? 'tell' : 'do not tell'} that it is set to ${celsius} degrees`, async () => {
        await connect({ celsius });
        await start();
        await advance(10_000);
        const targets = brew.frames().map((frame) => frame.targetTemperature);
        expect(targets.filter((target) => target !== undefined)).toEqual(told);
      });
    }

    it('go on after a pause at once, without another question for that temperature', async () => {
      await connect();
      await start();
      await advance(5000);
      end();
      stub.asked.length = 0;
      listen(true);
      await advance(3000);
      expect(asked()).toEqual(
        [0, 500, 1000, 1500, 2000, 2500, 3000].map((ms) => [ms, OVERVIEW]),
      );
      expect(commands()).toEqual([runScript(3)]);
      expect(brew.news()).toEqual([]);
      expect(brew.frames()[0].pressure).toBe(5);
    });
  });

  describe('that is listened to', () => {
    it('runs one timer until the end, and none before and after', async () => {
      await connect();
      expect(pendingTimers()).toEqual([]);
      await start();
      for (let ms = 0; ms < 3000; ms += 100) {
        expect(pendingTimers().length).toBe(1);
        await advance(100);
      }
      end();
      expect(pendingTimers()).toEqual([]);
    });

    it('is asked for nothing when the brew ends at once', async () => {
      await connect();
      await start();
      end();
      await advance(5000);
      expect(stub.asked).toEqual([]);
      expect(commands()).toEqual([runScript(3)]);
    });

    for (const { answer, askedAt } of [
      { answer: 'a reading', askedAt: 1000 },
      { answer: 'what the look after two seconds finds', askedAt: 2000 },
      { answer: 'the temperature it is set to', askedAt: 2500 },
    ]) {
      it(`has ended for ${answer} that comes later, and is asked no more`, async () => {
        await connect();
        stub.ignoresScripts = true;
        await start();
        await advance(askedAt - 100);
        stub.answersAfter = 300;
        await advance(200);
        const questions = stub.asked.length;
        const [told, orders] = [brew.told.length, commands().length];
        end();
        await advance(5000);

        // Those that were under way have reached it.
        expect(stub.asked.length).toBe(questions + (askedAt === 1000 ? 1 : 2));
        expect(brew.told.length).toBe(told);
        expect(commands().length).toBe(orders);
      });
    }

    it('is read once when it is listened to twice, by who came last', async () => {
      await connect();
      await start();
      const [first, endFirst] = [brew, end];
      listen();
      await advance(3000);
      expect(pendingTimers().length).toBe(1);
      expect(first.frames()).toEqual([]);
      expect(brew.frames().length).toBe(8);
      // The look belonged to the start before.
      expect(asked().filter(([ms]) => ms === 2000).length).toBe(1);

      endFirst();
      await advance(1000);
      expect(brew.frames().length).toBe(10);
    });

    it('brews twice, each time with all it does', async () => {
      await connect({ firstDrip: 4, grams: 34 });
      const shot = async () => {
        stub.received.length = 0;
        stub.asked.length = 0;
        await start();
        await advance(8000);
        await machine.firstDrip();
        await advance(8000);
        await machine.stop('weightReached');
        end();
        await advance(3000);
        return { told: brew.told, received: received(), asked: asked() };
      };
      const first = await shot();
      expect(first.received.length).toBe(3);
      expect(await shot()).toEqual(first);
    });
  });
});
