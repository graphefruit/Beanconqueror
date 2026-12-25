import Api from '@meticulous-home/espresso-api';

import { MeticulousStub } from '../../__tests__/machine-stubs';
import { MeticulousDevice } from '../../../classes/preparationDevice/meticulous/meticulousDevice';
import { MeticulousShotData } from '../../../classes/preparationDevice/meticulous/meticulousShotData';
import {
  advance,
  pendingTimers,
  useFakeClock,
} from '../../../test-utils/fake-clock';
import { MeticulousBrewMachine } from '../meticulous';
import { methodOf, NotedBrew } from './noted-brew';

const TEXT = 'PREPARATION_DEVICE.TYPE_METICULOUS';
const AWAITED = `${TEXT}.PROFILE_LOADED_SHOT_STARTING`;
const STARTED = `${TEXT}.SHOT_STARTED`;
const ENDED = `${TEXT}.SHOT_ENDED`;
const NOT_LOADED = `${TEXT}.PROFILE_NOT_LOADED`;
const profiles = { morning: 'Morning', evening: 'Evening' };

/** Through the real driver, on a client of the maker without a network. */
describe('MeticulousBrewMachine', () => {
  let stub: MeticulousStub;
  let driver: MeticulousDevice;
  let machine: MeticulousBrewMachine;
  /** What is chosen in the form now. */
  let choice: { chosenProfileId: string } | undefined;
  let brew: NotedBrew;
  let end: () => void;
  /** Its own timers, beside the one with which the stub reports. */
  let timers: () => number;

  useFakeClock();

  beforeEach(() => (end = () => undefined));

  const made = (
    options: Partial<ConstructorParameters<typeof MeticulousStub>[0]> = {},
  ) => {
    stub = new MeticulousStub({ profiles, ...options });
    stub.install();
    driver = new MeticulousDevice(undefined, methodOf(stub));
    choice = { chosenProfileId: 'evening' };
    machine = new MeticulousBrewMachine(driver, { choice: () => choice });
  };
  /** Connects to a machine, as the form does before a brew. */
  const connect = async (...options: Parameters<typeof made>) => {
    made(...options);
    const connected = driver.connectToSocket();
    await advance(1000);
    await connected;
    const others = pendingTimers().length;
    timers = () => pendingTimers().length - others;
  };
  const listen = (resumed = false) => {
    brew = new NotedBrew();
    end = machine.listen(brew, resumed);
  };
  /** As a brew does on a tap, with a profile to start. */
  const start = async () => {
    listen();
    await machine.start();
    await advance();
  };
  const commands = () => stub.received.map(({ command }) => command);
  const grams = () => brew.frames().map(({ weight }) => weight.actual);

  afterEach(async () => {
    end();
    driver.disconnectSocket();
    await advance(5000);
    expect(pendingTimers()).withContext('left behind').toEqual([]);
  });

  describe('a shot that is started at it', () => {
    beforeEach(() => connect());

    it('is reported with its profile, its readings and its end', async () => {
      listen();
      await advance(2000);
      expect(brew.told).toEqual([[0, 'awaitsShot', AWAITED]]);

      stub.brew();
      await advance(35_000);
      expect(commands()).toEqual([]);
      // Each change shows with the next reading.
      expect(brew.news().slice(1)).toEqual([
        [3100, 'shotStarted', { profile: 'Morning' }, STARTED],
        [33_100, 'shotEnded'],
        [33_100, 'notice', ENDED],
      ]);
      expect(brew.told.filter(([, what]) => what === 'frame').length).toBe(300);
      expect([grams()[0], grams().at(-1)]).toEqual([0, 36]);
      expect(brew.frames()[0])
        .withContext('while nothing flows')
        .toEqual({
          pressure: 3,
          weight: {
            actual: 0,
            old: 0,
            smoothed: 0,
            oldSmoothed: 0,
            notMutatedWeight: 0,
          },
        });
      expect(brew.frames()[99]).toEqual({
        pressure: 9,
        flow: 2,
        weight: {
          actual: jasmine.any(Number),
          old: grams()[98],
          smoothed: jasmine.any(Number),
          oldSmoothed: brew.frames()[98].weight.smoothed,
          notMutatedWeight: grams()[99],
        },
      });
    });

    it('is reported at once when it runs already', async () => {
      stub.brew();
      await advance(5000);
      listen();
      await advance(200);
      expect(brew.told.map(([ms, what]) => [ms, what])).toEqual([
        [0, 'awaitsShot'],
        [100, 'shotStarted'],
        [100, 'frame'],
        [200, 'frame'],
      ]);
    });

    it('goes on through a report that does not say whether it runs', async () => {
      stub.brew();
      await advance(5000);
      listen();
      await advance(100);
      const news = brew.news();
      spyOn(driver, 'getActualShotData').and.callFake(() =>
        Object.assign(new MeticulousShotData(), {
          extracting: undefined,
          shotTime: Date.now(),
        }),
      );
      await advance(1000);
      expect(brew.news()).toEqual(news);
      expect(brew.frames().length).toBe(11);
    });

    it('gives no reading once its report has ended the listening', async () => {
      listen();
      const { told } = brew;
      spyOn(brew, 'shotStarted').and.callFake(() => end());
      stub.brew();
      await advance(5000);
      expect(told.map(([, what]) => what)).toEqual(['awaitsShot']);
      expect(timers()).toBe(0);
    });

    it('tells what it weighs as the raw weight, too', async () => {
      stub.brew();
      await advance(15_000);
      listen();
      await advance(100);
      const [{ weight }] = brew.frames();
      expect(weight.actual).toBeGreaterThan(0);
      expect(weight.notMutatedWeight).toBe(weight.actual);
    });
  });

  for (const flowTold of [0, null] as const) {
    it(`leaves the flow to the weight where it tells ${flowTold} for it`, async () => {
      await connect({ flowTold });
      stub.brew();
      await advance(15_000);
      listen();
      await advance(1000);
      const flows = brew.frames().map(({ flow }) => flow);
      expect(flows.length).toBe(10);
      expect(new Set(flows)).toEqual(new Set([undefined]));
    });
  }

  describe('a profile the app starts', () => {
    it('is loaded as it is chosen by then, then started, and only then awaited', async () => {
      await connect();
      stub.loadsFor = 2000;
      // A shot that runs already is not the one the app starts.
      stub.brew();
      await advance(3000);
      choice.chosenProfileId = 'morning';
      listen();
      const started = machine.start();
      await advance(1999);
      expect(commands()).toEqual(['load morning']);
      expect(brew.told).toEqual([]);

      await advance(1);
      await started;
      expect(commands()).toEqual(['load morning', 'start']);
      await advance(1500);
      expect(brew.news()).toEqual([
        [2000, 'awaitsShot', AWAITED],
        [3100, 'shotStarted', { profile: 'Morning' }, STARTED],
      ]);
    });

    it('is not started any more when the brew was left while it loaded', async () => {
      await connect();
      stub.loadsFor = 2000;
      listen();
      const started = machine.start();
      await advance(1000);
      end();
      await advance(10_000);
      await started;
      expect(commands()).toEqual(['load evening']);
      expect(brew.told).toEqual([]);
      expect(timers()).toBe(0);
    });

    it('is started also when it takes a while to load', async () => {
      await connect();
      stub.loadsFor = 15_000;
      listen();
      void machine.start();
      await advance(15_000);
      expect(commands()).toEqual(['load evening', 'start']);
    });

    it('is not started any more long after the tap, and the brew is told so', async () => {
      await connect();
      stub.loadsFor = 25_000;
      listen();
      const started = expectAsync(machine.start()).toBeRejectedWithError(
        /"evening"/,
      );
      await advance(25_000);
      await started;
      expect(commands()).toEqual(['load evening']);
      expect(brew.told).toEqual([
        [25_000, 'notice', NOT_LOADED],
        [25_000, 'awaitsShot', undefined],
      ]);
    });

    for (const none of [{ chosenProfileId: '' }, undefined]) {
      it(`is none for ${JSON.stringify(none)}: the start only waits for the machine`, async () => {
        await connect();
        choice = none;
        await start();
        stub.brew();
        await advance(2000);
        expect(commands()).toEqual([]);
        expect(brew.all('shotStarted')).toEqual([{ profile: 'Morning' }]);
      });
    }

    it('is started also where nobody listens', async () => {
      await connect();
      await machine.start();
      expect(commands()).toEqual(['load evening', 'start']);
      expect(timers()).toBe(0);
    });

    describe('that cannot be loaded', () => {
      beforeEach(async () => {
        await connect();
        stub.failing.add('load');
      });

      const startInVain = () =>
        expectAsync(machine.start()).toBeRejectedWithError(/"evening"/);

      it('is not started, and the brew is told so and that its shot is still to come', async () => {
        listen();
        await startInVain();
        await advance(2000);
        expect(commands()).toEqual(['load evening']);
        expect(brew.told).toEqual([
          [0, 'notice', NOT_LOADED],
          // Without a word: nobody knows whether somebody starts one there.
          [0, 'awaitsShot', undefined],
        ]);
      });

      it('leaves the brew listening for a shot that is then started at the machine', async () => {
        listen();
        await startInVain();
        stub.brew();
        await advance(2000);
        expect(brew.all('shotStarted')).toEqual([{ profile: 'Morning' }]);
      });

      it('is told to nobody once the brew was left', async () => {
        stub.loadsFor = 2000;
        listen();
        const started = machine.start();
        await advance(1000);
        end();
        await advance(2000);
        await expectAsync(started).toBeResolved();
        expect(brew.told).toEqual([]);
      });

      it('is not started when the machine answers with an error', async () => {
        stub.failing.clear();
        (Api.prototype.loadProfileByID as jasmine.Spy).and.resolveTo({
          data: { error: 'profile not found', description: '' },
        });
        await startInVain();
        expect(commands()).toEqual([]);
      });

      it('is not started either where nobody listens', async () => {
        await startInVain();
        expect(commands()).toEqual(['load evening']);
      });
    });

    it('is reported with its own name, not with that of the one before it', async () => {
      await connect();
      await start();
      await advance(2000);
      expect(brew.all('shotStarted')).toEqual([{ profile: 'Evening' }]);
    });

    it('is started and reported once more in the same connection', async () => {
      await connect();
      const shot = async () => {
        await start();
        await advance(35_000);
        return [brew.news(), grams()];
      };
      const first = await shot();
      expect(await shot()).toEqual(first);
      expect(commands()).toEqual([
        'load evening',
        'start',
        'load evening',
        'start',
      ]);
      expect(stub.connections).toBe(1);
    });
  });

  it('is sent no stop, and stops at no weight', async () => {
    await connect();
    await start();
    await advance(15_000);
    expect(await machine.stop()).toBe('notRunning');
    expect(machine.weightStop()).toBeNull();
    expect(commands()).toEqual(['load evening', 'start']);
  });

  describe('that no brew listens to', () => {
    beforeEach(() => connect());

    it('measures what it reports, for whoever asks, without being told anything', async () => {
      expect(machine.standing()).toEqual({
        pressure: 0,
        weight: jasmine.objectContaining({ actual: 0 }),
      });
      stub.brew();
      await advance(15_000);
      const { pressure, weight } = machine.standing();
      expect(pressure).toBe(9);
      expect(weight.actual).toBeGreaterThan(0);
      expect(commands()).toEqual([]);
      expect(timers()).toBe(0);
    });

    it('measures nothing while its connection is away', () => {
      stub.goAway();
      expect(driver.getActualShotData()).toBeDefined();
      expect(machine.standing()).toBeUndefined();
    });

    it('measures nothing before its first report', () => {
      spyOn(driver, 'getActualShotData').and.returnValue(undefined);
      expect(machine.standing()).toBeUndefined();
    });
  });

  describe('a brew that goes on after a pause', () => {
    beforeEach(() => connect());

    /** Started and listened to for so long, then paused. */
    const pauseAfter = async (ms: number) => {
      await start();
      await advance(ms);
      end();
    };

    it('is told no second begin of its shot, but its end', async () => {
      await pauseAfter(10_000);
      listen(true);
      await advance(1000);
      expect(brew.news()).toEqual([]);
      expect(brew.frames().length).toBe(10);
      await advance(25_000);
      expect(brew.news().map(([, what]) => what)).toEqual([
        'shotEnded',
        'notice',
      ]);
    });

    for (const { over, ms, pause } of [
      { over: 'before the pause', ms: 35_000, pause: 0 },
      { over: 'during the pause', ms: 10_000, pause: 30_000 },
    ]) {
      it(`is told nothing of a shot that was over ${over}, but the next one`, async () => {
        await pauseAfter(ms);
        await advance(pause);
        listen(true);
        await advance(5000);
        expect(brew.told).toEqual([]);
        expect(timers()).toBe(1);

        stub.brew();
        await advance(2000);
        expect(brew.news().map(([when, what]) => [when, what])).toEqual([
          [6100, 'shotStarted'],
        ]);
      });
    }

    it('is told nothing of a shot that was over while its connection was away', async () => {
      await start();
      await advance(10_000);
      stub.loseConnection();
      end();
      await advance(30_000);
      listen(true);
      stub.connectAgain();
      await advance(5000);
      expect(brew.told).toEqual([]);
    });

    it('is told the first shot, where it has seen none before', async () => {
      choice = undefined;
      await pauseAfter(5000);
      listen(true);
      await advance(1000);
      expect(brew.told).toEqual([]);
      stub.brew();
      await advance(35_000);
      expect(brew.news().map(([, what]) => what)).toEqual([
        'shotStarted',
        'shotEnded',
        'notice',
      ]);
    });
  });

  describe('its connection', () => {
    it('is opened where there is none', async () => {
      made();
      listen();
      await advance(1000);
      expect(stub.connections).toBe(1);
      expect(brew.told).toEqual([
        [20, 'reachable'],
        [20, 'awaitsShot', AWAITED],
      ]);
    });

    describe('that the driver has given up before a brew listens', () => {
      beforeEach(async () => {
        await connect();
        expect(machine.isAway()).toBeFalse();
        stub.loseConnection();
        stub.stayAway();
        expect(machine.isAway()).toBeTrue();
      });

      it('is told as soon as it is there again, long before the profile is loaded', async () => {
        stub.loadsFor = 2000;
        listen();
        void machine.start();
        await advance(2000);
        expect(brew.told).toEqual([
          [20, 'reachable'],
          [2000, 'awaitsShot', AWAITED],
        ]);
      });

      it('is no news for a brew that goes on', async () => {
        listen(true);
        await advance(1000);
        expect(machine.isAway()).toBeFalse();
        expect(brew.told).toEqual([]);
      });
    });

    it('is told once when it does not open, and is looked for until the end', async () => {
      made({ unreachable: true });
      listen();
      await advance(10_000);
      expect(brew.told).toEqual([[20, 'unreachable']]);
      // At once, then every three seconds.
      expect(stub.connections).toBe(4);

      end();
      await advance(10_000);
      expect(stub.connections).toBe(4);
      expect(pendingTimers()).toEqual([]);
    });

    it('brings the next shot when it opens later', async () => {
      made({ unreachable: true });
      listen();
      await advance(5000);
      stub.comeBack();
      await advance(3000);
      stub.brew();
      await advance(2000);
      expect(brew.news().slice(1)).toEqual([
        [9120, 'shotStarted', { profile: 'Morning' }, STARTED],
      ]);
    });

    describe('while the attempt of a brew before is still open', () => {
      /** Listens for a second, and then for the next brew. */
      const listenAnew = async () => {
        listen();
        await advance(1000);
        end();
        listen();
      };

      it('is told not to open, and not to be lost a moment later', async () => {
        made({ unreachable: true, connectsAfter: 5000 });
        await listenAnew();
        await advance(3000);
        expect(brew.told).toEqual([[0, 'unreachable']]);
        expect(stub.connections).toBe(1);
      });

      it('brings the next shot once that attempt has found it', async () => {
        made({ connectsAfter: 5000 });
        await listenAnew();
        await advance(5000);
        stub.brew();
        await advance(2000);
        expect(brew.news()).toEqual([
          [0, 'unreachable'],
          [6100, 'shotStarted', { profile: 'Morning' }, STARTED],
        ]);
        expect(stub.connections).toBe(1);
      });
    });

    it('is told at once when it does not open, though a request for the profile hangs', async () => {
      made({ unreachable: true });
      spyOn(driver, 'loadProfileByID').and.returnValue(
        new Promise(() => undefined),
      );
      listen();
      void machine.start();
      await advance(1000);
      expect(brew.told).toEqual([[20, 'unreachable']]);
    });

    it('starts nothing when it opens after the end', async () => {
      made({ connectsAfter: 5000 });
      listen();
      await advance(1000);
      end();
      stub.brew();
      await advance(10_000);
      expect(stub.connected).toBeTrue();
      expect(brew.told).toEqual([]);
    });

    it('is opened again at once where it broke while the profile loaded', async () => {
      await connect();
      stub.loadsFor = 2000;
      listen();
      void machine.start();
      await advance(1000);
      stub.loseConnection();
      stub.stayAway();
      await advance(3000);
      expect(brew.news().map(([when, what]) => [when, what])).toEqual([
        [2000, 'awaitsShot'],
        [2100, 'lost'],
        [3100, 'shotStarted'],
      ]);
    });

    it('tells nothing before the first report', async () => {
      await connect();
      spyOn(driver, 'getActualShotData').and.returnValue(undefined);
      listen(true);
      await advance(1000);
      expect(brew.told).toEqual([]);
      expect(timers()).toBe(1);
    });

    describe('that is lost in the shot', () => {
      beforeEach(async () => {
        await connect();
        await start();
        await advance(10_000);
        stub.loseConnection();
      });

      it('leads to the end of the shot all the same once it is back', async () => {
        await advance(3000);
        stub.connectAgain();
        await advance(25_000);
        expect(brew.news().slice(-2)).toEqual([
          [31_100, 'shotEnded'],
          [31_100, 'notice', ENDED],
        ]);
      });

      it('brings its last report for half a second, then no readings any more', async () => {
        const last = brew.frames().at(-1);
        brew.forget();
        await advance(3000);
        expect(brew.told).toEqual(
          [10_100, 10_200, 10_300, 10_400].map((ms) => [ms, 'frame', last]),
        );
      });

      it('measures nothing for whoever asks after the brew, nor in the next one, until it reports again', async () => {
        await advance(5000);
        expect(brew.news().at(-1)).toEqual([14_000, 'lost']);
        end();
        expect(machine.isAway())
          .withContext('its driver does not notice')
          .toBeFalse();
        expect(machine.standing()).toBeUndefined();

        listen();
        await advance(1000);
        expect(machine.standing()).toBeUndefined();

        stub.connectAgain();
        await advance(100);
        expect(machine.standing().pressure).toBe(9);
      });

      it('measures nothing either where its driver has it again, but no report yet', async () => {
        const isConnected = spyOn(driver, 'isConnected').and.returnValue(false);
        await advance(100);
        end();
        isConnected.and.returnValue(true);
        expect(machine.standing()).toBeUndefined();
      });

      it('is told once nothing new has come for four seconds, and again the next time', async () => {
        brew.forget();
        await advance(10_000);
        expect(brew.news()).toEqual([[14_000, 'lost']]);

        stub.connectAgain();
        await advance(1000);
        stub.loseConnection();
        await advance(10_000);
        expect(brew.news()).toEqual([
          [14_000, 'lost'],
          [25_100, 'lost'],
        ]);
      });

      it('is told at once when the driver has given it up', async () => {
        stub.goAway();
        brew.forget();
        await advance(10_000);
        expect(brew.news()).toEqual([[10_100, 'lost']]);
      });

      it('is looked for on when the driver has given it up, and read once it is there', async () => {
        stub.goAway();
        await advance(8000);
        stub.comeBack();
        brew.forget();
        await advance(3000);
        expect(brew.frames().length).toBeGreaterThan(5);
        const { connections } = stub;
        await advance(12_000);
        expect(brew.news().map(([, what]) => what)).toEqual([
          'shotEnded',
          'notice',
        ]);
        expect(stub.connections).toBe(connections);
      });

      it('makes no shot of the last report for the next brew', async () => {
        end();
        listen();
        await advance(3000);
        expect(brew.told).toEqual([[0, 'awaitsShot', AWAITED]]);
        await advance(2000);
        expect(brew.news().at(-1)).toEqual([4000, 'lost']);
      });
    });

    it('is not told to be lost while it stands and reports the same all the time', async () => {
      await connect();
      listen();
      await advance(60_000);
      expect(brew.told).toEqual([[0, 'awaitsShot', AWAITED]]);
    });

    it('is told while the brew waits once the driver has given it up', async () => {
      await connect();
      listen();
      await advance(2000);
      stub.goAway();
      await advance(1000);
      expect(brew.news().slice(1)).toEqual([[2100, 'lost']]);
    });
  });

  describe('that is listened to', () => {
    beforeEach(() => connect());

    it('runs one timer until the end, and none before and after', async () => {
      expect(timers()).toBe(0);
      await start();
      expect(timers()).toBe(1);
      await advance(10_000);
      expect(timers()).toBe(1);
      const { length } = brew.told;
      end();
      expect(timers()).toBe(0);
      await advance(5000);
      expect(brew.told.length).toBe(length);
    });

    it('runs none once its shot has ended', async () => {
      await start();
      await advance(35_000);
      expect(timers()).toBe(0);
    });

    it('is read once when it is listened to twice, by who came last', async () => {
      stub.brew();
      await advance(2000);
      listen();
      const [first, endFirst] = [brew, end];
      listen();
      await advance(1000);
      expect(timers()).toBe(1);
      expect(first.told).toEqual([]);
      expect(brew.frames().length).toBe(10);

      endFirst();
      await advance(1000);
      expect(brew.frames().length).toBe(20);
    });
  });
});
