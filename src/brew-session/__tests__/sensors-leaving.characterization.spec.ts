import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { BleScale } from './ble-scales';
import { BlePressureSensor, BleThermometer } from './ble-sensors';
import { BrewSessionDriver } from './brew-session-driver';
import { useBrewWithDevices } from './use-brew-with-devices';

/**
 * What the app lets go of with a brew that has sensors, both of which can start
 * one. They can come or go just then, and what the brew still waits for there
 * must not reach them later.
 */
describe('A brew with sensors that is left', () => {
  let driver: BrewSessionDriver;
  const { openWith } = useBrewWithDevices((own) => (driver = own));

  let sensor: BlePressureSensor;
  let thermometer: BleThermometer;

  beforeEach(() => {
    sensor = new BlePressureSensor();
    thermometer = new BleThermometer();
  });

  const open = (devices: { scale?: BleScale } = {}) =>
    openWith(
      { pressure: sensor, thermometer, ...devices },
      {
        style: PREPARATION_STYLE_TYPE.ESPRESSO,
        settings: {
          bluetooth_command_delay: 500,
          pressure_threshold_active: true,
          temperature_threshold_active: true,
        },
      },
    );
  const loses = () => {
    sensor.switchOff();
    thermometer.switchOff();
  };
  const comeBack = async () => {
    sensor.switchOn();
    thermometer.switchOn();
    await driver.wait(100);
  };
  const brew = async () => {
    await driver.press('start');
    sensor.put(9);
    thermometer.put(93);
    await driver.wait(3000);
  };

  const moments: Record<string, () => Promise<void>> = {
    'before its start': open,
    'while the pressure sensor is silent': async () => {
      spyOn(sensor, 'report').and.stub();
      await open();
    },
    'while they connect': async () => {
      loses();
      await open();
      await comeBack();
    },
    'while it is recorded': async () => {
      await open();
      await brew();
    },
    'after its end': async () => {
      await open();
      await brew();
      await driver.press('finish');
    },
    'while it is reset': async () => {
      await open({ scale: new BleScale() });
      await brew();
      await driver.press('finish');
      await driver.tap('reset');
      await driver.wait(600);
    },
  };

  const events: Record<
    string,
    [before: (() => unknown)[], after: (() => unknown)[]]
  > = {
    'they stay': [[], []],
    'they are lost just before': [[loses], [comeBack]],
    'they have just come back': [[loses, comeBack], []],
    'they are lost right after': [[], [loses, comeBack]],
  };

  for (const [moment, begin] of Object.entries(moments)) {
    for (const [event, [before, after]] of Object.entries(events)) {
      it(`${moment} listens to nothing and tells nothing more (${event})`, async () => {
        await begin();
        for (const happens of before) {
          await happens();
        }
        await driver.leave();
        const left = driver.result();

        const told = await sensor.commandsDuring(async () => {
          for (const happens of after) {
            await happens();
          }
          sensor.put(9);
          thermometer.put(95);
          await driver.wait(10_000);
        });

        // Some set themselves to zero once they have connected, with or without a brew.
        expect(told.filter((command) => command !== 'ZERO')).toEqual([]);
        expect(driver.running()).toEqual([]);
        expect(driver.result().said).toEqual(left.said);
        expect(driver.result().flow).toEqual(left.flow);
      });
    }
  }
});
