import { SCALE_TIMER_COMMAND } from '../../classes/devices/bluetoothDevice';
import { ScaleType } from '../../classes/devices/types';
import { advance, useFakeClock } from '../../test-utils/fake-clock';
import { DEVICE_SILENCE_MS } from '../rules/deviceSilenceHint';
import type { ScaleLink, ScaleListener, SilentScale } from '../scale-link';
import {
  DELAY,
  linkScale,
  listenersOf,
  NOBODY,
  SayingScale,
} from './linked-scale';
import { RecordedScale, SET_BACK } from './recorded-devices';

const { START, STOP, RESET } = SCALE_TIMER_COMMAND;

/** What the link tells of its scale; what it tells the scale is in scale-link-commands.spec.ts. */
describe('ScaleLink', () => {
  useFakeClock();

  let scale: SayingScale;
  let link: ScaleLink;
  let app: ReturnType<typeof linkScale>['app'];
  let heard: string[];
  let connect: ReturnType<typeof linkScale>['connect'];
  let goUnnoticed: ReturnType<typeof linkScale>['goUnnoticed'];
  let listen: ReturnType<typeof linkScale>['listen'];

  const begin = (first: SayingScale | null) =>
    ({ link, app, heard, connect, goUnnoticed, listen } = linkScale(first));

  beforeEach(() => {
    scale = new SayingScale();
    begin(scale);
  });

  // The fake clock fails a test that leaves something waiting.
  afterEach(() => link.dispose());

  it('knows whether a scale is there, what it can do and what it shows', () => {
    const facts = () => [
      link.connected(),
      link.readsConnected(),
      link.canTare(),
      link.twoWeights(),
      link.type(),
      link.weight(),
    ];
    scale.weigh(12.3);
    expect(facts()).toEqual([true, true, true, false, ScaleType.DECENT, 12.3]);

    const type = ScaleType.BLACKCOFFEE;
    const other = new SayingScale('other', { twoCells: true, type });
    other.supportsTaring = false;
    connect(other);
    expect(facts()).toEqual([true, true, false, true, type, 0]);

    connect(null);
    expect(facts()).toEqual([false, false, false, false, undefined, 0]);
  });

  describe('hands a reading on', () => {
    it('to each listener as far as it asks, until it has heard enough', () => {
      const cells = new RecordedScale('scale', { twoCells: true });
      connect(cells);
      const seen: unknown[] = [];
      const ends = [
        link.read({
          weight: (reading) => seen.push(reading),
          secondWeight: ({ actual }) => seen.push(`second ${actual}`),
        }),
        link.read({
          button: (command) => seen.push(command),
          tared: () => seen.push('tared'),
        }),
      ];
      const use = () => {
        cells.put({ brew: 20, secondCell: 8 });
        cells.report();
        [START, STOP, RESET, null].forEach((button) =>
          cells.pressButton(button),
        );
        cells.tareEvent.emit(undefined);
      };

      use();
      expect(seen).toEqual([
        jasmine.objectContaining({
          actual: 20,
          old: 0,
          smoothed: 6,
          oldSmoothed: 0,
          notMutatedWeight: 20,
        }),
        'second 8',
        START,
        STOP,
        RESET,
        null,
        'tared',
      ]);

      ends.forEach((end) => end());
      use();
      expect(seen.length).toBe(7);
    });

    it('from one subscription at the scale, and none when nobody listens', () => {
      const all: ScaleListener = {
        weight: () => undefined,
        secondWeight: () => undefined,
        button: () => undefined,
        tared: () => undefined,
        silent: () => undefined,
      };
      const ends = [link.read(all), link.read(all), listen('view')];
      expect(listenersOf(scale)).toEqual({
        weight: 1,
        secondWeight: 1,
        button: 1,
        tared: 1,
      });

      ends.forEach((end) => end());
      expect(listenersOf(scale)).toEqual(NOBODY);
    });

    it('to who listened before the scale came, and again once it is back', () => {
      begin(null);
      listen('view');
      scale.weigh(1);

      expect(connect(scale)).toBeTrue();
      scale.weigh(2);
      expect(connect(null)).toBeFalse();
      scale.weigh(3);
      const again = new SayingScale();
      connect(again);
      // A connection can be told of twice.
      connect(again);
      scale.weigh(4);
      again.weigh(5);

      expect(heard).toEqual(['view 2', 'view 5']);
      expect(listenersOf(scale)).toEqual(NOBODY);
    });

    it('from one listener to the next in the order they were added', async () => {
      const endView = listen('view');
      link.waitFor(
        () => 5,
        () => heard.push('starts'),
      );
      const settling = link.settleAtZero();
      await advance(DELAY);
      scale.weigh(5);
      expect(heard).toEqual(['view 0', 'view 5', 'starts']);

      // Whoever ends and begins to listen anew comes last.
      heard.length = 0;
      listen('recording');
      endView();
      listen('view');
      scale.weigh(6);
      expect(heard).toEqual(['recording 6', 'view 6']);

      link.dispose();
      await settling;
    });

    it('to nobody who is added by it, nor to who is ended by it', () => {
      listen('first', {
        weight: ({ actual }) => {
          heard.push(`first ${actual}`);
          endSecond();
          listen('third');
        },
      });
      const endSecond = listen('second');

      scale.weigh(1, 2);
      expect(heard).toEqual(['first 1', 'first 2', 'third 2']);
    });

    it('after the 0 g of a tare that one listener answers it with', async () => {
      listen('page', {
        weight: ({ actual }) => {
          heard.push(`page ${actual}`);
          if (actual > 0) {
            void link.tare();
          }
        },
      });
      listen('view');
      scale.weigh(200);

      expect(heard).toEqual(['page 200', 'page 0', 'view 0', 'view 200']);
      await advance(DELAY);
    });

    it('to the others as well when one of them fails', async () => {
      listen('view', {
        weight: () => {
          throw new Error('no graph');
        },
      });
      listen('recording');
      scale.weigh(1);

      expect(heard).toEqual(['recording 1']);
      // The error is reported on its own.
      await expectAsync(advance()).toBeRejectedWithError('no graph');
    });
  });

  describe('keeps the scale of a recording', () => {
    let other: SayingScale;

    beforeEach(() => {
      other = new SayingScale('other');
      app.twoScales = true;
      listen('view');
    });

    it('over a loss and a pause where two are set up, until it is released', () => {
      link.holdForRecording();
      connect(null);

      expect(connect(other)).toBeFalse();
      link.holdForRecording();
      other.weigh(1);
      expect(heard).toEqual([]);

      const back = new SayingScale('SCALE');
      expect(connect(back)).toBeTrue();
      back.weigh(2);
      expect(connect(other)).toBeFalse();
      back.weigh(3);
      expect(heard).toEqual(['view 2']);

      link.releaseRecording();
      other.weigh(4);
      expect(heard).toEqual(['view 2', 'view 4']);
    });

    it('not where only one is set up: every one that connects is read', () => {
      app.twoScales = false;
      link.holdForRecording();
      expect(connect(other)).toBeTrue();
      other.weigh(1);
      expect(heard).toEqual(['view 1']);
    });

    it('also when it began without one, until it goes on after a pause', () => {
      connect(null);
      link.holdForRecording();
      expect(connect(scale)).toBeFalse();
      scale.weigh(1);

      link.holdForRecording();
      scale.weigh(2);
      expect(heard).toEqual(['view 2']);
      expect(connect(other)).toBeFalse();
    });

    it('that the app still looked for when it began', () => {
      app.awaited = 'other';
      connect(null);
      link.holdForRecording();
      expect(connect(scale)).toBeFalse();
      expect(connect(other)).toBeTrue();
    });
  });

  describe('knows whether a scale takes part in the recording', () => {
    /** Whether one does, and whether it weighs on two cells. */
    const facts = () => [link.inRecording(), link.twoWeights()];

    beforeEach(() => begin(new SayingScale('scale', { twoCells: true })));

    it('also once it is lost, until the release', () => {
      expect(facts())
        .withContext('before the recording')
        .toEqual([false, true]);
      link.holdForRecording();
      connect(null);
      expect(facts()).toEqual([true, true]);

      link.releaseRecording();
      expect(facts()).toEqual([false, false]);
    });

    it('as soon as one joins that connects later', () => {
      connect(null);
      link.holdForRecording();
      expect(facts()).toEqual([false, false]);

      connect(scale);
      connect(null);
      expect(facts()).toEqual([true, false]);
    });

    it('which none does that it does not read', () => {
      app.twoScales = true;
      connect(null);
      link.holdForRecording();
      expect(connect(scale)).toBeFalse();
      expect(link.inRecording()).toBeFalse();
    });
  });

  describe('has the weight of the brew from the scale', () => {
    /** Whether the brew has its weight from it, whether it can be tared and whether nothing was heard of it. */
    const facts = () => [link.weighs(), link.canTare(), link.unheard()];
    const WEIGHS = [true, true, false];
    const AWAY = [false, false, false];
    const UNHEARD = [false, false, true];

    it('as soon as one is there, as long as nothing is recorded', () => {
      begin(null);
      expect(facts()).toEqual(AWAY);
      connect(scale);
      expect(facts()).toEqual(WEIGHS);
      link.holdForRecording();
      expect(facts()).withContext('it was there before').toEqual(WEIGHS);
    });

    it('but from one that joins a recording only once it has sent one', () => {
      link.holdForRecording();
      connect(null);
      expect(facts()).toEqual(AWAY);

      const back = new SayingScale();
      connect(back);
      expect(facts()).toEqual(UNHEARD);
      // A pause changes nothing of that.
      link.holdForRecording();
      expect(facts()).toEqual(UNHEARD);

      back.weigh(0);
      expect(facts()).toEqual(WEIGHS);
      link.holdForRecording();
      expect(facts()).toEqual(WEIGHS);
      expect(listenersOf(back)).toEqual(NOBODY);
    });

    for (const isSource of [true, false]) {
      const whose = isSource ? 'its weight' : 'nothing, as its machine weighs';
      it(`and lacks ${whose}, where one has come back silent`, () => {
        begin(null);
        app.isSource = isSource;
        connect(scale);
        link.holdForRecording();
        expect(link.leavesGap()).toBeFalse();
        connect(null);
        connect(new SayingScale());
        expect(link.unheard()).toBeTrue();
        expect(link.leavesGap()).toBe(isSource);
      });
    }

    it('for whoever hears that first one already', () => {
      connect(null);
      link.holdForRecording();
      const back = new SayingScale();
      connect(back);
      const heardWith: boolean[] = [];
      link.read({ weight: () => heardWith.push(link.weighs()) });
      back.weigh(1);
      expect(heardWith).toEqual([true]);
    });

    it('from an unheard one no earlier when the recording is released and the next one begins', () => {
      link.holdForRecording();
      const back = new SayingScale();
      connect(back);
      link.releaseRecording();
      expect(facts()).withContext('nothing is recorded').toEqual(UNHEARD);
      link.holdForRecording();
      expect(facts()).withContext('the next one').toEqual(UNHEARD);

      back.weigh(0);
      expect(facts()).toEqual(WEIGHS);
      expect(listenersOf(back)).toEqual(NOBODY);
    });

    it('not with the 0 g that its driver answers a tare with, which nobody hears', async () => {
      // What the connection before was told does not count.
      void link.tare();
      link.holdForRecording();
      const back = new SayingScale();
      connect(back);
      link.releaseRecording();
      listen('view');
      for (const context of ['a reset', 'the next one']) {
        void link.setBack();
        await advance(3 * DELAY);
        expect(facts()).withContext(context).toEqual(UNHEARD);
      }
      expect(back.commands).toEqual([...SET_BACK, ...SET_BACK]);

      back.weigh(0);
      expect(facts()).toEqual(WEIGHS);
      expect(heard).toEqual(['view 0']);
    });

    it('with its first one also when that comes before its driver has answered', async () => {
      link.holdForRecording();
      const back = new SayingScale();
      spyOn(back, 'tare').and.resolveTo();
      connect(back);
      link.releaseRecording();
      void link.tare();
      back.weigh(0.1);
      expect(facts()).toEqual(WEIGHS);
      await advance(DELAY);
    });

    it('at once from one that connects, or is read, only after the recording', () => {
      app.twoScales = true;
      link.holdForRecording();
      connect(new SayingScale());
      connect(null);
      link.releaseRecording();
      connect(new SayingScale());
      expect(facts()).toEqual(WEIGHS);

      link.holdForRecording();
      connect(new SayingScale('other'));
      link.releaseRecording();
      expect(facts()).toEqual(WEIGHS);
    });

    it('never from another one than that of the recording', () => {
      app.twoScales = true;
      link.holdForRecording();
      const other = new SayingScale('other');
      connect(other);
      expect(facts()).toEqual(AWAY);
      other.weigh(1);
      expect(facts()).toEqual(AWAY);
    });

    it('and waits for none once it is disposed of', () => {
      link.holdForRecording();
      const back = new SayingScale();
      connect(back);
      link.dispose();
      expect(listenersOf(back)).toEqual(NOBODY);
    });
  });

  describe('says for a machine whether the connected scale has sent a weight', () => {
    beforeEach(() => void listen('view'));

    it('recorded or not, and with each connection anew', () => {
      expect(link.hasWeighed()).toBeFalse();
      scale.weigh(0);
      expect(link.hasWeighed()).toBeTrue();

      link.holdForRecording();
      const back = new SayingScale();
      connect(null);
      expect(link.hasWeighed()).toBeFalse();
      connect(back);
      link.releaseRecording();
      expect(link.hasWeighed()).toBeFalse();
      back.weigh(3);
      expect(link.hasWeighed()).toBeTrue();
      link.holdForRecording();
      expect(link.hasWeighed()).toBeTrue();
    });

    it('not with the 0 g that its driver answers a tare with, which everyone hears', async () => {
      void link.setBack();
      await advance(3 * DELAY);
      expect(heard).toEqual(['view 0']);
      expect(link.hasWeighed()).toBeFalse();

      scale.weigh(0);
      expect(link.hasWeighed()).toBeTrue();
      void link.tare();
      await advance(DELAY);
      expect(heard).toEqual(['view 0', 'view 0', 'view 0']);
    });

    it('never of another one than that of the recording', () => {
      app.twoScales = true;
      link.holdForRecording();
      const other = new SayingScale('other');
      connect(other);
      other.weigh(1);
      expect(link.hasWeighed()).toBeFalse();
    });
  });

  it('says for how long it has heard the scale without a break', async () => {
    void listen('view');
    await advance(2000);
    expect(link.heardFor()).withContext('before its first weight').toBe(0);
    scale.weigh(1);
    await advance(2000);
    scale.weigh(2);
    expect(link.heardFor()).toBe(2000);

    connect(null);
    expect(link.heardFor()).withContext('while it is away').toBe(0);
    const back = new SayingScale();
    connect(back);
    await advance(1000);
    expect(link.heardFor()).withContext('back, and silent').toBe(0);
    back.weigh(2);
    await advance(500);
    expect(link.heardFor()).toBe(500);
  });

  it('has a scale that connects later smooth from its first weight on, not the one it began with', () => {
    const smoothed: number[] = [];
    const smoothedAlso: number[] = [];
    link.read({
      weight: (reading) => smoothed.push(+reading.smoothed.toFixed(2)),
      secondWeight: (reading) =>
        smoothedAlso.push(+reading.smoothed.toFixed(2)),
    });
    scale.weigh(10);
    expect(smoothed).toEqual([3]);

    connect(null);
    const back = new RecordedScale('scale', { twoCells: true });
    connect(back);
    for (const grams of [100, 110]) {
      back.put({ brew: grams, secondCell: grams / 2 });
      back.report();
    }
    expect(smoothed).toEqual([3, 100, 103]);
    expect(smoothedAlso).toEqual([50, 51.5]);
  });

  describe('has the scale smooth from 0 g', () => {
    let smoothed: number[];
    /** The first of them is smoothed from 0 g: three tenths of it. */
    const smoothedOf = (...weights: number[]) => {
      smoothed = [];
      scale.weigh(...weights);
      return smoothed.map((grams) => +grams.toFixed(2));
    };

    beforeEach(() => {
      link.read({ weight: (reading) => smoothed.push(reading.smoothed) });
    });

    it('when a recording begins or goes on with nothing on it, else from what lies there', () => {
      expect(smoothedOf(100, 0)).toEqual([30, 21]);
      link.holdForRecording();
      expect(smoothedOf(10)).toEqual([3]);
      link.holdForRecording();
      expect(smoothedOf(10)).toEqual([5.1]);
    });

    it('when the filter asks for it', () => {
      link.read({
        weight: ({ actual }) => link.apply({ resetSmoothing: actual === 0 }),
      });
      expect(smoothedOf(100, 0, 10)).toEqual([30, 21, 3]);

      connect(null);
      expect(() => link.apply({ resetSmoothing: true })).not.toThrow();
    });
  });

  describe('weighs one of two cups twice', () => {
    beforeEach(() => {
      listen('view');
    });

    it('for everyone, also once the scale is back', () => {
      scale.weigh(10);
      link.doubleWeight(true);
      scale.weigh(10);
      connect(null);
      const again = new SayingScale();
      connect(again);
      again.weigh(11);
      link.doubleWeight(false);
      again.weigh(11);
      expect(heard).toEqual(['view 10', 'view 20', 'view 22', 'view 11']);
    });

    it('for the recording only: not at a scale that is read once it is released', () => {
      app.twoScales = true;
      link.holdForRecording();
      link.doubleWeight(true);
      const other = new SayingScale('other');
      connect(other);

      link.releaseRecording();
      other.weigh(10);
      expect(heard).toEqual(['view 10']);
      expect(link.weight()).toBe(10);
    });

    it('at the scale of the recording until it is told otherwise, also after the release', () => {
      link.holdForRecording();
      link.doubleWeight(true);
      link.releaseRecording();
      scale.weigh(10);
      link.doubleWeight(false);
      scale.weigh(10);
      expect(heard).toEqual(['view 20', 'view 10']);
    });
  });

  describe('tells of a silent scale', () => {
    const silences = () => heard.filter((entry) => entry === 'silent').length;
    const watchSilence = () =>
      listen('view', { silent: () => heard.push('silent') });

    it('once, five seconds after someone began to listen', async () => {
      await advance(3000);
      watchSilence();
      await advance(DEVICE_SILENCE_MS - 1);
      expect(silences()).toBe(0);
      await advance(1 + 2 * DEVICE_SILENCE_MS);
      expect(silences()).toBe(1);
    });

    it('by its name and its kind, also when it is gone by then and nobody has told the link', async () => {
      const told: SilentScale[] = [];
      link.read({ silent: (silent) => told.push(silent) });
      goUnnoticed();
      await advance(DEVICE_SILENCE_MS);
      expect(told.map(({ device_name }) => device_name)).toEqual([
        scale.device_name,
      ]);
      expect(told[0].getScaleType()).toBe(ScaleType.DECENT);
    });

    it('to each listener after its own five seconds, whenever it began', async () => {
      const waited: number[] = [];
      for (let listeners = 0; listeners < 3; listeners++) {
        const since = Date.now();
        link.read({ silent: () => waited.push(Date.now() - since) });
        await advance(3000);
      }
      await advance(DEVICE_SILENCE_MS);
      expect(waited).toEqual(Array<number>(3).fill(DEVICE_SILENCE_MS));
    });

    it('not when it has sent a weight, nor who listens no longer', async () => {
      const end = watchSilence();
      await advance(DEVICE_SILENCE_MS - 1);
      scale.weigh(0);
      await advance(DEVICE_SILENCE_MS);
      expect(silences()).toBe(0);

      end();
      watchSilence()();
      await advance(DEVICE_SILENCE_MS);
      expect(silences()).toBe(0);
    });

    describe('that has fallen silent in a recording', () => {
      const RESTS_MS = DEVICE_SILENCE_MS + 100;
      /** It weighs the same, ten times a second. */
      const rest = async (ms = RESTS_MS, used = scale) => {
        for (let passed = 0; passed < ms; passed += 100) {
          used.weigh(20);
          await advance(100);
        }
      };
      const pass = (seconds: number) => {
        for (let second = 0; second < seconds; second++) {
          link.secondPassed();
        }
      };

      beforeEach(() => watchSilence());

      it('once, where it also sends at rest, and counts as away until its next weight', async () => {
        await rest();
        link.holdForRecording();
        pass(5);
        expect([silences(), link.weighs()]).toEqual([0, true]);
        pass(5);
        expect([silences(), link.leavesGap(), link.hasWeighed()]).toEqual([
          1,
          true,
          false,
        ]);

        scale.weigh(31);
        expect(link.weighs()).toBeTrue();
        expect(scale.getSmoothedWeight()).toBe(31);

        pass(6);
        void link.tare();
        expect(link.weighs()).withContext('its driver answers').toBeFalse();
      });

      for (const [which, speak] of [
        ['only sends what changes', () => scale.weigh(1, 2, 3)],
        ['has repeated a weight for a moment only', () => rest(3000)],
        [
          'says something now and then',
          async () => {
            for (let i = 0; i < 5; i++) {
              scale.weigh(20);
              await advance(2000);
            }
          },
        ],
      ] as const) {
        it(`not of one that ${which}`, async () => {
          await speak();
          link.holdForRecording();
          pass(60);
          expect([silences(), link.weighs()]).toEqual([0, true]);
        });
      }

      it('not without a recording, nor where a machine weighs the brew', async () => {
        await rest();
        pass(10);
        app.isSource = false;
        link.holdForRecording();
        pass(10);
        expect([silences(), link.weighs()]).toEqual([0, true]);
      });

      it('no sooner after a pause than after a weight', async () => {
        await rest();
        link.holdForRecording();
        pass(4);
        link.holdForRecording();
        pass(5);
        expect(silences()).toBe(0);
        scale.weigh(20);
        pass(5);
        expect(silences()).toBe(0);
      });

      it('also on a new connection, of which it is known by then', async () => {
        await rest();
        link.holdForRecording();
        connect(null);
        const back = new SayingScale();
        connect(back);
        back.weigh(21);
        pass(6);
        expect(silences()).toBe(1);
      });

      it('not of one that says once what the scale before it has repeated', async () => {
        await rest();
        link.holdForRecording();
        const other = new SayingScale('other');
        connect(other);
        other.weigh(20);
        pass(60);
        expect([silences(), link.weighs()]).toEqual([0, true]);
      });
    });

    it('with each connection anew, and never without one', async () => {
      begin(null);
      watchSilence();
      await advance(DEVICE_SILENCE_MS);
      connect(scale);
      await advance(DEVICE_SILENCE_MS - 1);
      connect(null);
      await advance(DEVICE_SILENCE_MS);
      expect(silences()).toBe(0);

      connect(new SayingScale());
      await advance(DEVICE_SILENCE_MS);
      expect(silences()).toBe(1);
    });
  });

  it('says and hears nothing more once it is disposed of, whatever connects', async () => {
    const listenToAll = () => {
      link.read({
        weight: () => heard.push('weight'),
        secondWeight: () => heard.push('second weight'),
        button: () => heard.push('button'),
        tared: () => heard.push('tared'),
        silent: () => heard.push('silent'),
      });
      link.waitFor(
        () => 1,
        () => heard.push('starts'),
      );
    };
    const use = (used: SayingScale) => {
      used.weigh(10);
      used.pressButton(null);
      used.tareEvent.emit(undefined);
    };
    listenToAll();
    link.doubleWeight(true);

    link.dispose();
    link.dispose();

    use(scale);
    expect(scale.getWeight()).withContext('no longer doubled').toBe(10);
    expect(listenersOf(scale)).toEqual(NOBODY);

    const next = new SayingScale('scale', { twoCells: true });
    connect(next);
    link.holdForRecording();
    listenToAll();
    use(next);
    await advance(DEVICE_SILENCE_MS);
    expect(heard).toEqual([]);
    expect(listenersOf(next)).toEqual(NOBODY);
  });
});
