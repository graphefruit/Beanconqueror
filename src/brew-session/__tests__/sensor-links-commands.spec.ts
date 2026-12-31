import { computed, signal } from '@angular/core';

import { makePressureDevice, PressureType } from '../../classes/devices';
import type { PressureDevice } from '../../classes/devices/pressureBluetoothDevice';
import { FakeThermometer } from '../../stores/devices/__tests__/fake-devices';
import { FakeBle } from '../../test-utils/fake-ble';
import { advance, useFakeClock } from '../../test-utils/fake-clock';
import { DEVICE_SILENCE_MS } from '../rules/deviceSilenceHint';
import {
  BrewWithSensors,
  OPENED,
  RESTART_MS,
  RESTARTED,
  SETTLE_MS,
} from './brew-with-sensors';
import { RecordedPressure } from './recorded-devices';

/** How sensors come into a brew and leave it, and what the pressure sensor is told. */
describe('SensorLinks and the sensors', () => {
  let brew: BrewWithSensors;

  useFakeClock();

  beforeEach(() => (brew = new BrewWithSensors()));

  // The fake clock fails a test that leaves a timer behind.
  afterEach(() => brew.links.dispose());

  /** The same sensors on new connections, or others. */
  function comeAnew(): void {
    brew.sensor = new RecordedPressure();
    brew.thermometer = new FakeThermometer();
    void brew.links.connected('pressure');
    void brew.links.connected('temperature');
  }

  /** Holds back the answer to the command to stop until the returned function is called. */
  function answerLater(): () => void {
    let answer: () => void;
    spyOn(brew.sensor, 'disableValueTransmission').and.returnValue(
      new Promise((resolve) => (answer = resolve)),
    );
    return () => answer();
  }

  it('sets the pressure sensor of an espresso to zero and has it send', () => {
    brew.links.open();
    expect(brew.commands()).toEqual(OPENED);
  });

  it('leaves one alone that connects before the brew opens', async () => {
    void brew.links.connected('pressure');
    void brew.links.connected('temperature');
    await advance(SETTLE_MS);
    expect(brew.commands()).toEqual([]);
    brew.links.open();
    expect(brew.commands()).toEqual(OPENED);
  });

  it('sets one that connects just before the brew opens to zero again once it had its second', async () => {
    void brew.links.connected('pressure');
    await advance(200);
    void brew.links.connected('temperature');
    brew.links.open();
    expect(brew.commands()).toEqual(OPENED);
    await advance(SETTLE_MS - 201);
    expect(brew.commands()).toEqual([]);
    await advance(1);
    expect(brew.commands()).toEqual(['ZERO']);
  });

  describe('in a brew that begins before it opens', () => {
    beforeEach(() => brew.start());

    it('sets the pressure sensor to zero once and has it send', () => {
      expect(brew.commands()).toEqual(OPENED);
      expect(brew.listeners()).toEqual([1, 1]);
    });

    it('sets it to zero no more once it opens, and hears both on', () => {
      brew.commands();
      brew.links.open();
      expect(brew.commands()).toEqual([]);
      expect(brew.listeners()).toEqual([1, 1]);
    });

    it('does not begin again when it opens after its end', () => {
      brew.startsAt = { pressure: 1, temperature: 90 };
      brew.pause();
      brew.links.open();
      expect(brew.listeners()).toEqual([0, 0]);
    });

    it('turns the pressure sensor off once it opens when a filter brew was chosen meanwhile', () => {
      brew.commands();
      brew.espresso = false;
      brew.links.open();
      expect(brew.commands()).toEqual(['DISABLE']);
      expect(brew.listeners()).toEqual([0, 1]);
    });
  });

  describe('in a filter brew that begins before it opens, for which an espresso is chosen then', () => {
    beforeEach(() => {
      brew.espresso = false;
      brew.start();
      brew.espresso = true;
    });

    const isMeasured = () => {
      brew.report('pressure', 9);
      return brew.news().length > 0;
    };

    it('turns the pressure sensor on once it opens, and measures the brew with it', async () => {
      brew.links.open();
      await advance(RESTART_MS);
      expect(brew.commands()).toEqual(RESTARTED);
      expect(isMeasured()).toBeTrue();
    });

    it('does so with the next brew already where that begins before it opens as well', async () => {
      brew.pause();
      brew.reset();
      brew.start();
      await advance(RESTART_MS);
      expect(brew.commands()).toEqual(['DISABLE', 'ZERO', 'ENABLE']);
      expect(isMeasured()).toBeTrue();
    });

    it('turns one on that connects then, no second time once it opens, and off when it is left', async () => {
      comeAnew();
      await advance(RESTART_MS);
      expect(brew.commands()).toEqual(RESTARTED);
      brew.links.open();
      brew.links.dispose();
      expect(brew.commands()).toEqual(['DISABLE']);
    });
  });

  it('uses the sensors of a brew that is reset before it opens', () => {
    brew.startsAt = { pressure: 1 };
    brew.reset();
    expect(brew.commands()).toEqual(OPENED);
    expect(brew.listeners()).toEqual([1, 0]);
  });

  it('sets the pressure sensor to zero whenever asked to, also before the brew opens', () => {
    brew.links.zeroPressure();
    expect(brew.commands()).toEqual(['ZERO']);

    brew.links.open();
    brew.start();
    brew.commands();
    brew.links.zeroPressure();
    expect(brew.commands()).toEqual(['ZERO']);
  });

  describe('a pressure sensor that cannot be set to zero', () => {
    beforeEach(() => {
      brew.sensor = Object.assign(new RecordedPressure(), {
        supportsZeroing: false,
      });
    });

    it('is not told to be, whatever happens to the brew', async () => {
      brew.links.open();
      brew.start();
      void brew.links.connected('pressure');
      await advance(SETTLE_MS);
      brew.pause();
      brew.reset();
      brew.links.zeroPressure();
      expect(brew.commands()).toEqual(['ENABLE', ...RESTARTED]);
    });

    it('is not said to be one that somebody can set to zero', () => {
      expect(brew.links.canZeroPressure()).toBeFalse();
    });
  });

  it('say that the pressure can be set to zero as long as a sensor measures it that is there', () => {
    const connected = signal<PressureDevice | null>(null);
    brew = new BrewWithSensors(connected);
    const can = computed(() => brew.links.canZeroPressure());
    expect(can()).toBeFalse();
    connected.set(new RecordedPressure());
    expect(can()).toBeTrue();

    brew.machine = true;
    expect(brew.links.canZeroPressure())
      .withContext('beside a machine')
      .toBeFalse();
    brew.machine = false;
    brew.espresso = false;
    expect(brew.links.canZeroPressure())
      .withContext('in a filter brew')
      .toBeFalse();
  });

  it('does without sensors', async () => {
    brew.sensor = null;
    brew.thermometer = null;
    brew.startsAt = { pressure: 1, temperature: 90 };
    brew.links.open();
    brew.start();
    brew.pause();
    brew.resume();
    brew.reset();
    brew.links.zeroPressure();
    await brew.links.connected('pressure');
    await brew.links.connected('temperature');
    brew.espresso = false;
    await brew.links.sourcesChanged();
    brew.espresso = true;
    await brew.links.sourcesChanged();
    expect(() => brew.links.dispose()).not.toThrow();
    expect(brew.news()).toEqual([]);
  });

  describe('a sensor that connects while the brew is open', () => {
    beforeEach(() => {
      brew.links.open();
      brew.commands();
    });

    it('is told to stop, and 300 ms after its answer to send', async () => {
      const answer = answerLater();
      let sends = false;
      void brew.links.connected('pressure').then(() => (sends = true));
      await advance(SETTLE_MS - 1);
      expect(brew.commands()).toEqual([]);
      answer();
      await advance(RESTART_MS - 1);
      expect(brew.commands()).toEqual(['ZERO']);
      expect(sends).toBeFalse();

      await advance(1);
      expect(brew.commands()).toEqual(['ENABLE']);
      expect(sends).toBeTrue();
    });

    it('is recorded by the brew that runs, the pressure once it is told to send', async () => {
      brew.start();
      const before = brew.sensor;
      comeAnew();
      expect(before.pressureChange.observed).toBeFalse();
      expect(brew.listeners()).toEqual([0, 1]);

      await advance(RESTART_MS);
      expect(brew.commands()).toEqual(RESTARTED);
      brew.report('pressure', 9);
      brew.report('temperature', 93);
      expect(brew.news()).toEqual([
        ['pressure', { actual: 9, old: 0 }],
        ['temperature', { actual: 93, old: 0 }],
      ]);
    });

    it('starts the brew where its value does, and is not listened to where it does not', async () => {
      comeAnew();
      await advance(RESTART_MS);
      expect(brew.listeners()).toEqual([0, 0]);

      brew.startsAt = { pressure: 1, temperature: 90 };
      comeAnew();
      await advance(RESTART_MS);
      brew.report('pressure', 1);
      brew.report('temperature', 90);
      expect(brew.news()).toEqual([
        ['pressure', 'reached'],
        ['temperature', 'reached'],
      ]);
    });

    it('is set to zero a second after it connected', async () => {
      void brew.links.connected('pressure');
      await advance(SETTLE_MS - 1);
      expect(brew.commands()).toEqual(RESTARTED);
      await advance(1);
      expect(brew.commands()).toEqual(['ZERO']);
    });

    it('is not set to zero under the pressure of a brew that runs by then', async () => {
      void brew.links.connected('pressure');
      await advance(SETTLE_MS - 1);
      brew.start();
      brew.commands();
      await advance(1);
      expect(brew.commands()).toEqual([]);
    });

    // In each of them the machine can press on it.
    const moments: Record<string, () => void> = {
      'the app waits for the first weight': () => (brew.waitsForWeight = true),
      'the brew runs': () => brew.start(),
      'the brew has stopped': () => {
        brew.start();
        brew.pause();
      },
    };
    for (const [moment, begin] of Object.entries(moments)) {
      it(`is not set to zero while ${moment}, but with the reset`, async () => {
        begin();
        brew.commands();
        void brew.links.connected('pressure');
        await advance(SETTLE_MS);
        expect(brew.commands()).toEqual(RESTARTED);
        brew.reset();
        expect(brew.commands()).toEqual(['ZERO']);
      });
    }

    describe('and was not set to zero, as a brew ran by then,', () => {
      beforeEach(async () => {
        brew.startsAt = { pressure: 1 };
        brew.start();
        void brew.links.connected('pressure');
        await advance(SETTLE_MS);
        expect(brew.commands()).toEqual(RESTARTED);
      });

      it('is set to zero once with the reset, before it can start the next one', () => {
        brew.pause();
        brew.reset(() => expect(brew.commands()).toEqual([]));
        expect(brew.commands()).toEqual(['ZERO']);
        expect(brew.listeners()).toEqual([1, 0]);
        brew.reset();
        expect(brew.commands()).toEqual([]);
      });

      it('is not where the next one has begun before that reset is through', () => {
        brew.reset(() => brew.start('pressure'));
        expect(brew.commands()).toEqual([]);
        brew.pause();
        brew.reset();
        expect(brew.commands()).toEqual(['ZERO']);
      });

      it('is not when somebody has asked for it meanwhile', () => {
        brew.links.zeroPressure();
        brew.commands();
        brew.reset();
        expect(brew.commands()).toEqual([]);
      });
    });

    it('is told no more when it goes within the 300 ms', async () => {
      const { sensor } = brew;
      void brew.links.connected('pressure');
      await advance(100);
      brew.links.disconnected('pressure');
      brew.sensor = null;
      await advance(SETTLE_MS);
      expect(sensor.commands).toEqual(['DISABLE']);
    });

    it('is told no more when another one comes within the 300 ms', async () => {
      const { sensor } = brew;
      void brew.links.connected('pressure');
      await advance(100);
      comeAnew();
      await advance(SETTLE_MS - 1);
      expect(sensor.commands).toEqual(['DISABLE']);
      expect(brew.commands()).toEqual(RESTARTED);
    });

    it('is not set to zero for a filter brew that is chosen within the second', async () => {
      void brew.links.connected('pressure');
      await advance(SETTLE_MS - 1);
      brew.espresso = false;
      await brew.links.sourcesChanged();
      await advance(1);
      expect(brew.commands()).not.toContain('ZERO');
    });

    it('stays off when a filter brew is chosen within the 300 ms', async () => {
      void brew.links.connected('pressure');
      await advance(100);
      brew.espresso = false;
      await brew.links.sourcesChanged();
      await advance(RESTART_MS);
      expect(brew.commands().at(-1)).toBe('DISABLE');
    });
  });

  // It is not measured with the pressure.
  describe('the pressure sensor of a filter brew', () => {
    beforeEach(() => {
      brew.espresso = false;
      brew.startsAt = { pressure: 1 };
      brew.links.open();
    });

    it('is left alone when the brew opens', () => {
      expect(brew.commands()).toEqual([]);
    });

    it('is left alone when it connects late', async () => {
      void brew.links.connected('pressure');
      await advance(SETTLE_MS);
      expect(brew.commands()).toEqual([]);
    });

    it('is left alone from the start until the brew is left', () => {
      brew.startsAt = {};
      brew.links.zeroPressure();
      brew.start();
      brew.reset();
      brew.links.dispose();
      expect(brew.commands()).toEqual([]);
    });

    it('is turned off once when it was an espresso before', async () => {
      brew.espresso = true;
      void brew.links.sourcesChanged();
      await advance(SETTLE_MS);
      brew.commands();
      brew.espresso = false;
      await brew.links.sourcesChanged();
      brew.links.dispose();
      expect(brew.commands()).toEqual(['DISABLE']);
    });

    it('is not listened to, whenever it connects', async () => {
      void brew.links.connected('pressure');
      await advance(RESTART_MS);
      brew.start();
      expect(brew.listeners()).toEqual([0, 1]);
    });
  });

  it('hears no more of a sensor that went away', () => {
    brew.links.open();
    brew.start();
    brew.links.disconnected('pressure');
    expect(brew.listeners()).toEqual([0, 1]);
    brew.links.disconnected('temperature');
    expect(brew.listeners()).toEqual([0, 0]);
  });

  describe('when another method is chosen', () => {
    it('turns the pressure sensor off for a filter brew, and listens to it no more', async () => {
      brew.startsAt = { pressure: 1, temperature: 90 };
      brew.links.open();
      brew.commands();
      brew.espresso = false;
      await brew.links.sourcesChanged();
      expect(brew.commands()).toEqual(['DISABLE']);
      expect(brew.listeners()).toEqual([0, 1]);
    });

    it('turns it on for an espresso as one that connects', async () => {
      brew.espresso = false;
      brew.startsAt = { pressure: 1 };
      brew.links.open();
      brew.espresso = true;
      let sends = false;
      void brew.links.sourcesChanged().then(() => (sends = true));
      await advance(RESTART_MS - 1);
      expect(brew.commands()).toEqual(['DISABLE']);
      expect(sends).toBeFalse();

      await advance(1);
      expect(brew.commands()).toEqual(['ENABLE']);
      expect(sends).toBeTrue();
      expect(brew.listeners()).toEqual([1, 0]);

      // Nobody else does so once it has connected.
      await advance(SETTLE_MS - RESTART_MS);
      expect(brew.commands()).toEqual(['ZERO']);
    });

    it('sets one that has just connected to zero once', async () => {
      brew.espresso = false;
      brew.links.open();
      void brew.links.connected('pressure');
      await advance(SETTLE_MS - 1);
      brew.espresso = true;
      void brew.links.sourcesChanged();
      await advance(SETTLE_MS);
      expect(brew.commands()).toEqual([...RESTARTED, 'ZERO']);
    });

    it('tells it so once, and nothing when it counts as before', async () => {
      brew.links.open();
      brew.commands();
      await brew.links.sourcesChanged();
      expect(brew.commands()).toEqual([]);

      brew.espresso = false;
      await brew.links.sourcesChanged();
      await brew.links.sourcesChanged();
      expect(brew.commands()).toEqual(['DISABLE']);
    });
  });

  describe('beside a machine that measures the same', () => {
    beforeEach(() => (brew.machine = true));

    it('are told nothing and not listened to, whatever happens to the brew', async () => {
      brew.links.open();
      comeAnew();
      await advance(SETTLE_MS);
      brew.start();
      brew.pause();
      brew.resume();
      await brew.links.sourcesChanged();
      expect(brew.listeners()).toEqual([0, 0]);
      brew.reset();
      brew.links.zeroPressure();
      brew.links.dispose();
      expect(brew.commands()).toEqual([]);
    });

    it('can start a brew, but are not recorded by it', async () => {
      brew.startsAt = { pressure: 3 };
      brew.links.open();
      expect(brew.commands()).toEqual(OPENED);
      brew.report('pressure', 3);
      brew.start('pressure');
      brew.report('pressure', 9);
      brew.report('temperature', 93);
      expect(brew.news()).toEqual([['pressure', 'reached']]);
      await brew.links.sourcesChanged();
      expect(brew.listeners()).toEqual([0, 0]);

      brew.reset();
      brew.report('pressure', 9);
      expect(brew.news()).toEqual([['pressure', 'reached']]);
      expect(brew.commands()).toEqual([]);
    });

    it('take over in the brew that runs when it leaves the values to them', async () => {
      brew.links.open();
      brew.start();
      brew.machine = false;
      void brew.links.sourcesChanged();
      expect(brew.listeners()).toEqual([0, 1]);
      // Asked again before the pressure sensor is told to send.
      await advance(RESTART_MS - 1);
      void brew.links.sourcesChanged();
      expect(brew.listeners()).toEqual([0, 1]);
      await advance(1);
      expect(brew.listeners()).toEqual([1, 1]);
      expect(brew.commands()).toEqual(RESTARTED);
    });

    it('are let go once it is chosen while they wait to start a brew', () => {
      brew.machine = false;
      brew.startsAt = { pressure: 3, temperature: 90 };
      brew.links.open();
      brew.commands();
      expect(brew.listeners()).toEqual([1, 1]);

      brew.machine = true;
      brew.startsAt = {};
      void brew.links.sourcesChanged();
      expect(brew.listeners()).toEqual([0, 0]);
      expect(brew.commands()).toEqual(['DISABLE']);
    });
  });

  describe('a command that is not taken', () => {
    const ZERO = 'Pressure device - set to zero failed';
    const ON = 'Pressure device - enable transmission failed';
    const OFF = 'Pressure device - disable transmission failed';

    it('is not waited for when a sensor never says that it is at zero', () => {
      spyOn(brew.sensor, 'updateZero').and.returnValue(
        new Promise(() => undefined),
      );
      brew.links.open();
      brew.start();
      brew.report('pressure', 9);
      expect(brew.commands()).toEqual(['ENABLE']);
      expect(brew.news()).toEqual([['pressure', { actual: 9, old: 0 }]]);
    });

    // What each driver makes of a sensor that refuses to be set to zero, to stop and to send.
    const refusals: Record<PressureType, readonly string[]> = {
      [PressureType.PRS]: [ZERO, ZERO],
      [PressureType.POPSICLE]: [ZERO, ZERO],
      [PressureType.DIRECT]: [ZERO, ZERO],
      [PressureType.BOKOOPRESSURE]: [ON, OFF, ON],
      [PressureType.COFFEESENSOR]: [],
      [PressureType.GEISINGER]: [],
    };
    describe('by a real driver', () => {
      const ble = new FakeBle();

      beforeEach(() => {
        ble.install();
        const refuse = (...args: unknown[]) => (args[5] as () => void)();
        Object.assign((window as unknown as { ble: object }).ble, {
          write: refuse,
          writeWithoutResponse: refuse,
          read: (...args: unknown[]) => (args[4] as () => void)(),
        });
      });

      afterEach(() => ble.uninstall());

      for (const type of Object.values(PressureType)) {
        it(`is told of, and the brew goes on (${type})`, async () => {
          const sensor = makePressureDevice(type, {
            id: 'AA:BB',
            name: 'Sensor',
            rssi: -50,
          } as never);
          brew = new BrewWithSensors(() => sensor);
          brew.links.open();
          brew.start();
          void brew.links.connected('pressure');
          await advance(SETTLE_MS);
          expect(brew.news()).toEqual([...refusals[type]]);

          sensor.pressureChange.emit({ actual: 9, old: 0, date: new Date() });
          expect(brew.news()).toEqual([['pressure', { actual: 9, old: 0 }]]);
        });
      }
    });
  });

  describe('once the brew was left', () => {
    it('turns the pressure sensor off, and nothing goes on whatever comes', async () => {
      brew.startsAt = { pressure: 1, temperature: 90 };
      brew.links.open();
      brew.start();
      brew.commands();
      brew.links.dispose();
      expect(brew.commands()).toEqual(['DISABLE']);

      brew.links.open();
      brew.start();
      brew.resume();
      brew.reset();
      brew.links.zeroPressure();
      void brew.links.connected('pressure');
      void brew.links.connected('temperature');
      brew.espresso = false;
      void brew.links.sourcesChanged();
      brew.espresso = true;
      void brew.links.sourcesChanged();
      await advance(2 * DEVICE_SILENCE_MS);
      expect(brew.commands()).toEqual([]);
      expect(brew.listeners()).toEqual([0, 0]);
      expect(brew.news()).toEqual([]);
    });

    it('listens to nothing anew when a reset ends that had begun before', () => {
      brew.startsAt = { pressure: 1, temperature: 90 };
      brew.links.open();
      brew.reset(() => brew.links.dispose());
      expect(brew.listeners()).toEqual([0, 0]);
    });

    it('tells a sensor that was just connecting nothing more than to stop', async () => {
      brew.links.open();
      brew.commands();
      let sends = false;
      void brew.links.connected('pressure').then(() => (sends = true));
      await advance(100);
      brew.links.dispose();
      await advance(1000);
      expect(brew.commands()).toEqual(['DISABLE', 'DISABLE']);
      expect(sends).toBeFalse();
    });

    it('does nothing more with an answer that comes too late', async () => {
      brew.links.open();
      brew.commands();
      const answer = answerLater();
      void brew.links.connected('pressure');
      brew.links.dispose();
      answer();
      await advance(1000);
      expect(brew.commands()).toEqual([]);
    });

    it('takes back the hint about a silent sensor, and gives none later', async () => {
      brew.startsAt = { pressure: 1 };
      brew.links.open();
      await advance(DEVICE_SILENCE_MS);
      expect(brew.links.silenceHint()).not.toBeNull();
      brew.links.dispose();
      expect(brew.links.silenceHint()).toBeNull();

      brew = new BrewWithSensors();
      brew.startsAt = { pressure: 1 };
      brew.links.open();
      await advance(1000);
      brew.links.dispose();
      await advance(DEVICE_SILENCE_MS);
      expect(brew.news()).toEqual([]);
    });

    it('turns the pressure sensor off once, although the form and its graph both leave the brew', () => {
      brew.links.open();
      brew.commands();
      brew.links.dispose();
      brew.links.dispose();
      expect(brew.commands()).toEqual(['DISABLE']);
    });
  });
});
