import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { BrewChooseGraphReferenceComponent } from '../../../../app/brew/brew-choose-graph-reference/brew-choose-graph-reference.component';
import { BleScale } from '../../../../brew-session/__tests__/ble-scales';
import {
  BlePressureSensor,
  BleThermometer,
} from '../../../../brew-session/__tests__/ble-sensors';
import type {
  BrewSessionDriver,
  BrewSetup,
} from '../../../../brew-session/__tests__/brew-session-driver';
import { SanremoStub } from '../../../../brew-session/__tests__/machine-stubs';
import type { NearbyDevices } from '../../../../brew-session/__tests__/phone-bluetooth';
import { RecordedScale } from '../../../../brew-session/__tests__/recorded-devices';
import { twoScales } from '../../../../brew-session/__tests__/two-scales';
import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { Settings } from '../../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import type { ISettings } from '../../../../interfaces/settings/iSettings';
import type { FakeBleDevice } from '../../../../test-utils/fake-bluetooth';
import { LiveViewHarness } from '../../../../test-utils/live-view-harness';
import {
  curveChips,
  curveNames,
  tileNames,
  tileWidths,
  valueTiles,
} from '../../../../test-utils/shown-values';
import { buttonsIn, tap } from '../../../../test-utils/tap';
import { FlowProfileReader } from '../../graph/flow-profile-reader.service';
import { loadUplot, UplotRenderer } from '../../graph/uplot-renderer';

/** Milliseconds of real time in which the browser paints. */
const LONGEST_PAINT_MS = 2000;

interface Kind {
  readonly name: keyof NearbyDevices;
  readonly make: () => FakeBleDevice;
  readonly tiles: readonly string[];
  /** The curves that a new installation shows. */
  readonly curves: readonly string[];
  /** What the graph listens to. */
  readonly event: string;
}

const KINDS: readonly Kind[] = [
  {
    name: 'scale',
    make: () => new BleScale(),
    tiles: ['BREW_FLOW_WEIGHT', 'A11Y.FLOW_RATE_TILE'],
    curves: [
      'BREW_FLOW_WEIGHT',
      'BREW_FLOW_WEIGHT_PER_SECOND',
      'BREW_FLOW_WEIGHT_REALTIME',
    ],
    event: 'flowChange',
  },
  {
    name: 'pressure',
    make: () => new BlePressureSensor(),
    tiles: ['BREW_PRESSURE_FLOW'],
    curves: ['BREW_PRESSURE_FLOW'],
    event: 'pressureChange',
  },
  {
    name: 'thermometer',
    make: () => new BleThermometer(),
    tiles: ['BREW_TEMPERATURE_REALTIME'],
    curves: ['BREW_TEMPERATURE_REALTIME'],
    event: 'temperatureChange',
  },
];

/**
 * The form of an espresso shows what the connected devices deliver. What they
 * are told and what is recorded of them is pinned in the brew session.
 */
