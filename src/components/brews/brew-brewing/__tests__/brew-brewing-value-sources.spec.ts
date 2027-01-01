import {
  BlePressureSensor,
  BleThermometer,
  PRESSURE_SENSORS,
} from '../../../../brew-session/__tests__/ble-sensors';
import type {
  BrewSessionDriver,
  BrewSetup,
} from '../../../../brew-session/__tests__/brew-session-driver';
import {
  aMeticulous,
  MachineStub,
  SanremoStub,
} from '../../../../brew-session/__tests__/machine-stubs';
import { Move2Stub } from '../../../../brew-session/__tests__/move2-stub';
import {
  RecordedPressure,
  RecordedScale,
} from '../../../../brew-session/__tests__/recorded-devices';
import {
  importedMachineStub,
  importShot,
} from '../../../../brew-session/__tests__/silent-machine-stubs';
import { twoScales } from '../../../../brew-session/__tests__/two-scales';
import { XeniaStub } from '../../../../brew-session/__tests__/xenia-stub';
import { SCALE_TIMER_COMMAND } from '../../../../classes/devices/bluetoothDevice';
import { GaggimateDevice } from '../../../../classes/preparationDevice/gaggimate/gaggimateDevice';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { LiveViewHarness } from '../../../../test-utils/live-view-harness';
import {
  curveNames,
  tileNames,
  valueTiles,
} from '../../../../test-utils/shown-values';
import { buttonsIn } from '../../../../test-utils/tap';
import { loadUplot } from '../../graph/uplot-renderer';

const { ESPRESSO, POUR_OVER } = PREPARATION_STYLE_TYPE;

const WEIGHT = ['BREW_FLOW_WEIGHT', 'A11Y.FLOW_RATE_TILE'];
const PRESSURE = 'BREW_PRESSURE_FLOW';
const TEMPERATURE = 'BREW_TEMPERATURE_REALTIME';
const WEIGHT_CURVES = [
  'BREW_FLOW_WEIGHT',
  'BREW_FLOW_WEIGHT_PER_SECOND',
  'BREW_FLOW_WEIGHT_REALTIME',
];
const SECOND_WEIGHT_CURVES = [
  'BREW_FLOW_WEIGHT_SECOND',
  'BREW_FLOW_WEIGHT_REALTIME_SECOND',
];

const SCALE = 'Fake scale';
const SENSOR = 'Fake pressure';
const THERMOMETER = 'ThermaQ Blue';
const named = (machine: string) => `PREPARATION_DEVICE.TYPE.${machine}`;

/** Who delivers weight, pressure and temperature of an espresso where all three devices are connected. */
const DELIVERED: readonly [
  name: string,
  make: () => MachineStub | undefined,
  by: readonly [weight: string, pressure: string, temperature?: string],
  noThermometer?: string,
][] = [
  ['no machine', () => undefined, [SCALE, SENSOR, THERMOMETER]],
  [
    'a Sanremo YOU',
    () => new SanremoStub(),
    [SCALE, named('SANREMO_YOU'), named('SANREMO_YOU')],
  ],
  [
    'a Meticulous',
    () => aMeticulous(),
    [named('METICULOUS'), named('METICULOUS')],
    'BREW_DEVICE_UNUSED.NO_THERMOMETER',
  ],
  ['a Xenia', () => new XeniaStub(), [SCALE, named('XENIA'), named('XENIA')]],
  [
    'a Move 2',
    () => new Move2Stub(),
    [SCALE, named('MOVE2'), named('MOVE2')],
    'BREW_DEVICE_UNUSED.READ_AT_START',
  ],
  [
    'a GaggiMate, whose shots are only imported',
    () => importedMachineStub('GAGGIMATE'),
    [SCALE, SENSOR, THERMOMETER],
  ],
];

/**
 * Each value of a brew comes from one device, and the form and the live view
 * name that one and work with it alone. Which device is recorded is pinned in
 * the brew session.
 */
