import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import type { BrewBarAction } from '../../interfaces/brew/brew-bar';
import type { Told } from '../../test-utils/fake-bluetooth';
import { BleScale, SCALES } from './ble-scales';
import { BlePressureSensor, PRESSURE_SENSORS } from './ble-sensors';
import { pressed } from './brew-in-numbers';
import { BrewSessionDriver, BrewSetup } from './brew-session-driver';
import { SanremoStub } from './machine-stubs';
import { useBrewWithDevices } from './use-brew-with-devices';

const { ESPRESSO, POUR_OVER } = PREPARATION_STYLE_TYPE;

/** What a sensor is told in each step, in the order it comes. */
type Steps = Readonly<
  Record<
    'open' | 'start' | 'reset' | 'toFilter' | 'toEspresso' | 'leave',
    readonly string[]
  >
>;

/** A sensor that sends as long as it is connected can at most be set to zero. */
const ALWAYS_SENDS = {
  open: ['ZERO'],
  start: ['ZERO'],
  reset: [],
  toFilter: [],
  toEspresso: ['ZERO'],
  leave: [],
};
const TOLD: Readonly<Record<keyof typeof PRESSURE_SENSORS, Steps>> = {
  prs: {
    open: ['ZERO', 'ON'],
    start: ['ZERO'],
    reset: [],
    toFilter: ['OFF'],
    toEspresso: ['OFF', 'ON', 'ZERO'],
    leave: ['OFF'],
  },
  // Cannot be set to zero.
  bookoo: {
    open: ['ON'],
    start: [],
    reset: [],
    toFilter: ['OFF'],
    toEspresso: ['OFF', 'ON'],
    leave: ['OFF'],
  },
  popsicle: ALWAYS_SENDS,
  transducer: ALWAYS_SENDS,
  coffeeSensor: { ...ALWAYS_SENDS, open: [], start: [], toEspresso: [] },
};

/** What a sensor is told, and when, that the brew takes its pressure from now on. */
const JOINING: Told = [
  [0, 'OFF'],
  [300, 'ON'],
  [1000, 'ZERO'],
];

/**
 * When the app sets a pressure sensor to zero, turns it on and turns it off.
 * The driver of the sensor puts that into bytes; "ON" and "OFF" of a PRS are
 * that the app asks for its values, or for no more of them.
 */
