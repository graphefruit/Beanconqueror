import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { ISettings } from '../../interfaces/settings/iSettings';
import { itKnownWrong } from '../../test-utils/known-wrong';
import { BlePressureSensor, BleThermometer } from './ble-sensors';
import { BrewSessionDriver } from './brew-session-driver';
import { MachineStub, MeticulousStub, SanremoStub } from './machine-stubs';
import { NearbyDevices } from './phone-bluetooth';
import { withDriver } from './with-driver';

const { ESPRESSO } = PREPARATION_STYLE_TYPE;

/** What the sensors show, and no machine here ever does. */
const BAR = 5;
const CELSIUS = 60;

type Machines = readonly [name: string, make: () => MachineStub][];

const meticulous = (chosen?: string) =>
  new MeticulousStub({ profiles: { a: 'Profile' }, chosen });

const STARTED_BY_THE_APP: Machines = [
  ['a Sanremo YOU', () => new SanremoStub()],
  ['a Meticulous', () => meticulous('a')],
];
const STARTED_BY_HAND: Machines = [
  [
    'a Sanremo YOU that is only recorded',
    () => new SanremoStub({ mode: SanremoYOUMode.LISTENING }),
  ],
  ['a Meticulous without a chosen profile', () => meticulous()],
];

/**
 * A machine that reports values of its own delivers them and says when its shot
 * begins; a sensor beside it stays connected and does neither.
 */
describe('A sensor beside', () => {
  let driver: BrewSessionDriver;
  withDriver((made) => (driver = made));

  let pressure: BlePressureSensor;
  let thermometer: BleThermometer;

  beforeEach(() => {
    pressure = new BlePressureSensor();
    thermometer = new BleThermometer();
  });

  const open = (
    machine: MachineStub,
    devices: NearbyDevices,
    settings: Partial<ISettings> = {},
  ) =>
    driver.open({ mode: 'form', style: ESPRESSO, machine, devices, settings });
  const told = () => driver.result().toMachine.map(([, command]) => command);

  for (const [name, make] of [...STARTED_BY_THE_APP, ...STARTED_BY_HAND]) {
    itKnownWrong(
      `${name} starts nothing with its pressure`,
      'the clock starts, and with it the shot of a machine that the app controls',
      async () => {
        await open(make(), { pressure }, { pressure_threshold_active: true });
        pressure.put(BAR);
        await driver.wait(3000);
        expect([driver.buttons().phase, told()]).toEqual(['before', []]);
      },
    );
  }

  for (const [name, make] of STARTED_BY_THE_APP) {
    it(`${name} stays connected through the brew`, async () => {
      await open(make(), { pressure, thermometer });
      await driver.press('start');
      await driver.wait(5000);
      await driver.press('finish');
      expect([pressure.isConnected, thermometer.isConnected]).toEqual([
        true,
        true,
      ]);
    });

    itKnownWrong(
      `${name} leaves the pressure of the brew to it`,
      'both are recorded in one curve, which jumps between them',
      async () => {
        await open(make(), { pressure });
        await driver.press('start');
        pressure.put(BAR);
        await driver.wait(5000);
        expect(
          driver
            .result()
            .flow.pressureFlow.map(({ actual_pressure }) => actual_pressure),
        ).not.toContain(BAR);
      },
    );

    itKnownWrong(
      `${name} starts no shot with its temperature`,
      'a thermometer that is hot enough starts the machine without a tap',
      async () => {
        await open(
          make(),
          { thermometer },
          { temperature_threshold_active: true },
        );
        thermometer.put(95);
        await driver.wait(3000);
        expect(told()).toEqual([]);
      },
    );
  }

  itKnownWrong(
    'a Sanremo YOU leaves the temperature of the brew to it',
    'both are recorded in one curve, which jumps between them',
    async () => {
      await open(new SanremoStub(), { thermometer });
      thermometer.put(CELSIUS);
      await driver.press('start');
      await driver.wait(5000);
      expect(
        driver
          .result()
          .flow.temperatureFlow.map(
            ({ actual_temperature }) => actual_temperature,
          ),
      ).not.toContain(CELSIUS);
    },
  );
});
