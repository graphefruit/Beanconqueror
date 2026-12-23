import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { ISettings } from '../../interfaces/settings/iSettings';
import { itKnownWrong } from '../../test-utils/known-wrong';
import { BlePressureSensor, BleThermometer } from './ble-sensors';
import { BrewSessionDriver } from './brew-session-driver';
import { aMeticulous, MachineStub, SanremoStub } from './machine-stubs';
import { Move2Stub } from './move2-stub';
import { NearbyDevices } from './phone-bluetooth';
import { useBrewWithDevices } from './use-brew-with-devices';
import { XeniaStub } from './xenia-stub';

const { ESPRESSO } = PREPARATION_STYLE_TYPE;

/** What the sensors show, and no machine here ever does. */
const BAR = 5.2;
const CELSIUS = 60;

type Machines = readonly [name: string, make: () => MachineStub][];

const STARTED_BY_THE_APP: Machines = [
  ['a Sanremo YOU', () => new SanremoStub()],
  ['a Meticulous', () => aMeticulous()],
  ['a Xenia', () => new XeniaStub()],
  ['a Move 2', () => new Move2Stub()],
];
const STARTED_BY_HAND: Machines = [
  [
    'a Sanremo YOU that is only recorded',
    () => new SanremoStub({ mode: SanremoYOUMode.LISTENING }),
  ],
  [
    'a Meticulous without a chosen profile',
    () => aMeticulous({ chosen: false }),
  ],
];

/**
 * A machine that reports values of its own delivers them and says when its shot
 * begins; a sensor beside it stays connected and does neither. Only a Move 2
 * leaves the temperature to it.
 */
describe('A sensor beside', () => {
  let driver: BrewSessionDriver;
  const { openWith, phase, commands, pressures, temperatures } =
    useBrewWithDevices((own) => (driver = own));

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
  ) => openWith(devices, { style: ESPRESSO, machine, settings });

  for (const [name, make] of [...STARTED_BY_THE_APP, ...STARTED_BY_HAND]) {
    itKnownWrong(
      `${name} starts nothing with its pressure`,
      'the clock starts, and with it the shot of a machine that the app controls',
      async () => {
        await open(make(), { pressure }, { pressure_threshold_active: true });
        const told = commands();
        pressure.put(BAR);
        await driver.wait(3000);
        expect([phase(), commands()]).toEqual(['before', told]);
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
        expect(pressures()).not.toContain(BAR);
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
        const told = commands();
        thermometer.put(95);
        await driver.wait(3000);
        expect(commands()).toEqual(told);
      },
    );
  }

  /** Brews for five seconds on this machine beside the thermometer. */
  const brewBesideThermometer = async (machine: MachineStub) => {
    await open(machine, { thermometer });
    thermometer.put(CELSIUS);
    await driver.press('start');
    await driver.wait(5000);
  };

  for (const [name, make] of [
    ['a Sanremo YOU', () => new SanremoStub()],
    ['a Xenia', () => new XeniaStub()],
  ] as const) {
    itKnownWrong(
      `${name} leaves the temperature of the brew to it`,
      'both are recorded in one curve, which jumps between them',
      async () => {
        await brewBesideThermometer(make());
        expect(temperatures()).not.toContain(CELSIUS);
      },
    );
  }

  it('a Meticulous delivers the temperature that it does not tell, and leaves it the flow of each second', async () => {
    await brewBesideThermometer(aMeticulous());
    expect(new Set(temperatures())).toEqual(new Set([CELSIUS]));
    const seconds = driver
      .result()
      .flow.waterFlow.map(({ brew_time }) => brew_time);
    expect([...new Set(seconds)]).toEqual(['0', '1', '2', '3', '4']);
  });

  itKnownWrong(
    'a Move 2 delivers the temperature of the brew, of which that machine only tells the one at the start',
    'both are recorded in one curve, which jumps between them',
    async () => {
      await brewBesideThermometer(new Move2Stub());
      expect(new Set(temperatures())).toEqual(new Set([CELSIUS]));
    },
  );
});
