import { SCALE_TIMER_COMMAND } from '../../classes/devices/bluetoothDevice';
import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import type { ISettings } from '../../interfaces/settings/iSettings';
import { FakeThermometer } from '../../stores/devices/__tests__/fake-devices';
import { advance, useFakeClock } from '../../test-utils/fake-clock';
import { BREW_FORM, STORED_BREW, type BrewMode } from '../brew-modes';
import type { BrewEvent, Shot } from '../brew-session';
import type { FormerForm } from '../former-form';
import { MeticulousBrewMachine } from '../machines/meticulous';
import { SanremoBrewMachine } from '../machines/sanremo';
import type { StartCause } from '../rules/start-rules';
import { DELAY } from './linked-scale';
import { RecordedPressure, RecordedScale, SET_BACK } from './recorded-devices';
import { SessionByHand } from './session-by-hand';

const { METICULOUS, SANREMO_YOU } = PreparationDeviceType;

/**
 * What lies between asking for a start and the clock. What each device is told by then, and which
 * of them can start a brew, is in the specs of whole brews.
 */
const START_FAILED: BrewEvent = {
  kind: 'notice',
  key: 'PREPARATION_DEVICE.SHOT_START_FAILED',
  tone: 'toast',
};

describe('A brew session that starts', () => {
  let hand: SessionByHand;
  let scale: RecordedScale;
  let told: BrewEvent[];
  /** What happens, in turn. */
  let happened: string[];
  let form: { showsTime: boolean };
  /** The seconds each time that the form was told of another time. */
  let formHas: number[];
  let isAway: boolean;
  /** Milliseconds until the message over the app is there, and until it has gone. */
  let message: { comes: number; goes: number };

  useFakeClock();

  beforeEach(() => {
    isAway = false;
    const part = SanremoBrewMachine.prototype;
    spyOn(part, 'listen').and.returnValue(() => undefined);
    spyOn(part, 'start').and.callFake(() => {
      happened.push('machine: start');
      return Promise.resolve();
    });
    spyOn(MeticulousBrewMachine.prototype, 'listen').and.returnValue(
      () => undefined,
    );
    open();
  });

  afterEach(() => hand.run.dispose());

  function open(
    settings: Partial<ISettings> = {},
    mode: BrewMode = BREW_FORM,
  ): void {
    hand?.run.dispose();
    [told, happened, formHas] = [[], [], []];
    form = { showsTime: true };
    message = { comes: 0, goes: 0 };
    hand = new SessionByHand({
      mode,
      settings: {
        bluetooth_command_delay: DELAY,
        bluetooth_scale_tare_on_start_timer: true,
        ...settings,
      },
      cover: async (work, secondsLeft) => {
        happened.push(`covered ${secondsLeft ?? ''}`.trim());
        await takes(message.comes);
        await work();
        await takes(message.goes);
        happened.push('uncovered');
      },
      clockSetBySession: () => formHas.push(hand.run.clock.now().seconds),
      countsDown: (secondsLeft) => happened.push(`still ${secondsLeft}`),
      showsTime: () => form.showsTime,
    });
    hand.run.follow({
      isSetBack: () => Promise.resolve(),
    } as FormerForm);
    scale = new RecordedScale();
    hand.run.events$.subscribe((event) => {
      told.push(event);
      happened.push(event.kind);
    });
  }

  const takes = (ms: number) =>
    ms > 0
      ? new Promise<void>((resolve) => setTimeout(resolve, ms))
      : undefined;
  const connectSanremo = (selectedMode = SanremoYOUMode.MANUAL_CONTROLLING) =>
    hand.connectMachine({
      type: SANREMO_YOU,
      connected: true,
      driver: {
        hasStatus: () => true,
        getShotReference: () => ({ kind: 'unknown' }),
        getActualShotData: () => ({ statusPhase: 0 }),
      },
      params: { selectedMode },
    });
  /** It weighs the brew itself. Without a profile somebody starts it there. */
  const connectMeticulous = (params: object = {}) =>
    hand.connectMachine({
      type: METICULOUS,
      connected: true,
      driver: { isConnected: () => !isAway },
      params,
    });
  const phase = () => hand.run.state().phase;
  /** Something lies on it, which the start takes off. */
  const putCup = (on = scale) => {
    hand.connect(on);
    on.put({ vessel: 250 });
    on.report();
  };
  /** As many readings as a tare is waited for. */
  const showZero = async () => {
    await advance(DELAY);
    for (let reading = 0; reading < 3; reading++) {
      scale.report();
      await advance(DELAY);
    }
  };

  it('does so in one pass, whose clock runs once each device has its start', async () => {
    connectSanremo();
    hand.run.events$.subscribe(() =>
      happened.push(`runs: ${hand.run.clock.status().running}`),
    );

    await hand.run.start('button');

    expect(happened.filter((line) => !line.startsWith('Brew'))).toEqual([
      'started',
      'runs: false',
      'machine: start',
    ]);
    expect(phase()).toBe('running');
    expect(hand.run.clock.status().running).toBeTrue();
  });

  it('waits after a tap until the scale shows 0 g, and says so by then', async () => {
    putCup();

    void hand.run.start('button');
    await advance();
    expect(phase()).toBe('starting');
    expect(hand.run.busy()).toEqual({ why: 'scale' });
    expect(scale.commands).toEqual(['TARE']);

    await showZero();
    expect(phase()).toBe('running');
    expect(hand.run.busy()).toBeNull();
    expect(happened).toEqual(['covered', 'uncovered', 'started']);
  });

  it('is the first who asks for it, whoever asks while that gets ready or runs', async () => {
    putCup();
    void hand.run.start('button');
    await hand.run.start('scaleButton');
    await hand.run.waitForScale();
    await showZero();

    await hand.run.start('temperature');
    await hand.run.waitForScale();
    expect(told).toEqual([{ kind: 'started', by: 'button' }]);
  });

  describe('beside a form without its time', () => {
    for (const cause of [
      'pressure',
      'temperature',
      'scaleWeight',
      'button',
    ] as const) {
      it(`does nothing for ${cause}`, async () => {
        form.showsTime = false;
        await hand.run.start(cause);
        expect(told).toEqual([]);
        expect(phase()).toBe('before');
      });
    }
  });

  describe('over a time that stands there', () => {
    const show = (seconds: number) =>
      hand.run.clock.show({ seconds, milliseconds: 300 });
    const start = async (by: StartCause = 'button') => {
      void hand.run.start(by);
      await advance();
    };

    it('counts from 0 where that is of the last brew', async () => {
      show(25);
      hand.connect(scale);
      await start('scaleButton');
      expect(phase()).toBe('running');
      expect(hand.run.clock.now()).toEqual({ seconds: 0, milliseconds: 0 });
    });

    it('goes on from it where no device measures the brew', async () => {
      hand.run.load({ measured: { time: { seconds: 25, milliseconds: 0 } } });
      await start();
      expect(phase()).toBe('running');
      expect(hand.run.clock.now().seconds).toBe(25);
      expect(formHas).toEqual([25]);
    });

    for (const [of, stand] of [
      [
        'of an imported shot',
        () =>
          hand.run.load({
            measured: { time: { seconds: 25, milliseconds: 0 } },
          }),
      ],
      [
        'that somebody has entered',
        () => hand.run.enterTime({ seconds: 25, milliseconds: 0 }),
      ],
      [
        'stored with an edited brew',
        () => {
          open({}, STORED_BREW);
          show(25);
        },
      ],
    ] as const) {
      it(`refuses it ${of} beside a scale or a machine that reports its shot, until that is reset`, async () => {
        stand();
        const before = phase();
        hand.connect(scale);
        await start();
        hand.connect(null);
        connectSanremo();
        await start();

        expect(told).toEqual([
          { kind: 'startRefused', why: 'lockedByDevice' },
          { kind: 'startRefused', why: 'lockedByMachine' },
        ]);
        expect(phase()).toBe(before);
        expect(hand.run.clock.now().seconds).toBe(25);

        void hand.run.reset();
        await start();
        expect(phase()).toBe('running');
      });
    }
  });

  describe('with a delay in the settings', () => {
    const delayed = (settings: Partial<ISettings> = {}) =>
      open({
        brew_timer_start_delay_active: true,
        brew_timer_start_delay_time: 3,
        ...settings,
      });

    it('counts that down after a tap', async () => {
      delayed();
      void hand.run.start('button');
      await advance(1000);
      expect(hand.run.busy()).toEqual({
        why: 'delay',
        key: 'STARTING_IN',
        secondsLeft: 2,
      });
      await advance(1999);
      expect(phase()).toBe('starting');

      await advance(1);
      expect(phase()).toBe('running');
      expect(happened).toEqual([
        'covered 3',
        'still 2',
        'still 1',
        'started',
        'uncovered',
      ]);
    });

    it('waits for the shot of a machine at once, which can begin there before that would be over', async () => {
      delayed({ bluetooth_scale_tare_on_start_timer: false });
      connectSanremo(SanremoYOUMode.LISTENING);
      void hand.run.start('button');
      await advance();
      expect(phase()).toBe('waiting');
      expect(hand.run.busy()).toBeNull();
    });

    it('counts that down where such a machine is away, as nobody waits for it', async () => {
      delayed({ bluetooth_scale_tare_on_start_timer: false });
      connectMeticulous();
      isAway = true;
      void hand.run.start('button');
      await advance(1000);
      expect(hand.run.busy()?.why).toBe('delay');
    });

    it('begins once that is over, not only once the message about it has gone', async () => {
      delayed();
      message = { comes: 200, goes: 300 };
      void hand.run.start('button');
      await advance(3000);
      expect(phase()).toBe('running');
      expect(hand.run.busy()).toBeNull();
      expect(happened).not.toContain('uncovered');

      await advance(300);
      expect(happened).toContain('uncovered');
      expect(hand.run.clock.status().running).toBeTrue();
    });

    it('has none where a device has started it', async () => {
      delayed();
      await hand.run.start('pressure');
      expect(phase()).toBe('running');
    });

    it('goes without a machine that has gone by its end', async () => {
      // One that weighs the brew, which only a scale can do in its place.
      delayed({ bluetooth_scale_tare_on_start_timer: false });
      connectMeticulous({ chosenProfileId: 'a profile' });
      hand.connect(scale);
      expect(hand.run.sources().weight).toBe('machine');

      void hand.run.start('button');
      await advance(2000);
      isAway = true;
      await advance(1000);
      expect(hand.run.sources().weight).toBe('scale');
      expect(phase()).toBe('running');
    });
  });

  it('sets the scale back first that a machine out of reach had stood in for, once', async () => {
    connectMeticulous();
    isAway = true;
    hand.connect(scale);
    spyOn(hand.run.parts.scaleLink, 'needsSetBack').and.returnValue(true);
    const setBack = spyOn(
      hand.run.parts.scaleLink,
      'sourcesChanged',
    ).and.resolveTo(true);

    await hand.run.start('button');
    expect(setBack).toHaveBeenCalledTimes(1);
    expect(happened.slice(0, 3)).toEqual(['covered', 'uncovered', 'waiting']);
  });

  describe('with the first weight', () => {
    const listen = async () => {
      void hand.run.waitForScale();
      await advance(SET_BACK.length * DELAY);
    };

    beforeEach(() => {
      open({
        bluetooth_scale_listening_threshold_active: true,
        bluetooth_scale_listening_threshold_start: 1,
      });
      hand.connect(scale);
    });

    it('waits for it from the tap on, and hears it once the scale is set back', async () => {
      void hand.run.waitForScale();
      expect(hand.run.state()).toEqual({ phase: 'waiting', for: 'scale' });
      expect(hand.run.busy()).toEqual({ why: 'scale' });

      await advance(SET_BACK.length * DELAY);
      expect(scale.commands).toEqual(SET_BACK);
      expect(hand.run.busy()).toBeNull();
      expect(happened).toEqual(['reset', 'waiting', 'covered', 'uncovered']);
    });

    it('begins once at what the settings ask for', async () => {
      await listen();
      scale.put({ brew: 0.4 });
      scale.report();
      await advance();
      expect(phase()).toBe('waiting');

      scale.put({ brew: 1.2 });
      scale.report();
      scale.report();
      await advance();
      expect(told.filter(({ kind }) => kind === 'started')).toEqual([
        { kind: 'started', by: 'scaleWeight', waitedFor: 'scale' },
      ]);
    });

    it('waits for it once, however often that is asked for', async () => {
      void hand.run.waitForScale();
      await listen();
      await advance(1000);
      scale.put({ brew: 5 });
      scale.report();
      await advance();
      expect(told.filter(({ kind }) => kind === 'started').length).toBe(1);
    });

    it('is given up where another scale has come before it was set back, which was not tared', async () => {
      void hand.run.waitForScale();
      await advance(DELAY);
      hand.connect(new RecordedScale('other'));
      await advance(SET_BACK.length * DELAY);
      expect(phase()).toBe('before');
    });

    for (const [when, ms] of [
      ['while the scale is set back', DELAY],
      ['while it listens', SET_BACK.length * DELAY],
    ] as const) {
      it(`is waited for no more ${when} once nobody wants it, or a machine begins the shot`, async () => {
        for (const end of [
          () => hand.run.stopWaiting(),
          () => {
            connectSanremo();
            hand.run.followSources();
          },
        ]) {
          void hand.run.waitForScale();
          await advance(ms);
          end();
          expect(phase()).toBe('before');
          expect(hand.run.busy()).toBeNull();

          await advance(SET_BACK.length * DELAY);
          scale.put({ brew: 20 });
          scale.report();
          await advance();
          expect(phase()).toBe('before');
          scale.put({ brew: 0 });
        }
      });
    }

    it('needs it no more once somebody has started the brew by then', async () => {
      await listen();
      await hand.run.start('startNow');
      hand.run.stop('button');
      scale.put({ brew: 20 });
      scale.report();
      await advance();
      expect(phase()).toBe('done');
    });

    it('is over where it fails, but not the one that somebody asks for after it', async () => {
      const tareShows = spyOn(hand.run.parts.scaleLink, 'untilTareShows');
      tareShows.and.rejectWith(new Error('gone'));
      const failed = expectAsync(hand.run.waitForScale()).toBeRejectedWithError(
        'gone',
      );
      await advance(SET_BACK.length * DELAY);
      await failed;
      expect(phase()).toBe('before');
      expect(hand.run.busy()).toBeNull();

      tareShows.and.callThrough();
      await listen();
      expect(phase()).toBe('waiting');
    });

    it('does nothing without a scale', async () => {
      hand.connect(null);
      await hand.run.waitForScale();
      expect(phase()).toBe('before');
      expect(told).toEqual([]);
    });

    it('says in the log that a start has failed which nobody has asked for by hand', async () => {
      await listen();
      Object.defineProperty(form, 'showsTime', {
        get: () => {
          throw new Error('no form');
        },
      });
      scale.put({ brew: 5 });
      scale.report();
      await advance();
      expect(hand.happened).toContain('Brew - Automatic start failed');
    });
  });

  const WHILE = [
    ['the scale is tared', {}],
    [
      'it counts down',
      {
        bluetooth_scale_tare_on_start_timer: false,
        brew_timer_start_delay_active: true,
        brew_timer_start_delay_time: 3,
      },
    ],
  ] as const;
  const TAKEN_BACK: Readonly<Record<string, () => void>> = {
    '"Stop waiting"': () => hand.run.stopWaiting(),
    'a reset': () => void hand.run.reset(),
    'the save': () => expect(hand.run.endForSaving()).toBeUndefined(),
    'a form that begins to close': () => hand.run.leave(),
    'its end': () => hand.run.dispose(),
  };

  for (const [when, settings] of WHILE) {
    for (const [by, takeBack] of Object.entries(TAKEN_BACK)) {
      it(`begins nothing any more once ${by} has taken it back while ${when}`, async () => {
        open(settings);
        connectSanremo();
        putCup();
        void hand.run.start('button');
        await advance(100);
        expect(phase()).toBe('starting');

        takeBack();
        expect(hand.run.busy()).toBeNull();
        await advance(6000);
        expect(happened).not.toContain('machine: start');
        expect(happened).not.toContain('started');
        expect(hand.run.clock.status().running).toBeFalse();
      });
    }
  }

  for (const [by, takeBack] of Object.entries(TAKEN_BACK)) {
    it(`tares nothing any more once ${by} has taken it back before the message about it is there`, async () => {
      message = { comes: 150, goes: 0 };
      putCup();
      void hand.run.start('button');
      await advance(100);
      takeBack();
      await advance(6000);
      // A reset sets the scale back by itself.
      expect(scale.commands.filter((command) => command === 'TARE')).toEqual(
        by === 'a reset' ? ['TARE'] : [],
      );
      expect(happened).not.toContain('started');
    });

    it(`begins nothing any more once ${by} has come while the scale is tared for a hot thermometer`, async () => {
      open({
        temperature_threshold_active: true,
        temperature_threshold_temp: 90,
      });
      const thermometer = new FakeThermometer('thermometer');
      hand.devices.setTemperatureDevice(thermometer);
      hand.run.parts.sensorLinks.reset();
      putCup();
      for (const actual of [60, 95]) {
        thermometer.temperatureChange.emit({ actual, old: 0, date: undefined });
      }
      expect(scale.commands).toEqual(['TARE']);
      await advance(DELAY / 2);
      expect(phase()).toBe('before');

      takeBack();
      await advance(6000);
      expect(happened).not.toContain('started');
      expect(scale.commands).not.toContain(SCALE_TIMER_COMMAND.START);
      expect(hand.run.clock.status().running).toBeFalse();
    });
  }

  it('is not begun by a thermometer that was hot before its machine has gone', async () => {
    open({
      bluetooth_scale_tare_on_start_timer: false,
      temperature_threshold_active: true,
      temperature_threshold_temp: 90,
    });
    const thermometer = new FakeThermometer('thermometer');
    const measures = async (actual: number) => {
      thermometer.temperatureChange.emit({ actual, old: 0, date: undefined });
      await advance(DELAY);
    };
    hand.devices.setTemperatureDevice(thermometer);
    connectSanremo();
    void hand.run.open();
    await advance(2000);
    hand.run.followSources();
    await measures(60);
    await measures(95);

    hand.run.parts.brewSources.machineLost();
    hand.run.followSources();
    await measures(95);
    expect(phase()).toBe('before');

    await measures(60);
    await measures(95);
    expect(phase()).toBe('running');
  });

  describe('and is taken back', () => {
    const DELAYED = {
      brew_timer_start_delay_active: true,
      brew_timer_start_delay_time: 3,
    };
    const start = async () => {
      void hand.run.start('button');
      await advance(100);
      expect(phase()).toBe('starting');
    };

    it('goes at once from a view, without an event, and can be asked for anew', async () => {
      open(DELAYED);
      await start();
      hand.run.stopWaiting();
      await advance();
      expect(phase()).toBe('before');
      expect(happened).toEqual(['covered 3', 'uncovered']);

      await start();
      await advance(2900);
      expect(phase()).toBe('running');
    });

    it('gives back the shot that was shown', async () => {
      open(DELAYED);
      hand.run.load({ measured: { time: { seconds: 25, milliseconds: 0 } } });
      const before = hand.run.state();
      await start();
      hand.run.stopWaiting();
      expect(hand.run.state()).toEqual(before);
      expect(hand.run.clock.now().seconds).toBe(25);
    });

    it('gives back the time of the last brew that has made way for it', async () => {
      open(DELAYED);
      hand.run.clock.show({ seconds: 25, milliseconds: 300 });
      await start();
      expect(hand.run.clock.now().seconds).toBe(0);
      hand.run.stopWaiting();
      expect(hand.run.clock.now()).toEqual({ seconds: 25, milliseconds: 300 });
      expect(formHas).toEqual([0, 25]);

      await start();
      void hand.run.reset();
      expect(hand.run.clock.now().seconds).toBe(0);
    });

    it('leaves a stored brew as it was', async () => {
      open(DELAYED, STORED_BREW);
      await start();
      hand.run.stopWaiting();
      expect(hand.run.isAsStored()).toBeTrue();
    });

    it('is before the brew where it came out of the wait for the first weight', async () => {
      open(DELAYED);
      hand.connect(scale);
      hand.run.load({ measured: { time: { seconds: 25, milliseconds: 0 } } });
      void hand.run.waitForScale();
      await advance(SET_BACK.length * DELAY);
      await start();
      hand.run.stopWaiting();
      expect(hand.run.state()).toEqual({ phase: 'before' });
    });

    it('knows its machine anew, which was out of reach for it', async () => {
      open({ ...DELAYED, bluetooth_scale_tare_on_start_timer: false });
      connectMeticulous();
      hand.connect(scale);
      isAway = true;
      await start();
      expect(hand.run.sources().weight).toBe('scale');
      hand.run.stopWaiting();
      expect(hand.run.sources().weight).toBe('machine');
    });

    describe('has a brew of before not go on whose coffee was tared away', () => {
      const brewAndImport = async () => {
        hand.connect(scale);
        await hand.run.start('scaleButton');
        scale.put({ brew: 20 });
        await advance(500);
        scale.report();
        hand.run.stop('button');
        const shot = hand.run.shotSoFar();
        // As an import over it that tells no time.
        hand.run.load({ measured: {} });
        scale.report();
        return shot;
      };
      const goesOn = (shot: Shot) => {
        hand.run.load(shot);
        return hand.run.clock.status().started;
      };

      it('for it', async () => {
        const shot = await brewAndImport();
        await start();
        hand.run.stopWaiting();
        expect(goesOn(shot)).toBeFalse();
      });

      it('as the scale is set back in place of a machine that is out of reach', async () => {
        const shot = await brewAndImport();
        hand.set({ bluetooth_scale_tare_on_start_timer: false });
        connectMeticulous();
        isAway = true;
        const { scaleLink } = hand.run.parts;
        spyOn(scaleLink, 'needsSetBack').and.returnValue(true);
        spyOn(scaleLink, 'sourcesChanged').and.returnValue(
          new Promise(() => undefined),
        );
        await start();
        hand.run.stopWaiting();
        hand.connectMachine(undefined);
        expect(goesOn(shot)).toBeFalse();
      });

      it('for one that a sensor has asked for and that was refused', async () => {
        const shot = await brewAndImport();
        expect(goesOn(shot)).toBeTrue();
        hand.run.load({ measured: { time: { seconds: 25, milliseconds: 0 } } });
        scale.report();
        const pressure = new RecordedPressure();
        hand.devices.setPressureDevice(pressure);
        hand.set({
          pressure_threshold_active: true,
          pressure_threshold_bar: 2,
        });
        hand.run.parts.sensorLinks.reset();
        pressure.put(9);
        pressure.report();
        await advance(DELAY);
        expect(told.at(-1).kind).toBe('startRefused');
        expect(goesOn(shot)).toBeFalse();
      });
    });
  });

  it('is before the brew again where something went wrong with it', async () => {
    open({ brew_timer_start_delay_active: true });
    spyOn(hand.run.parts.brewSources, 'machineUnreachable').and.throwError(
      'gone',
    );
    connectMeticulous();
    isAway = true;
    await expectAsync(hand.run.start('button')).toBeRejectedWithError('gone');
    expect(phase()).toBe('before');
    expect(hand.run.busy()).toBeNull();
    expect(told).toEqual([START_FAILED]);
  });

  it('throws away what goes wrong only once it has begun, so no device goes on with it', async () => {
    hand.connect(scale);
    connectSanremo();
    (SanremoBrewMachine.prototype.start as jasmine.Spy).and.throwError('gone');
    const stop = spyOn(SanremoBrewMachine.prototype, 'stop');
    stop.and.resolveTo('notRunning');

    await expectAsync(hand.run.start('button')).toBeRejectedWithError('gone');
    await advance(SET_BACK.length * DELAY);

    expect(phase()).toBe('before');
    expect(told.map(({ kind }) => kind)).toEqual([
      'started',
      'notice',
      'reset',
    ]);
    expect(told).toContain(jasmine.objectContaining(START_FAILED));
    expect(scale.commands).toEqual(['START', ...SET_BACK]);
    expect(stop).toHaveBeenCalledOnceWith('brewOver');

    (SanremoBrewMachine.prototype.start as jasmine.Spy).and.resolveTo();
    await hand.run.start('button');
    expect(phase()).toBe('running');
    expect(hand.run.clock.status().running).toBeTrue();
  });

  it('waits for the first weight no more where it is refused', async () => {
    hand.connect(scale);
    void hand.run.waitForScale();
    await advance(SET_BACK.length * DELAY);
    hand.run.enterTime({ seconds: 25, milliseconds: 0 });
    await hand.run.start('pressure');
    expect(phase()).toBe('before');
  });
});