describe('BrewBrewingComponent with devices that come and go', () => {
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

  /** Opens the form; sensors are heard before a brew only where they can start it. */
  const openWith = (
    devices: NearbyDevices,
    settings: Partial<ISettings> = {},
  ) =>
    form.open({
      pressure: undefined,
      devices,
      settings: {
        pressure_threshold_active: true,
        temperature_threshold_active: true,
        ...settings,
      },
    });

  const graph = () => document.querySelector<HTMLElement>('brew-brewing-graph');
  const curves = () =>
    curveNames(curveChips().filter((chip) => chip.ariaPressed === 'true'));
  const tapChip = async (name: string) => {
    const chip = curveChips().find(({ textContent }) => textContent === name);
    (chip as HTMLElement).click();
    await form.settle();
  };
  const isDrawn = () => graph().querySelector('canvas') !== null;
  /** A hidden graph is drawn once the browser has given it a size, for which the clock of a test does not wait. */
  const untilDrawn = async () => {
    const asked = performance.now();
    while (!isDrawn() && performance.now() - asked < LONGEST_PAINT_MS) {
      await form.settle();
    }
    return isDrawn();
  };

  it('shows the tiles, the curves and the graph of all that is there when it opens', async () => {
    await openWith(
      Object.fromEntries(KINDS.map(({ name, make }) => [name, make()])),
    );
    expect(tileNames()).toEqual(KINDS.flatMap((kind) => kind.tiles));
    expect(tileWidths()).toEqual(new Set(['3']));
    expect(curves()).toEqual(KINDS.flatMap((kind) => kind.curves));
    expect(await untilDrawn()).toBeTrue();
  });

  for (const { name, make, event, ...shown } of KINDS) {
    describe(`(${name})`, () => {
      let device: FakeBleDevice;

      beforeEach(() => {
        device = make();
      });

      it('shows those of a device that connects later', async () => {
        device.switchOff();
        await openWith({ [name]: device });
        expect(tileNames()).toEqual([]);
        expect(isDrawn()).toBeFalse();

        device.switchOn();
        await driver.wait(1000);

        expect(tileNames()).toEqual(shown.tiles);
        expect(tileWidths()).toEqual(new Set([`${12 / shown.tiles.length}`]));
        expect(curves()).toEqual(shown.curves);
        expect(await untilDrawn()).toBeTrue();
      });

      it('neither shows nor hears one that goes before the brew, until it is back', async () => {
        await openWith({ [name]: device });
        expect(tileNames()).toEqual(shown.tiles);
        expect(driver.running()).toContain(event);

        device.switchOff();
        await driver.wait(1000);
        expect(tileNames()).toEqual([]);
        expect(curves()).toEqual([]);
        expect(driver.running()).not.toContain(event);

        // The app finds it by itself.
        device.switchOn();
        await driver.wait(6000);
        expect(tileNames()).toEqual(shown.tiles);
        expect(driver.running()).toContain(event);
      });
    });
  }

  it('draws the graph of a scale that connects while the form still waits for its machine', async () => {
    const machine = new SanremoStub();
    machine.answersAfter = 5000;
    const scale = new BleScale();
    scale.switchOff();
    await form.open({
      pressure: undefined,
      devices: { scale },
      machine,
      unanswered: true,
    });
    expect(isDrawn()).toBeFalse();

    scale.switchOn();
    await driver.wait(1000);

    expect(tileNames()).toEqual(KINDS[0].tiles);
    expect(tileWidths()).toEqual(new Set(['6']));
    expect(await untilDrawn()).toBeTrue();
  });

  describe('a scale that is lost in the middle of a brew', () => {
    let scale: BleScale;
    /** The tile with the weight, as it was before. */
    let weight: HTMLIonColElement;

    const line = () => document.querySelector('.recording-row');
    const inLiveView = (value: string) =>
      form.liveView.querySelector(`[data-value=${value}]`)?.textContent;
    const fromScale = () =>
      buttonsIn(document.body)
        .map(({ name }) => name)
        .filter((name) => name.endsWith('_FROM_SCALE'));
    /** The app looks for it for some seconds before it connects it anew. */
    const findAgain = async () => {
      scale.switchOn();
      await driver.wait(6000);
    };

    beforeEach(async () => {
      scale = new BleScale();
      await openWith(
        { scale },
        // No first drip by then.
        { bluetooth_scale_first_drip_threshold: 20 },
      );
      await driver.press('start');
      scale.put({ brew: 12 });
      await driver.wait(2000);
      [weight] = valueTiles();
    });

    afterEach(findAgain);

    it('leaves its tiles with the last reading, its curves and the line about the recording where they are', async () => {
      await driver.closeLiveView();
      const expectAsBefore = () => {
        expect(valueTiles()[0]).withContext('not built anew').toBe(weight);
        expect(weight.textContent).toContain('12 g');
        expect(tileNames()).toEqual(KINDS[0].tiles);
        expect(tileWidths()).toEqual(new Set(['6']));
        expect(curves()).toEqual(KINDS[0].curves);
        expect(line()).not.toBeNull();
      };
      expectAsBefore();

      scale.switchOff();
      await driver.wait(3000);
      expectAsBefore();

      await findAgain();
      expectAsBefore();
    });

    it('leaves the weight and the flow in the live view', async () => {
      expect(inLiveView('weight')).toBe('12.0');
      scale.switchOff();
      await driver.wait(3000);
      expect(inLiveView('weight')).toBe('12.0');
      expect(inLiveView('flow')).toBeDefined();
    });

    it('takes its last reading along once it is back but sends nothing, which the form and the live view say', async () => {
      const hint = 'DEVICE_SILENCE_HINT.SCALE';
      const flow = valueTiles()[1];
      scale.switchOff();
      scale.silent = true;
      await findAgain();
      await driver.wait(5000);

      for (const value of ['weight', 'flow']) {
        expect(inLiveView(value)).withContext(value).toBe('–');
      }
      expect(form.liveView.textContent).toContain(hint);
      await driver.closeLiveView();
      expect(graph().textContent).toContain(hint);
      expect(weight.textContent).toContain('? g');
      expect(weight.textContent).toContain('(1 / ?)');
      expect(weight.textContent).not.toContain('12');
      expect(flow.textContent).toContain('? g/s');
      expect(tileNames()).withContext('their place').toEqual(KINDS[0].tiles);
      expect(fromScale()).withContext('to take over').toEqual([]);

      scale.silent = false;
      await driver.wait(100);
      expect(graph().textContent).not.toContain(hint);
      expect(weight.textContent).toContain('12 g');
      expect(fromScale().length).toBeGreaterThan(0);
    });

    it('is there again only with its first weight when it comes back silent, also once the brew is reset', async () => {
      await driver.closeLiveView();
      scale.switchOff();
      scale.silent = true;
      await findAgain();
      await driver.press('finish');
      await driver.press('reset');
      expect(tileNames()).toEqual([]);
      expect(fromScale()).toEqual([]);

      await driver.press('start');
      expect(tileNames()).toEqual(KINDS[0].tiles);
      expect(tileWidths()).toEqual(new Set(['6']));
      await driver.press('finish');
      await driver.press('reset');

      const setAwaited = spyOn(UplotRenderer.prototype, 'setAwaited');
      scale.silent = false;
      await driver.wait(100);
      expect(tileNames()).toEqual(KINDS[0].tiles);
      expect(curves()).toEqual(KINDS[0].curves);
      expect([...setAwaited.calls.mostRecent().args[0]])
        .withContext('there is room for its axes')
        .toContain('weight');
      expect(fromScale().length).toBeGreaterThan(0);
    });

    it('takes along what only works with it, and the first drip can be taken by hand', async () => {
      await driver.closeLiveView();
      expect(driver.buttons().side).toEqual(['tare', 'bloom']);
      expect(fromScale().length).toBeGreaterThan(0);

      scale.switchOff();
      await driver.wait(1000);

      expect(driver.buttons().side).toEqual(['bloom', 'drip']);
      expect(fromScale()).toEqual([]);
    });

    it('is shown no more once the brew is over', async () => {
      await driver.closeLiveView();
      scale.switchOff();
      await driver.wait(1000);
      await driver.press('finish');
      await driver.wait(1000);
      expect(tileNames()).toEqual([]);
      expect(curves()).toEqual([]);
    });
  });

  it('neither offers to ignore the weight nor says where it comes from while another scale than that of the brew is connected', async () => {
    const scale = new RecordedScale('scale');
    await form.open({
      pressure: undefined,
      scale,
      settings: {
        ...twoScales({ espresso: 'scale', filter: 'other' }),
        bluetooth_scale_ignore_weight_button_active: true,
      },
    });
    await driver.press('start');
    const { side } = driver.buttons();
    expect(side).toContain('ignore');
    const saysWhereFrom = () => form.liveView.textContent.includes('LIVE.FROM');
    expect(saysWhereFrom()).toBeTrue();

    await driver.disconnectScale();
    await driver.connectScale(new RecordedScale('other'));
    await driver.wait(1000);
    expect(driver.buttons().side).not.toContain('ignore');
    expect(saysWhereFrom()).toBeFalse();

    await driver.disconnectScale();
    await driver.connectScale(scale.connectedAgain());
    await driver.wait(1000);
    expect(driver.buttons().side).toEqual(side);
    expect(saysWhereFrom()).toBeTrue();
  });

  describe('with a scale alone and a graph to compare with, which has more than that', () => {
    const at = { timestamp: '08:00:01.000', brew_time: '1.0' };
    const compareWith: BrewFlow = Object.assign(new BrewFlow(), {
      weight: [{ ...at, actual_weight: 20 }],
      waterFlow: [{ ...at, value: 2 }],
      realtimeFlow: [{ ...at, flow_value: 2 }],
      pressureFlow: [{ ...at, actual_pressure: 9 }],
      temperatureFlow: [{ ...at, actual_temperature: 93 }],
    });
    const PRESSURE = 'BREW_PRESSURE_FLOW';
    const TEMPERATURE = 'BREW_TEMPERATURE_REALTIME';
    let setSeries: jasmine.Spy<UplotRenderer['setSeries']>;
    let setVisible: jasmine.Spy<UplotRenderer['setVisible']>;

    beforeEach(() => {
      setSeries = spyOn(UplotRenderer.prototype, 'setSeries').and.callThrough();
      setVisible = spyOn(
        UplotRenderer.prototype,
        'setVisible',
      ).and.callThrough();
    });

    const openBeside = (settings: BrewSetup['settings'] = {}) =>
      form.open({
        pressure: undefined,
        scale: new RecordedScale(),
        compareWith,
        settings,
      });
    /** The lines of the other graph that the user sees. */
    const compared = () => {
      const visible = new Map(setVisible.calls.allArgs());
      return setSeries.calls
        .mostRecent()
        .args[0].filter(
          ({ kind, id }) => kind === 'reference' && visible.get(id),
        )
        .map(({ id }) => id);
    };
    /** Chooses a stored graph with the button of the form. */
    const chooseAnother = async () => {
      spyOn(FlowProfileReader.prototype, 'read').and.resolveTo(compareWith);
      tap(document.body, 'A11Y.CHOOSE_REFERENCE_GRAPH');
      await form.settle();
      await TestBed.inject(ModalController).dismiss(
        { graph: { config: { uuid: 'other' }, flow_profile: 'other.json' } },
        undefined,
        BrewChooseGraphReferenceComponent.COMPONENT_ID,
      );
      await form.settle();
    };

    it('shows every line of that, and a chip for each', async () => {
      await openBeside();
      expect(compared()).toEqual([
        'weight',
        'flowPerSecond',
        'realtimeFlow',
        'pressure',
        'temperature',
      ]);
      expect(curves()).toEqual([...KINDS[0].curves, PRESSURE, TEMPERATURE]);
    });

    it('leaves out what the settings hide, until its chip is tapped', async () => {
      const { graph } = new Settings();
      graph.ESPRESSO.pressure = false;
      await openBeside({ graph });
      expect(compared()).not.toContain('pressure');
      expect(compared()).toContain('temperature');
      expect(curves()).not.toContain(PRESSURE);

      await tapChip(PRESSURE);
      expect(compared()).toContain('pressure');
    });

    it('leaves out what the user has hidden, also of the next graph to compare with', async () => {
      await openBeside();
      await tapChip(PRESSURE);
      expect(compared()).not.toContain('pressure');

      await chooseAnother();
      expect(compared()).toContain('temperature');
      expect(compared()).not.toContain('pressure');
      expect(curves()).not.toContain(PRESSURE);
    });
  });

  it('leaves the curves of a running brew as they were chosen when another device connects', async () => {
    const thermometer = new BleThermometer();
    thermometer.switchOff();
    await openWith({ scale: new BleScale(), thermometer });
    await driver.press('start');
    await driver.closeLiveView();
    const [weight] = curveChips() as HTMLElement[];
    weight.click();
    await form.settle();
    const [, ...others] = KINDS[0].curves;
    expect(curves()).toEqual(others);
    expect(tileWidths()).toEqual(new Set(['6']));

    thermometer.switchOn();
    await driver.wait(1000);

    expect(curves()).toEqual([...others, 'BREW_TEMPERATURE_REALTIME']);
    expect(tileWidths())
      .withContext('there is room for its tile')
      .toEqual(new Set(['4']));
  });

  it('shows a curve that is switched on while the form still waits for its machine, before the graph is there', async () => {
    const machine = new SanremoStub();
    machine.answersAfter = 5000;
    await form.open({
      pressure: undefined,
      scale: new RecordedScale(),
      machine,
      unanswered: true,
    });
    expect(isDrawn()).toBeFalse();
    const [weight] = KINDS[0].curves;
    expect(curveNames()).toContain(weight);
    expect(curves()).not.toContain(weight);

    await tapChip(weight);
    await driver.wait(6000);
    expect(curves()).toContain(weight);
  });

  it('leaves the curves as they were chosen when a device connects before the brew, and when that is reset', async () => {
    const thermometer = new BleThermometer();
    thermometer.switchOff();
    await openWith({ scale: new BleScale(), thermometer });
    const [weight, ...others] = KINDS[0].curves;
    await tapChip(weight);
    expect(curves()).toEqual(others);

    thermometer.switchOn();
    await driver.wait(1000);
    const chosen = [...others, 'BREW_TEMPERATURE_REALTIME'];
    expect(curves()).withContext('with another device').toEqual(chosen);

    await driver.press('start');
    await driver.closeLiveView();
    await driver.press('finish');
    await driver.press('reset');
    expect(curves()).withContext('after the reset').toEqual(chosen);
  });

  it('leaves a curve switched off for a method of another style, beside what its settings hide', async () => {
    await form.open({
      pressure: undefined,
      scale: new RecordedScale(),
      otherMethod: { style: PREPARATION_STYLE_TYPE.POUR_OVER },
    });
    await tapChip('BREW_FLOW_WEIGHT');
    await driver.changeMethod();
    expect(curves()).toEqual(['BREW_FLOW_WEIGHT_PER_SECOND']);
  });
});
