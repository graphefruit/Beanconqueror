import { MOVE2, Move2Stub } from '../../__tests__/move2-stub';
import {
  Move2Device,
  Move2Params,
} from '../../../classes/preparationDevice/move2/move2Device';
import {
  advance,
  pendingTimers,
  useFakeClock,
} from '../../../test-utils/fake-clock';
import type { MachineStopCause } from '../../rules/machine-stop-rules';
import { Move2BrewMachine } from '../move2';
import { methodOf, NotedBrew } from './noted-brew';

const START_FAILED = 'PREPARATION_DEVICE.SHOT_START_FAILED';
const STOP_FAILED = 'PREPARATION_DEVICE.SHOT_STOP_FAILED';
const ENDED = 'PREPARATION_DEVICE.TYPE_MOVE2.SHOT_ENDED';
const CAUSES: readonly MachineStopCause[] = [
  'weightReached',
  'ranDry',
  'brewOver',
];

/** Through the real driver, on a Bluetooth plugin without a radio. */
describe('Move2BrewMachine', () => {
  let stub: Move2Stub;
  let driver: Move2Device;
  let machine: Move2BrewMachine;
  /** What is chosen in the form now. */
  let choice: Move2Params | undefined;
  /** What the form knows of the connection. */
  let isInReach: boolean;
  /** What was said while nobody had listened yet. */
  let saidBeside: string[];
  let brew: NotedBrew;
  let end: () => void;

  useFakeClock();

  beforeEach(() => (end = () => undefined));

  /** Connects to a machine, as the form does before a brew. */
  const connect = async (
    options: ConstructorParameters<typeof Move2Stub>[0] = {},
  ) => {
    stub = new Move2Stub(options);
    stub.install();
    make();
    connectDriver();
    await advance(1000);
    stub.received.length = 0;
    choice = { ...stub.brewParams } as unknown as Move2Params;
  };
  const make = () => {
    driver = new Move2Device(undefined, methodOf(stub));
    saidBeside = [];
    machine = new Move2BrewMachine(driver, {
      choice: () => choice,
      inReach: () => isInReach,
      notice: (key) => saidBeside.push(key),
    });
  };
  /** As the form does, which its driver tells of each connection and of each loss. */
  const connectDriver = () => {
    isInReach = false;
    void driver.connect(
      () => (isInReach = true),
      undefined,
      undefined,
      () => (isInReach = false),
    );
  };
  const listen = (resumed = false) => {
    brew = new NotedBrew();
    end = machine.listen(brew, resumed);
  };
  /** As a brew does on a tap, which lasts until the end of the test. */
  const start = async () => {
    listen();
    await machine.start();
  };
  const commands = () => stub.received.map(({ command }) => command);
  const pressures = () => brew.frames().map(({ pressure }) => pressure);
  const temperatures = () =>
    brew.frames().map(({ temperature }) => temperature);

  afterEach(async () => {
    end();
    driver.destroy();
    await advance(5000);
    expect(pendingTimers()).withContext('left behind').toEqual([]);
    stub.uninstall();
  });

  describe('its start', () => {
    it('wakes it up and starts it, without a pause of the app', async () => {
      await connect();
      await start();
      expect(commands()).toEqual([
        MOVE2.WAKE_UP,
        MOVE2.PREINFUSION,
        MOVE2.NO_REMOTE_PREINFUSION,
        MOVE2.START,
      ]);
      expect(brew.told).toEqual([]);
    });

    it('takes the pause of the preinfusion as it is chosen by then', async () => {
      await connect({ preinfusion: { start: 3.5, time: 30 } });
      choice.preinfusionPauseTime = 25;
      await start();
      expect(commands()).toEqual([
        MOVE2.WAKE_UP,
        MOVE2.PREINFUSION,
        MOVE2.REMOTE_PREINFUSION,
        '2012=35',
        '2013=250',
        MOVE2.START,
      ]);
    });

    it('goes without the settings a brew does not have yet', async () => {
      await connect();
      choice = undefined;
      await start();
      expect(commands()).toEqual([MOVE2.WAKE_UP, MOVE2.START]);
      expect(machine.weightStop()).toBeNull();
    });

    it('goes out also where nobody has listened yet, and the brew hears of it all the same', async () => {
      await connect();
      await machine.start();
      expect(commands().at(-1)).toBe(MOVE2.START);
      expect(saidBeside).toEqual([]);

      stub.refuseCommands();
      await expectAsync(machine.start()).toBeRejectedWithError(
        'Failed to write wake up command',
      );
      expect(saidBeside).toEqual([START_FAILED]);
    });

    it('is told to have failed, also when the brew was left meanwhile', async () => {
      await connect();
      stub.refuseCommands();
      listen();
      const started = machine.start();
      end();
      await expectAsync(started).toBeRejectedWithError(
        'Failed to write wake up command',
      );
      expect(brew.told).toEqual([[0, 'notice', START_FAILED]]);
    });
  });

  describe('its readings', () => {
    it('are its pressure ten times a second and the temperature before the shot', async () => {
      await connect();
      await start();
      await advance(5000);

      // It reports five times a second.
      expect(pressures().slice(0, 8)).toEqual([
        0.3, 0.3, 0.9, 0.9, 1.5, 1.5, 2.1, 2.1,
      ]);
      expect(brew.told.map(([ms]) => ms)).toEqual(
        Array.from({ length: 50 }, (_, i) => (i + 1) * 100),
      );
      expect(new Set(temperatures())).toEqual(new Set([93]));
      expect(driver.getTemperature())
        .withContext('that of the boiler by now')
        .toBeLessThan(93);
    });

    it('begin with 0 bar and without a temperature before its first report', async () => {
      stub = new Move2Stub();
      stub.install();
      make();
      isInReach = true;
      listen();
      await advance(100);
      expect(brew.frames()).toEqual([{ pressure: 0 }]);

      connectDriver();
      await advance(1000);
      expect(brew.frames().at(-1)).toEqual({ pressure: 0, temperature: 93 });
    });

    it('are there for whoever asks also while nobody listens, but not while it is out of reach', async () => {
      await connect();
      expect(machine.standing()).toEqual({ pressure: 0, temperature: 93 });
      await machine.start();
      await advance(5000);
      const { pressure, temperature } = machine.standing();
      expect(pressure).toBe(9);
      expect(temperature)
        .withContext('that of the boiler by now')
        .toBeLessThan(93);

      stub.goAway();
      await advance(100);
      expect(driver.getPressure()).toBe(9);
      expect(machine.standing()).toBeUndefined();
    });

    it('are none for whoever asks before its first report', () => {
      stub = new Move2Stub();
      stub.install();
      make();
      isInReach = true;
      expect(machine.standing()).toBeUndefined();
    });

    it('take the temperature anew for the next shot, but not after a pause', async () => {
      await connect();
      await start();
      await advance(5000);
      end();
      listen(true);
      await advance(1000);
      expect(new Set(temperatures())).toEqual(new Set([93]));

      await machine.stop('brewOver');
      end();
      stub.celsius = 90;
      await advance(1000);
      await start();
      await advance(1000);
      expect(new Set(temperatures())).toEqual(new Set([90]));
    });
  });

  describe('its stop', () => {
    beforeEach(() => connect({ stopAtWeight: 36 }));

    const stops = () =>
      commands().filter((command) => command === MOVE2.STOP).length;

    for (const [when, cause] of [
      ['at the weight', 'weightReached'],
      ['once the coffee has run dry', 'ranDry'],
    ] as const) {
      it(`${when} says that the shot has ended`, async () => {
        await start();
        await advance(1000);
        expect(await machine.stop(cause)).toBe('sent');
        expect(stops()).toBe(1);
        expect(brew.news()).toEqual([[1000, 'notice', ENDED]]);
      });
    }

    it('at the end of the brew says nothing', async () => {
      await start();
      expect(await machine.stop('brewOver')).toBe('sent');
      expect(stops()).toBe(1);
      expect(brew.news()).toEqual([]);
    });

    it('goes out once for each shot', async () => {
      await start();
      await machine.stop('weightReached');
      end();
      expect(await machine.stop('brewOver')).toBe('sent');
      expect(stops()).toBe(1);
      expect(brew.all('notice')).toEqual([ENDED]);

      // Another start, and a brew that goes on, can each be stopped again.
      await machine.start();
      expect(commands().at(-1)).toBe(MOVE2.START);
      await machine.stop('brewOver');
      expect(stops()).toBe(2);
      listen(true);
      await machine.stop('brewOver');
      expect(stops()).toBe(3);
    });

    for (const cause of CAUSES) {
      it(`is told to have failed (${cause}), also after the end`, async () => {
        await start();
        stub.refuseCommands();
        const stopped = machine.stop(cause);
        end();
        expect(await stopped).toBe('failed');
        expect(brew.told).toEqual([[0, 'notice', STOP_FAILED]]);
      });
    }

    it('goes out again after one that failed, whatever asks for it', async () => {
      await start();
      stub.goAway();
      for (const cause of CAUSES) {
        expect(await machine.stop(cause)).toBe('failed');
      }
      stub.comeBack();
      await advance(5000);
      expect(await machine.stop('brewOver')).toBe('sent');
      expect(await machine.stop('brewOver')).toBe('sent');
      expect(stops()).toBe(1);
      expect(brew.all('notice')).toEqual(CAUSES.map(() => STOP_FAILED));
    });

    for (const { does, goOn } of [
      { does: 'goes on', goOn: () => listen(true) },
      { does: 'is started anew', goOn: () => void start() },
    ]) {
      it(`does not go out again by itself when the brew ${does} before it fails`, async () => {
        await start();
        stub.writeSlowly(3000);
        stub.refuseCommands();
        const stopped = machine.stop('weightReached');
        await advance(1000);
        const again = machine.stop('brewOver');
        await advance(1000);
        goOn();
        await advance(1000);
        stub.takeCommands();
        expect(await Promise.all([stopped, again])).toEqual([
          'failed',
          'failed',
        ]);
        await advance(20_000);
        expect(stops()).toBe(0);
      });
    }

    it('goes out also where nobody has listened yet, and the brew hears of it all the same', async () => {
      stub.refuseCommands();
      expect(await machine.stop('brewOver')).toBe('failed');
      stub.takeCommands();
      expect(await machine.stop('weightReached')).toBe('sent');
      expect(stops()).toBe(1);
      expect(saidBeside).toEqual([STOP_FAILED, ENDED]);
    });

    describe('that comes amid the writes of the start', () => {
      let started: Promise<void>;

      beforeEach(async () => {
        stub.writeSlowly(100);
        listen();
        started = machine.start();
        await advance(250);
        expect(commands()).toEqual([MOVE2.WAKE_UP, MOVE2.PREINFUSION]);
      });

      it('goes out at once, and again after the last of them, which begins the shot', async () => {
        const stopped = machine.stop('weightReached');
        end();
        await advance(1000);
        await started;
        expect(await stopped).toBe('sent');
        expect(commands().slice(2)).toEqual([
          MOVE2.NO_REMOTE_PREINFUSION,
          MOVE2.STOP,
          MOVE2.START,
          MOVE2.STOP,
        ]);
        expect(brew.all('notice')).toEqual([ENDED]);

        void machine.stop('brewOver');
        await advance(1000);
        expect(stops()).toBe(2);
      });

      it('goes out after them also when it failed before', async () => {
        const stop = spyOn(driver, 'stopShot').and.rejectWith();
        const stopped = machine.stop('brewOver');
        await advance(10);
        expect(await stopped).toBe('failed');
        stop.and.callThrough();
        await advance(1000);
        expect(commands().slice(-2)).toEqual([MOVE2.START, MOVE2.STOP]);
        expect(brew.all('notice')).toEqual([STOP_FAILED]);
      });

      it('is told when it fails after them', async () => {
        void machine.stop('brewOver');
        await advance(150);
        expect(commands().at(-1)).toBe(MOVE2.START);
        stub.refuseCommands();
        await advance(1000);
        await started;
        expect(brew.all('notice')).toEqual([STOP_FAILED]);
      });

      it('does not follow a start the machine did not take', async () => {
        void machine.stop('brewOver');
        await advance(100);
        expect(commands().at(-1)).toBe(MOVE2.STOP);
        stub.refuseCommands();
        const refused = expectAsync(started).toBeRejectedWithError(
          'Failed to write start command',
        );
        await advance(1000);
        await refused;
        expect(brew.all('notice')).toEqual([START_FAILED]);
      });

      for (const { does, goOn } of [
        { does: 'goes on', goOn: () => listen(true) },
        { does: 'is started anew', goOn: () => void start() },
      ]) {
        it(`goes out no second time when the brew ${does} meanwhile`, async () => {
          void machine.stop('brewOver');
          goOn();
          await advance(1000);
          expect(commands().at(-1)).toBe(MOVE2.START);
          expect(stops()).toBe(1);
        });
      }
    });
  });

  describe('its weight', () => {
    beforeEach(() => connect());

    it('is the one chosen now, with the lag of the machine, and always looks ahead', () => {
      expect(machine.weightStop()).toBeNull();
      choice.stopAtWeight = 36;
      expect(machine.weightStop()).toEqual({
        grams: 36,
        lag: 0.9,
        ahead: true,
      });
      Object.assign(stub.connection.customParams, { residualLagTime: 1.2 });
      expect(machine.weightStop().lag).toBe(1.2);
    });

    it('counts while it is still typed', () => {
      choice.stopAtWeight = '36.5' as unknown as number;
      expect(machine.weightStop().grams).toBe(36.5);
      choice.stopAtWeight = '' as unknown as number;
      expect(machine.weightStop()).toBeNull();
    });
  });

  describe('whose connection is lost in the shot', () => {
    beforeEach(async () => {
      await connect({ phone: 'ios', stopAtWeight: 36 });
      await start();
      await advance(1000);
      stub.goAway();
    });

    it('is read on once it is back, and stopped as ever', async () => {
      await advance(1000);
      stub.comeBack();
      await advance(5000);
      expect(pressures().at(-1)).toBe(9);
      expect(new Set(temperatures())).toEqual(new Set([93]));
      expect(await machine.stop('weightReached')).toBe('sent');
      expect(commands().at(-1)).toBe(MOVE2.STOP);
    });

    it('tells no pressure meanwhile', async () => {
      const { length } = brew.frames();
      await advance(1000);
      expect(brew.frames().length).toBe(length);
    });

    it('says so once for each loss', async () => {
      await advance(1000);
      expect(brew.news()).toEqual([[1100, 'lost']]);
      stub.comeBack();
      await advance(5000);
      stub.goAway();
      await advance(1000);
      expect(brew.news()).toEqual([
        [1100, 'lost'],
        [7100, 'lost'],
      ]);
    });

    it('is no loss for a brew that begins or goes on without it', async () => {
      await advance(1000);
      for (const resumed of [false, true]) {
        listen(resumed);
        await advance(2000);
        expect(brew.told).toEqual([]);
      }
    });
  });

  describe('that is listened to', () => {
    /** Its own timers, beside the one with which the stub reports. */
    let timers: () => number;

    beforeEach(async () => {
      await connect();
      const others = pendingTimers().length;
      timers = () => pendingTimers().length - others;
    });

    it('runs one timer until the end, and none before and after', async () => {
      expect(timers()).toBe(0);
      await start();
      expect(timers()).toBe(1);
      await advance(1000);
      expect(timers()).toBe(1);
      end();
      expect(timers()).toBe(0);

      const { length } = brew.told;
      stub.received.length = 0;
      await advance(5000);
      expect(brew.told.length).toBe(length);
      expect(commands()).toEqual([]);
    });

    it('is read once when it is listened to twice, by who came last', async () => {
      listen();
      const [first, endFirst] = [brew, end];
      listen();
      await advance(500);
      expect(timers()).toBe(1);
      expect([first.told.length, brew.told.length]).toEqual([0, 5]);

      endFirst();
      await advance(500);
      expect(brew.told.length).toBe(10);
    });
  });
});