describe('A pressure sensor in a brew', () => {
  let driver: BrewSessionDriver;
  const { openWith, openWithCup, phase, pressures, expectUnseen } =
    useBrewWithDevices((own) => (driver = own));

  let sensor: BlePressureSensor;

  beforeEach(() => {
    sensor = new BlePressureSensor();
  });

  const open = (setup: Partial<BrewSetup> = {}) =>
    openWith({ pressure: sensor }, { style: ESPRESSO, ...setup });
  /** The form waits for the answer of its machine longer than the test needs. */
  const openBesideSlowMachine = (setup: Partial<BrewSetup> = {}) => {
    const machine = new SanremoStub();
    machine.answersAfter = 5000;
    return open({ machine, unanswered: true, ...setup });
  };
  /** Loses its connection, which the app needs less than three seconds for to have again. */
  const comeBack = async () => {
    sensor.switchOff();
    sensor.switchOn();
    await driver.wait(5000);
    expect(sensor.isConnected).toBeTrue();
  };
  const told = (step: () => Promise<void>) => sensor.commandsDuring(step);

  for (const kind of Object.keys(TOLD) as (keyof typeof TOLD)[]) {
    it(`is told what it understands from opening to leaving (${kind})`, async () => {
      sensor = new BlePressureSensor(PRESSURE_SENSORS[kind]);
      const opening = await told(() =>
        open({ otherMethod: { style: POUR_OVER } }),
      );
      const starting = await told(() => driver.press('start'));
      sensor.put(9);
      await driver.wait(1000);
      expect(pressures().at(-1)).toBeCloseTo(9, 1);
      await driver.press('finish');

      const steps: Steps = {
        open: opening,
        start: starting,
        reset: await told(() => driver.press('reset')),
        toFilter: await told(() => driver.changeMethod()),
        toEspresso: await told(() => driver.changeMethod()),
        leave: await told(() => driver.leave()),
      };
      expect(steps).toEqual(TOLD[kind]);
      expect(await told(() => driver.wait(3000))).toEqual([]);
    });
  }

  describe('is set to zero by a tap on its value', () => {
    const moments: Record<string, () => Promise<void>> = {
      'before the start': open,
      'while the brew runs': async () => {
        await open();
        await driver.press('start');
      },
      'while the form still waits for its machine': () =>
        openBesideSlowMachine(),
      'in a stored brew that is edited': () => open({ mode: 'edit' }),
    };
    for (const [moment, begin] of Object.entries(moments)) {
      it(moment, async () => {
        await begin();
        expect(await told(() => driver.tapPressure())).toEqual(['ZERO']);
      });
    }
  });

  it('is turned off, 300 ms later on again and then set to zero when an espresso is chosen', async () => {
    await open({ style: POUR_OVER, otherMethod: { style: ESPRESSO } });
    expect(await sensor.toldDuring(() => driver.changeMethod())).toEqual(
      JOINING,
    );
  });

  it('is not set to zero by a tap on "Start" while its pressure may start the brew as well', async () => {
    await open({ settings: { pressure_threshold_active: true } });
    expect(await told(() => driver.press('start'))).toEqual([]);
  });

  it('is not set to zero when its pressure starts the brew, for which the scale is tared', async () => {
    const scale = new BleScale();
    await openWithCup(scale, {
      style: ESPRESSO,
      devices: { pressure: sensor, scale },
      settings: { pressure_threshold_active: true },
    });
    const { length } = scale.commands;

    // One bar more every second.
    const rising = pressed(3, (second) => second);
    const toSensor = await told(() => driver.play(rising));

    expect(phase()).toBe('running');
    expect(pressures().at(-1)).toBeCloseTo(2.9, 1);
    expect(toSensor).toEqual([]);
    expect(scale.commands.slice(length)).toEqual(['TARE', 'START']);
  });

  it('is set to zero when the app begins to wait for the first weight, but not when that comes', async () => {
    const scale = new BleScale();
    await open({
      devices: { pressure: sensor, scale },
      settings: { bluetooth_scale_listening_threshold_active: true },
    });
    const waiting = await told(() => driver.press('waitForScale'));
    const starting = await told(async () => {
      scale.put({ brew: 1 });
      await driver.wait(1000);
    });

    expect(phase()).toBe('running');
    expect([waiting, starting]).toEqual([['ZERO'], []]);
  });

  describe('in the wait for the first weight, which has begun with a zero,', () => {
    const openWithWait = (setup: Partial<BrewSetup> = {}) =>
      open({
        devices: { pressure: sensor, scale: new BleScale() },
        ...setup,
        settings: {
          bluetooth_scale_listening_threshold_active: true,
          ...setup.settings,
        },
      });
    /** The machine presses a second after the wait has begun. */
    const waitUnderPressure = async (setup?: Partial<BrewSetup>) => {
      await openWithWait(setup);
      expect(await told(() => driver.press('waitForScale'))).toEqual(['ZERO']);
      sensor.put(9);
      await driver.wait(1000);
    };

    it('is not set to zero again under the pressure by "Start now"', async () => {
      await waitUnderPressure();
      const starting = await told(async () => {
        await driver.press('startNow');
        await driver.wait(1000);
      });
      expect([phase(), starting]).toEqual(['running', []]);
      expect(pressures().at(-1)).toBeCloseTo(9, 1);
    });

    it('is not either by a double tap with two fingers, which starts the brew as that does', async () => {
      await waitUnderPressure({ voiceOver: true });
      const starting = await told(async () => {
        await driver.magicTap();
        await driver.wait(1000);
      });
      expect([phase(), starting]).toEqual(['running', []]);
    });

    it('is not either where "Start now" comes while the scale is still set back', async () => {
      await openWithWait({ settings: { bluetooth_command_delay: 500 } });
      const starting = await told(async () => {
        await driver.tap('waitForScale');
        await driver.wait(300);
        await driver.tap('startNow');
        await driver.wait(5000);
      });
      expect([phase(), starting]).toEqual(['running', ['ZERO']]);
    });

    it('is set to zero as ever by the double tap once the wait was given up', async () => {
      await openWithWait({ voiceOver: true });
      await driver.press('waitForScale');
      await driver.press('stopWaiting');
      expect(await told(() => driver.magicTap())).toEqual(['ZERO']);
      expect(phase()).toBe('running');
    });
  });

  it('is not set to zero under the pressure that comes before the first weight when it is back in that wait', async () => {
    const scale = new BleScale();
    await open({
      devices: { pressure: sensor, scale },
      settings: { bluetooth_scale_listening_threshold_active: true },
    });
    await driver.press('waitForScale');
    sensor.put(9);
    const back = await told(async () => {
      await comeBack();
      scale.put({ brew: 1 });
      await driver.wait(1000);
    });
    expect(back).toEqual(['OFF', 'ON']);
    expect(phase()).toBe('running');
    expect(pressures().at(-1)).toBeCloseTo(9, 1);
  });

  it('starts the brew before the app waits for the first weight, which it then waits for no more', async () => {
    // The app gives it time after the tare, in which the pressure can come.
    const scale = new BleScale(SCALES.variaAku);
    await open({
      devices: { pressure: sensor, scale },
      settings: {
        bluetooth_scale_listening_threshold_active: true,
        pressure_threshold_active: true,
      },
    });
    await driver.tap('waitForScale');
    await driver.wait(500);
    sensor.put(9);
    await driver.wait(1000);
    scale.put({ brew: 20 });
    await driver.wait(2000);

    const { brew, messages } = driver.result();
    expect(phase()).toBe('running');
    expect(brew.brew_time).toBe(2);
    expect(messages).not.toContain('SMART_SCALE_LISTENING_STARTED');
  });

  it('ends the wait for the first weight also where the app refuses the start, so that it says so once', async () => {
    const scale = new BleScale();
    await open({
      devices: { pressure: sensor, scale },
      settings: {
        bluetooth_scale_listening_threshold_active: true,
        pressure_threshold_active: true,
      },
    });
    await driver.press('waitForScale');
    await driver.enterTime('time', 25);
    sensor.put(9);
    await driver.wait(500);
    scale.put({ brew: 5 });
    await driver.wait(500);
    const refusals = driver
      .result()
      .messages.filter((message) => message.startsWith('BREW_CANT_START'));
    expect(refusals.length).toBe(1);
  });

  it('starts a brew that goes on also while the app still makes ready to wait for the first weight', async () => {
    const scale = new BleScale();
    await open({
      devices: { pressure: sensor, scale },
      settings: {
        bluetooth_command_delay: 500,
        bluetooth_scale_listening_threshold_active: true,
        pressure_threshold_active: true,
      },
    });
    await driver.tap('waitForScale');
    await driver.wait(700);
    sensor.put(9);
    await driver.wait(5000);

    const { brew, messages } = driver.result();
    expect(phase()).toBe('running');
    expect(brew.brew_time).toBe(4);
    expect(pressures().length).toBeGreaterThan(40);
    expect(messages).not.toContain('SMART_SCALE_LISTENING_STARTED');
  });

  it('joins a form that is open already, and is set to zero', async () => {
    sensor.switchOff();
    await open();
    const joining = await sensor.toldDuring(async () => {
      sensor.switchOn();
      await driver.wait(2000);
    });
    expect(joining).toEqual(JOINING);
  });

  it('is recorded on when it comes back in a brew', async () => {
    await open();
    await driver.press('start');
    sensor.put(9);
    await driver.wait(2000);
    sensor.switchOff();
    await driver.wait(2000);
    expect(driver.running()).not.toContain('pressureChange');
    const { length } = pressures();
    sensor.switchOn();
    await driver.wait(6000);

    expect(phase()).toBe('running');
    expect(driver.result().brew.brew_time).toBe(10);
    expect(pressures().length).toBeGreaterThan(length + 10);
    expect(new Set(pressures().slice(length))).toEqual(new Set([9]));
  });

  it('that connects in a brew is set to zero with the reset, as its pressure can start the next one', async () => {
    sensor.switchOff();
    await open({ settings: { pressure_threshold_active: true } });
    await driver.press('start');
    const joining = await told(async () => {
      sensor.switchOn();
      await driver.wait(3000);
      await driver.press('finish');
    });
    expect(joining).toEqual(['OFF', 'ON']);
    expect(await told(() => driver.press('reset'))).toEqual(['ZERO']);
    expect(phase()).toBe('before');
  });

  it('is not set to zero under the pressure that is left when it is back after the brew, but with the reset', async () => {
    await open();
    await driver.press('start');
    sensor.put(9);
    await driver.wait(2000);
    await driver.press('finish');
    sensor.put(3);
    expect(await told(comeBack)).toEqual(['OFF', 'ON']);
    expect(await told(() => driver.press('reset'))).toEqual(['ZERO']);
  });

  it('is listened to only while the brew runs', async () => {
    await open();
    const isHeard = async (action: BrewBarAction) => {
      await driver.press(action);
      return driver.running().includes('pressureChange');
    };
    expect(driver.running()).not.toContain('pressureChange');
    expect(await isHeard('start')).toBeTrue();
    expect(await isHeard('finish')).toBeFalse();
    expect(await isHeard('resume')).toBeTrue();
    expect(await isHeard('finish')).toBeFalse();
    expect(await isHeard('reset')).toBeFalse();
  });

  it('asks for no reset when its pressure rises after the end of a brew', async () => {
    await open({ settings: { pressure_threshold_active: true } });
    await driver.press('start');
    await driver.wait(2000);
    await driver.press('finish');
    const { messages } = driver.result();
    sensor.put(9);
    await driver.wait(1000);
    expect(phase()).toBe('done');
    expect(driver.result().messages).toEqual(messages);
  });

  it('that sends nothing although it is to start the brew is told of, until it does', async () => {
    const HINT = 'DEVICE_SILENCE_HINT.PRESSURE';
    const silence = spyOn(sensor, 'report');
    await open({ settings: { pressure_threshold_active: true } });
    expect(driver.shows(HINT)).toBeFalse();
    await driver.wait(5000);
    expect(driver.shows(HINT)).toBeTrue();
    expect(driver.result().said).toEqual([HINT]);

    silence.and.callThrough();
    await driver.wait(100);
    expect(driver.shows(HINT)).toBeFalse();
    expect(driver.result().said).toEqual([HINT]);
  });

  describe('in a brew that begins before its form is ready', () => {
    let scale: BleScale;

    beforeEach(() => (scale = new BleScale(SCALES.lunar)));

    /** While the machine is looked for only the scale can start one. */
    const begin = async () => {
      scale.pressButton('start');
      await driver.wait(0);
    };
    const openWithScale = (setup: Partial<BrewSetup> = {}) =>
      openBesideSlowMachine({ devices: { pressure: sensor, scale }, ...setup });
    /** Opens the form, which then takes longer than the test to be ready. */
    const waysToWait: Record<string, () => Promise<void>> = {
      'sets a scale back': () =>
        open({
          devices: { pressure: sensor, scale },
          settings: { bluetooth_command_delay: 1500 },
          unanswered: true,
        }),
      'waits for its machine': openWithScale,
    };
    for (const [waits, openSlowly] of Object.entries(waysToWait)) {
      it(`is recorded from the start, and set to zero only then, while the form still ${waits}`, async () => {
        await openSlowly();
        sensor.put(9);
        const toSensor = await told(async () => {
          await begin();
          await driver.wait(8000);
        });
        expect(toSensor).toEqual(['ZERO', 'ON']);
        expect(pressures()).toEqual(Array.from({ length: 80 }, () => 9));
      });

      it(`is recorded also when it connects only after the start, while the form still ${waits}`, async () => {
        sensor.switchOff();
        await openSlowly();
        await begin();
        sensor.put(9);
        const joining = await sensor.toldDuring(async () => {
          sensor.switchOn();
          await driver.wait(8000);
        });
        expect(joining).toEqual([
          [0, 'OFF'],
          [300, 'ON'],
        ]);
        expect(pressures().length).toBeGreaterThan(70);
      });
    }

    describe('and is given another method while the form still waits for its machine', () => {
      const beginAndChange = async (
        style: PREPARATION_STYLE_TYPE,
        next: PREPARATION_STYLE_TYPE,
      ) => {
        await openWithScale({ style, otherMethod: { style: next } });
        sensor.put(9);
        await begin();
        await driver.changeMethod();
      };

      it('has no part in a brew that began as a filter brew, until the next one', async () => {
        await beginAndChange(POUR_OVER, ESPRESSO);
        expect(await told(() => driver.wait(8000))).toEqual([]);
        expect(pressures()).toEqual([]);

        await driver.press('finish');
        const next = await told(async () => {
          await driver.press('reset');
          await driver.press('start');
          await driver.wait(3000);
        });
        expect(next).toContain('ON');
        expect(pressures().length).toBeGreaterThan(20);
      });

      it('goes on with a brew that began as an espresso, and is turned off with its reset', async () => {
        await beginAndChange(ESPRESSO, POUR_OVER);
        expect(await told(() => driver.wait(8000))).toEqual([]);
        const { length } = pressures();
        await driver.wait(1000);
        expect(pressures().length).toBe(length + 10);

        await driver.press('finish');
        expect(await told(() => driver.press('reset'))).toEqual(['OFF']);
      });
    });
  });

  for (const kind of ['prs', 'popsicle', 'transducer'] as const) {
    it(`is not set to zero under pressure when it comes back in a brew (${kind})`, async () => {
      sensor = new BlePressureSensor(PRESSURE_SENSORS[kind]);
      await open();
      await driver.press('start');
      sensor.put(9);
      await driver.wait(2000);
      sensor.switchOff();
      await driver.wait(1000);
      const back = await told(async () => {
        sensor.switchOn();
        await driver.wait(6000);
      });
      expect(back).not.toContain('ZERO');
    });
  }

  it('stays off after a brew with its live view was left', async () => {
    await open();
    expect(driver.liveViewOpen()).toBeFalse();
    await driver.press('start');
    expect(driver.liveViewOpen()).toBeTrue();
    await driver.wait(2000);
    await driver.press('finish');
    await driver.closeLiveView();
    expect(driver.liveViewOpen()).toBeFalse();
    await driver.leave();
    await driver.wait(3000);
    expect(sensor.commands.at(-1)).toBe('OFF');
  });

  it('stays off when a filter brew is chosen while it connects', async () => {
    sensor.switchOff();
    await open({ otherMethod: { style: POUR_OVER } });
    sensor.switchOn();
    await driver.wait(100);
    await driver.changeMethod();
    expect(sensor.commands.at(-1)).toBe('OFF');
  });

  it('stays off when the form is left while it connects', async () => {
    sensor.switchOff();
    await open();
    sensor.switchOn();
    await driver.wait(100);
    await driver.leave();
    await driver.wait(2000);
    expect(sensor.commands.at(-1)).toBe('OFF');
  });

  describe('in a stored brew that is edited', () => {
    const edit = (setup: Partial<BrewSetup> = {}) =>
      open({
        mode: 'edit',
        settings: { pressure_threshold_active: true },
        ...setup,
      });

    it('is left alone', async () => {
      const editing = await told(async () => {
        await edit();
        await driver.leave();
      });
      expect(editing).toEqual([]);
    });

    it('is left alone also when it comes back or another method is chosen, whatever its pressure is', async () => {
      const editing = await told(async () => {
        await edit({ otherMethod: { style: POUR_OVER } });
        await driver.changeMethod();
        await driver.changeMethod();
        sensor.switchOff();
        await driver.wait(1000);
        sensor.switchOn();
        sensor.put(9);
        await driver.wait(6000);
      });
      expect(sensor.isConnected).toBeTrue();
      expect(editing).toEqual([]);
      expect(phase()).not.toBe('running');
    });

    for (const connects of ['before', 'after'] as const) {
      it(`measures it once that is recorded anew, and starts that (connected ${connects} the reset)`, async () => {
        const isThere = connects === 'before';
        if (!isThere) {
          sensor.switchOff();
        }
        await edit();
        const joining = await told(async () => {
          await driver.press('reset');
          sensor.switchOn();
          await driver.wait(2000);
        });
        expect(joining).toEqual(
          isThere ? ['ZERO', 'ON'] : JOINING.map(([, command]) => command),
        );

        sensor.put(9);
        await driver.wait(3000);
        expect(phase()).toBe('running');
        expect(pressures().at(-1)).toBeCloseTo(9, 1);
        expect(await told(() => driver.leave())).toEqual(['OFF']);
      });
    }
  });

  it('is left alone by a filter brew, which is not measured with it', async () => {
    const brewing = await told(async () => {
      await open({ style: POUR_OVER });
      await driver.press('start');
      await driver.press('finish');
      await driver.press('reset');
      await driver.leave();
    });
    expect(brewing).toEqual([]);
  });

  it('is left alone by a filter brew also when it connects late, and when that waits for the first weight', async () => {
    const scale = new BleScale();
    sensor.switchOff();
    await open({
      style: POUR_OVER,
      devices: { pressure: sensor, scale },
      settings: { bluetooth_scale_listening_threshold_active: true },
    });
    const brewing = await told(async () => {
      sensor.switchOn();
      await driver.wait(2000);
      await driver.press('waitForScale');
      scale.put({ brew: 1 });
      await driver.wait(1000);
    });
    expect(phase()).toBe('running');
    expect(sensor.isConnected).toBeTrue();
    expect(brewing).toEqual([]);
  });

  it('may refuse the command to set it to zero, and the brew goes on', async () => {
    expectUnseen(['Pressure device - set to zero failed undefined']);
    await open();
    sensor.refusesWrites = true;
    const unhandled: string[] = [];
    await jasmine.spyOnGlobalErrorsAsync(async (uncaught) => {
      await driver.press('start');
      sensor.put(9);
      await driver.wait(1000);
      unhandled.push(...uncaught.calls.allArgs().map(String));
    });
    expect(unhandled).toEqual([]);
    expect(phase()).toBe('running');
    expect(pressures().at(-1)).toBeCloseTo(9, 1);
  });
});
