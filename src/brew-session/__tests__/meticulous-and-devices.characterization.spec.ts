import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { ISettings } from '../../interfaces/settings/iSettings';
import { BleScale } from './ble-scales';
import { BlePressureSensor, BleThermometer } from './ble-sensors';
import { BrewSessionDriver, ENDS_WHEN_DRY } from './brew-session-driver';
import { aMeticulous, MeticulousStub } from './machine-stubs';
import { RecordedPressure, RecordedScale } from './recorded-devices';
import { twoScales } from './two-scales';
import { useBrewSession } from './use-brew-session';

const TEXT = 'PREPARATION_DEVICE.TYPE_METICULOUS';
const STARTED = `${TEXT}.SHOT_STARTED`;
const ENDED = `${TEXT}.SHOT_ENDED`;
const BEGUN = ['load a', 'start'];
/** Its shot takes 30 seconds from the moment on in which "Start" lets go of the app. */
const WHOLE_SHOT_MS = 32_000;

/**
 * Whole brews with a Meticulous that has a scale or a sensor beside it. It
 * weighs the coffee and ends each shot itself, whatever happens to the others.
 * Whose value counts where two of them tell the same is in
 * sensors-beside-machine.characterization.spec.ts.
 */
describe('A Meticulous and the devices of its brew', () => {
  let driver: BrewSessionDriver;
  let machine: MeticulousStub;
  let scale: RecordedScale;
  const { test, openEspresso, startEspresso, phase, commands } = useBrewSession(
    (own) => (driver = own),
  );

  beforeEach(() => {
    machine = aMeticulous();
    scale = new RecordedScale();
  });

  const weights = () => driver.result().flow.weight;
  /** The shot of the stub was recorded to its end. */
  const expectWholeShot = () => {
    const { brew, messages } = driver.result();
    expect(phase()).toBe('done');
    expect(messages.slice(-2)).toEqual([STARTED, ENDED]);
    expect([brew.brew_time, brew.brew_beverage_quantity]).toEqual([30, 36]);
  };

  describe('when the scale goes in the middle of the shot', () => {
    const other = new RecordedScale('other');

    for (const [then, happens] of [
      ['stays away', () => driver.wait(0)],
      ['comes back', () => driver.connectScale(scale.connectedAgain())],
      ['makes way for another one', () => driver.connectScale(other)],
    ] as const) {
      it(`record it to the end that the machine reports, also when it ${then}`, async () => {
        await startEspresso({
          machine,
          scale,
          settings: {
            ...ENDS_WHEN_DRY,
            ...twoScales({ espresso: 'scale', filter: 'other' }),
          },
        });
        await driver.wait(12_000);
        await driver.disconnectScale();
        await driver.wait(3000);
        await happens();
        await driver.wait(WHOLE_SHOT_MS - 15_000);

        expectWholeShot();
        expect(commands()).toEqual(BEGUN);
        expect(other.commands).toEqual([]);
      });
    }
  });

  it('leave a brew that is over as it is when the scale goes and comes back', async () => {
    await startEspresso({ machine, scale });
    await driver.wait(WHOLE_SHOT_MS);
    const { brew, flow, toScale } = driver.result();
    await driver.disconnectScale();
    await driver.wait(1000);
    await driver.connectScale(scale.connectedAgain());
    await driver.wait(3000);

    const { brew: later, flow: samples, toScale: told } = driver.result();
    expect([later, samples, told]).toEqual([brew, flow, toScale]);
    expectWholeShot();
  });

  it('go on after its end with "Resume", until "Done", without a weight of the scale', async () => {
    await startEspresso({ machine, scale });
    await driver.wait(WHOLE_SHOT_MS);
    const { length } = weights();
    await driver.press('resume');
    scale.put({ brew: 90 });
    await driver.wait(20_000);
    expect(phase()).toBe('running');
    expect(weights().length).toBe(length);

    await driver.press('finish');
    expect(phase()).toBe('done');
    expect(commands()).toEqual(BEGUN);
    expect(driver.result().messages).toEqual([STARTED, ENDED]);
  });

  it('record on after "Done" and "Resume", though the scale went in between', async () => {
    await startEspresso({ machine, scale });
    await driver.wait(12_000);
    await driver.press('finish');
    await driver.disconnectScale();
    await driver.wait(1000);
    await driver.connectScale(scale.connectedAgain());
    await driver.press('resume');
    await driver.wait(WHOLE_SHOT_MS - 13_000);

    expect(phase()).toBe('done');
    expect(commands()).toEqual(BEGUN);
    const { brew, messages } = driver.result();
    expect(messages).toEqual([STARTED, ENDED]);
    expect([brew.brew_time, brew.brew_beverage_quantity]).toEqual([29, 36]);
  });

  describe('while the scale is still set back', () => {
    beforeEach(async () => {
      const slow: Partial<ISettings> = {
        ...ENDS_WHEN_DRY,
        bluetooth_command_delay: 1500,
      };
      await openEspresso({ machine, scale, settings: slow, unanswered: true });
      await driver.press('start');
      await driver.press('finish');
    });

    it('leave a brew alone that "Done" ends right after "Start", though the machine brews', async () => {
      const { length } = weights();
      await driver.wait(WHOLE_SHOT_MS);
      expect(phase()).toBe('done');
      expect(commands()).toEqual(BEGUN);
      expect(weights().length).toBe(length);
      expect(driver.result().messages).toEqual([STARTED]);
    });

    it('record the next brew as a whole', async () => {
      await driver.wait(WHOLE_SHOT_MS);
      await driver.press('reset');
      await driver.press('start');
      await driver.wait(WHOLE_SHOT_MS);
      expectWholeShot();
      expect(commands()).toEqual([...BEGUN, ...BEGUN]);
    });
  });

  for (const [why, request] of [
    ['the machine heats up first', 'start'],
    ['its profile was refused and somebody starts it by hand', 'load'],
  ] as const) {
    test(`begin the graph with the shot, whatever stands on the scale by then, when ${why}`, async () => {
      machine.failing.add(request);
      await openEspresso({ machine, scale });
      await driver.tap('start');
      await driver.wait(5000);
      scale.put({ vessel: 250 });
      await driver.wait(5000);
      machine.brew();
      await driver.wait(4000);

      const seconds = weights().map(({ brew_time }) => parseInt(brew_time, 10));
      expect([...new Set(seconds)]).toEqual([0, 1, 2]);
      expect(driver.result().brew.brew_time).toBe(2);
      expect(weights().map(({ actual_weight }) => actual_weight)).not.toContain(
        250,
      );
    });
  }

  test('tell neither the scale nor a pressure sensor anything, from the opening to the reset', async () => {
    const pressure = new RecordedPressure();
    await startEspresso({ machine, scale, pressure });
    await driver.wait(12_000);
    await driver.press('finish');
    await driver.press('resume');
    await driver.wait(WHOLE_SHOT_MS - 12_000);
    expect(phase()).toBe('done');
    await driver.press('reset');

    const { toScale, toSensor } = driver.result();
    expect([toScale, toSensor]).toEqual([[], []]);
    expect(commands()).toEqual(BEGUN);
  });

  describe('when the brew is left', () => {
    const beside = () => ({
      scale: undefined,
      devices: {
        scale: new BleScale(),
        pressure: new BlePressureSensor(),
        thermometer: new BleThermometer(),
      },
    });

    afterEach(async () => {
      await driver.leave();
      await driver.wait(10_000);
      expect(machine.connected).toBeFalse();
      expect(driver.running()).toEqual([]);
      expect(driver.isCovered()).toBeFalse();
    });

    it('are let go while the machine still connects', async () => {
      machine.connectsAfter = 5000;
      await openEspresso({
        machine,
        ...beside(),
        dose: undefined,
        unanswered: true,
      });
    });

    it('are let go while the scale is set back for a brew without the machine, and none begins', async () => {
      const settings: Partial<ISettings> = {
        bluetooth_command_delay: 1500,
        bluetooth_scale_tare_on_start_timer: false,
        haptic_feedback_active: true,
        haptic_feedback_brew_started: true,
      };
      await openEspresso({ machine, ...beside(), settings });
      machine.loseConnection();
      machine.stayAway();
      await driver.tap('start');
      await driver.wait(1000);
      expect(phase()).toBe('before');
      await driver.leave();
      await driver.wait(5000);
      expect(driver.result().vibrations).toBe(0);
    });

    it('are let go while its profile loads', async () => {
      await openEspresso({ machine, ...beside() });
      machine.loadsFor = 5000;
      await driver.press('start');
    });
  });

  it('go on where the machine is by then once the app is back from the background', async () => {
    await startEspresso({ machine, scale });
    await driver.wait(18_500);
    // Nothing flows in this part of its shot.
    await driver.sleep(3000);
    await driver.wait(WHOLE_SHOT_MS - 21_500);
    expectWholeShot();
    expect(driver.result().messages).toEqual([STARTED, ENDED]);
  });

  it('are told nothing by a stored brew that is edited, which can be recorded anew', async () => {
    const pressure = new RecordedPressure();
    await driver.open({
      mode: 'edit',
      style: PREPARATION_STYLE_TYPE.ESPRESSO,
      machine,
      scale,
      pressure,
    });
    await driver.wait(3000);
    expect(driver.result().toSensor).toEqual([]);
    expect(scale.commands).toEqual([]);
    expect(commands()).toEqual([]);

    await driver.press('reset');
    await driver.press('waitForMachine');
    machine.brew();
    await driver.wait(WHOLE_SHOT_MS);
    expectWholeShot();
    expect(driver.result().brew.pressure_profile).toBe('Profile');
  });
});
