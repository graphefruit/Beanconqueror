import { Settings } from '../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { TEST_TYPE_ENUM } from '../../enums/settings/refractometer';
import { ISettings } from '../../interfaces/settings/iSettings';
import { BleRefractometer } from './ble-sensors';
import { BrewSessionDriver } from './brew-session-driver';
import { withDriver } from './with-driver';

const { POUR_OVER } = PREPARATION_STYLE_TYPE;

/** The settings of a refractometer, which the app hands on to the device. */
describe('A refractometer that connects', () => {
  let driver: BrewSessionDriver;
  withDriver((made) => (driver = made));

  let refractometer: BleRefractometer;

  beforeEach(() => {
    refractometer = new BleRefractometer();
    refractometer.switchOff();
  });

  /** Opens a brew that shows the concentration; the refractometer connects then. */
  const connect = async (settings: Partial<ISettings> = {}) => {
    await driver.open({
      mode: 'form',
      style: POUR_OVER,
      devices: { refractometer },
      settings: {
        manage_parameters: Object.assign(new Settings().manage_parameters, {
          tds: true,
        }),
        ...settings,
      },
    });
    refractometer.switchOn();
    await driver.wait(1000);
  };

  const CELSIUS = 'DF DF 01 00 01 00 C0';

  it('is told what a new installation has set: four tests, none by itself', async () => {
    await connect();
    expect(refractometer.commands.sort()).toEqual([
      CELSIUS,
      'DF DF 01 01 01 00 C1',
      'DF DF 01 03 01 04 C7',
    ]);
  });

  it('is told what the user has set', async () => {
    await connect({
      refractometer_auto_test: true,
      refractometer_test_number: 7,
    });
    expect(refractometer.commands.sort()).toEqual([
      CELSIUS,
      'DF DF 01 01 01 01 C2',
      'DF DF 01 03 01 07 CA',
    ]);
  });

  const tests: readonly [TEST_TYPE_ENUM, string][] = [
    [TEST_TYPE_ENUM.SINGLE, 'DF DF 03 00 00 C1'],
    [TEST_TYPE_ENUM.AVERAGE, 'DF DF 03 01 00 C2'],
  ];
  for (const [type, command] of tests) {
    it(`is asked for the kind of test that is set (${type})`, async () => {
      await connect({ refractometer_test_type: type });
      expect(
        await refractometer.commandsDuring(() => driver.askRefractometer()),
      ).toEqual([command]);
    });
  }
});