describe('BrewBrewingComponent and where its values come from', () => {
  let form: LiveViewHarness;
  let driver: BrewSessionDriver;

  beforeAll(() => loadUplot());

  beforeEach(() => {
    form = new LiveViewHarness();
    ({ driver } = form);
  });

  afterEach(async () => {
    expect(await form.close())
      .withContext('gone wrong unseen')
      .toEqual([]);
  });

  /** Opens the form with nothing connected but what `setup` says. */
  const open = (setup: Partial<BrewSetup> = {}) =>
    form.open({ pressure: undefined, ...setup });
  const openWithAll = (setup: Partial<BrewSetup> = {}) =>
    form.open({
      scale: new RecordedScale(),
      devices: { thermometer: new BleThermometer() },
      ...setup,
    });
  const inLiveView = (selector: string) =>
    form.liveView.querySelector<HTMLElement>(selector);
  /** The values of the live view with a place of their own, in their order. */
  const liveValues = () =>
    [...form.liveView.querySelectorAll<HTMLElement>('[data-value]')].map(
      ({ dataset }) => dataset['value'],
    );
  /** The connected devices that the form says it takes nothing from, each with the key of the reason. */
  const unused = () =>
    [...document.querySelectorAll<HTMLElement>('brew-unused-devices p')].map(
      (row) => [...row.children].map(({ textContent }) => textContent),
    );
  const FROM_MACHINE = 'BREW_DEVICE_UNUSED.FROM_MACHINE';
  /** How many buttons set the pressure to zero, in the form and in the live view. */
  const zeroButtons = () =>
    [document.querySelector('brew-brewing-graph'), form.liveView].map(
      (view) =>
        [...view.querySelectorAll('[role=button]')].filter(({ textContent }) =>
          textContent.includes('A11Y.ZERO_PRESSURE'),
        ).length,
    );

  for (const [name, make, [weight, pressure, temperature]] of DELIVERED) {
    it(`names one device for each of them, beside ${name}`, async () => {
      await openWithAll({ machine: make() });
      await form.openLiveView();
      expect(inLiveView('.sources').textContent).toBe(
        [
          `BREW_FLOW_WEIGHT: ${weight}`,
          `${PRESSURE}: ${pressure}`,
          ...(temperature ? [`${TEMPERATURE}: ${temperature}`] : []),
        ].join(' · '),
      );
    });

    it(`sets the pressure to zero on a tap only where the sensor measures it, beside ${name}`, async () => {
      await openWithAll({ machine: make() });
      await form.openLiveView();
      const count = pressure === SENSOR ? 1 : 0;
      expect(zeroButtons()).toEqual([count, count]);
    });
  }

  it('sets the pressure to zero in the form also with the keyboard', async () => {
    const pressure = new RecordedPressure();
    await open({ pressure });
    const tile = [
      ...document.querySelectorAll<HTMLElement>(
        'brew-brewing-graph [role=button]',
      ),
    ].find(({ textContent }) => textContent.includes('A11Y.ZERO_PRESSURE'));
    pressure.commands.length = 0;

    tile.focus();
    expect(document.activeElement).toBe(tile);
    const space = new KeyboardEvent('keydown', { key: ' ', cancelable: true });
    tile.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    tile.dispatchEvent(space);

    expect(pressure.commands).toEqual(['ZERO', 'ZERO']);
    // Else the page scrolls as well.
    expect(space.defaultPrevented).toBeTrue();
  });

  for (const kind of ['bookoo', 'coffeeSensor'] as const) {
    it(`sets no pressure to zero on a tap where the sensor cannot, as a ${kind}`, async () => {
      const pressure = new BlePressureSensor(PRESSURE_SENSORS[kind]);
      await open({ devices: { pressure } });
      await form.openLiveView();
      expect(liveValues()).toContain('pressure');
      expect(zeroButtons()).toEqual([0, 0]);
    });
  }

  for (const [name, make, by, noThermometer = FROM_MACHINE] of DELIVERED) {
    const left = [SCALE, SENSOR, THERMOMETER].filter((it) => !by.includes(it));
    it(`says of ${left.length || 'no'} connected devices why nothing is taken from them, beside ${name}`, async () => {
      await openWithAll({ machine: make() });
      expect(unused()).toEqual(
        left.map((device) => [
          device,
          device === THERMOMETER ? noThermometer : FROM_MACHINE,
        ]),
      );
    });
  }

  it('says of a sensor that its pressure is only recorded for an espresso, also where nothing else is shown', async () => {
    await form.open({ style: POUR_OVER });
    expect(unused()).toEqual([[SENSOR, 'BREW_DEVICE_UNUSED.ESPRESSO_ONLY']]);
    const devices = document.querySelector(
      '[aria-label=PREPARATION_MACHINE_DEVICES]',
    );
    expect(devices.checkVisibility()).toBeTrue();
  });

  it('says of a machine that comes to a running brew that it counts from the next one on', async () => {
    await open({
      scale: new RecordedScale(),
      otherMethod: { machine: aMeticulous() },
    });
    await driver.press('start');
    await driver.closeLiveView();
    await driver.changeMethod();
    expect(unused()).toEqual([
      [named('METICULOUS'), 'BREW_DEVICE_UNUSED.FROM_NEXT_BREW'],
    ]);

    await driver.press('finish');
    await driver.press('reset');
    expect(unused()).toEqual([[SCALE, FROM_MACHINE]]);
  });

  it('says nothing of the devices of a stored brew that is edited', async () => {
    await openWithAll({ mode: 'edit', machine: new SanremoStub() });
    expect(unused()).toEqual([]);
  });

  it('shows the pressure of a machine for each kind of brew, as it is recorded', async () => {
    await open({ machine: new SanremoStub(), style: POUR_OVER });
    expect(tileNames()).toEqual([PRESSURE, TEMPERATURE]);
    await driver.press('start');
    expect(liveValues()).toEqual(['pressure', 'temperature']);
    await driver.wait(1000);
    expect(driver.result().flow.pressureFlow.length).toBeGreaterThan(0);
  });

  it('shows the pressure of a sensor for an espresso only', async () => {
    await form.open({ style: POUR_OVER });
    expect(tileNames()).toEqual([]);
    expect(curveNames()).toEqual([]);
  });

  it('leaves a sensor as it is beside a machine that measures the pressure, also when that is tapped', async () => {
    await form.open({
      machine: new XeniaStub({ start: 0 }),
      settings: { pressure_threshold_active: true },
    });
    expect(form.sensor.commands).toEqual([]);

    valueTiles()
      .find((tile) => tile.textContent.includes(PRESSURE))
      .click();
    await form.settle();
    expect(form.sensor.commands).toEqual([]);
  });

  describe('beside a machine whose shots are only imported', () => {
    const SAMPLES = [0, 250, 500].map((t) => ({ t, cp: 9, ct: 93, v: 12 }));
    const importIt = () => {
      spyOn(GaggimateDevice.prototype, 'getRecentShots').and.resolveTo('[]');
      return importShot(driver, {
        ms: 500,
        beverageQuantity: 12,
        flow: GaggimateDevice.returnBrewFlowForShotData(SAMPLES, 5),
      });
    };

    it('shows nothing live, as it tells nothing', async () => {
      await open({ machine: importedMachineStub('GAGGIMATE') });
      expect(tileNames()).toEqual([]);
      expect(curveNames()).toEqual([]);
      await driver.press('timer');
      await driver.wait(1000);
      expect(form.liveView).toBeNull();
    });

    it('has a chip for each curve of the shot that was imported, until that is taken back', async () => {
      await open({ machine: importedMachineStub('GAGGIMATE') });
      await importIt();
      expect(curveNames()).toContain(PRESSURE);
      expect(curveNames()).toContain(TEMPERATURE);
      expect(curveNames()).toContain('BREW_FLOW_WEIGHT');
      expect(tileNames()).withContext('nothing comes live').toEqual([]);

      await driver.undoImport();
      await form.settle();
      expect(curveNames()).toEqual([]);
    });

    it('has only those of the scale again once the brew is reset at that', async () => {
      const scale = new RecordedScale();
      await open({ machine: importedMachineStub('GAGGIMATE'), scale });
      await importIt();
      expect(curveNames()).toContain(PRESSURE);

      scale.pressButton(SCALE_TIMER_COMMAND.RESET);
      await driver.wait(1000);
      expect(curveNames()).toEqual(WEIGHT_CURVES);
    });
  });

  describe('with a scale that weighs water and coffee', () => {
    const twoCells = () => new RecordedScale('scale', { twoCells: true });
    /** The lines of the weight in its tile, without the ratio. */
    const weightLines = () =>
      [...valueTiles()[0].querySelectorAll('ion-card-header > div')].filter(
        ({ textContent }) => textContent.endsWith('g'),
      ).length;

    for (const [name, setup, lines, second] of [
      ['a filter brew', { style: POUR_OVER }, 2, SECOND_WEIGHT_CURVES],
      ['an espresso, which has no water on it', { style: ESPRESSO }, 1, []],
    ] as const) {
      it(`shows ${lines === 2 ? 'both weights' : 'one weight'} for ${name}`, async () => {
        await open({ ...setup, scale: twoCells() });
        expect(tileNames()).toEqual(WEIGHT);
        expect(weightLines()).toBe(lines);
        expect(curveNames()).toEqual([...WEIGHT_CURVES, ...second]);
      });
    }

    it('shows only the weight of a Meticulous beside it', async () => {
      await open({
        style: POUR_OVER,
        scale: twoCells(),
        machine: aMeticulous(),
      });
      expect(tileNames()).toEqual([...WEIGHT, PRESSURE]);
      expect(weightLines()).toBe(1);
      expect(curveNames()).toEqual([...WEIGHT_CURVES, PRESSURE]);
    });
  });

  it('offers nothing at a scale beside a Meticulous but to weigh the beans', async () => {
    await open({
      scale: new RecordedScale(),
      machine: aMeticulous(),
      settings: {
        bluetooth_scale_ignore_weight_button_active: true,
        bluetooth_scale_espresso_just_one_cup: true,
      },
    });
    const fromScale = () =>
      buttonsIn(document.body).filter(({ name }) =>
        name.endsWith('_FROM_SCALE'),
      ).length;
    expect(driver.buttons().side).toEqual([]);
    expect(document.querySelector('brew-brewing-graph ion-checkbox'))
      .withContext('one of two cups')
      .toBeNull();
    expect(fromScale()).toBeGreaterThan(0);
    await driver.press('start');
    await driver.wait(2000);
    expect(driver.buttons().side).toEqual(['bloom']);
  });

  it('takes a weight to stop at only while the scale of the brew is there', async () => {
    const scale = new RecordedScale('scale');
    await open({
      scale,
      machine: new SanremoStub(),
      settings: twoScales({ espresso: 'scale', filter: 'other' }),
    });
    const isOpen = () =>
      ![...document.querySelectorAll('ion-input')]
        .find(({ label }) => label.endsWith('SANREMO_YOU.STOP_AT_WEIGHT'))
        .closest('ion-item').disabled;
    await driver.press('start');
    expect(isOpen()).toBeTrue();

    await driver.disconnectScale();
    await driver.connectScale(new RecordedScale('other'));
    await driver.wait(1000);
    expect(isOpen()).toBeFalse();
  });

  it('keeps the place of a sensor that fails in the middle of the brew', async () => {
    const pressure = new RecordedPressure();
    const thermometer = new BleThermometer();
    await form.open({ pressure, devices: { thermometer } });
    await driver.press('start');
    await driver.closeLiveView();
    thermometer.put(88);
    await driver.wait(1000);
    const shown = [tileNames(), curveNames()];

    thermometer.switchOff();
    await driver.wait(1000);
    expect([tileNames(), curveNames()]).toEqual(shown);
    expect(valueTiles()[1].textContent).toContain('88 °C');

    await driver.press('finish');
    await driver.wait(1000);
    expect(tileNames()).toEqual([PRESSURE]);
  });
});
