import { ChangeDetectorRef, signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';
import { NEVER } from 'rxjs';

import { RecordedScale } from '../../../../brew-session/__tests__/recorded-devices';
import { twoScales } from '../../../../brew-session/__tests__/two-scales';
import type { Brew } from '../../../../classes/brew/brew';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import type { Settings } from '../../../../classes/settings/settings';
import { DEFAULT_GRAPH_COLORS } from '../../../../data/defaultGraphColors';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { CoffeeBluetoothDevicesService } from '../../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { TextToSpeechService } from '../../../../services/textToSpeech/text-to-speech.service';
import { ThemeService } from '../../../../services/theme/theme.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIBrewHelper } from '../../../../services/uiBrewHelper';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { UIGraphStorage } from '../../../../services/uiGraphStorage.service';
import { UIHelper } from '../../../../services/uiHelper';
import { UILog } from '../../../../services/uiLog';
import { UIPreparationHelper } from '../../../../services/uiPreparationHelper';
import { UIPreparationStorage } from '../../../../services/uiPreparationStorage';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { UIToast } from '../../../../services/uiToast';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import {
  FakePressure,
  FakeScale,
  FakeThermometer,
} from '../../../../stores/devices/__tests__/fake-devices';
import { DeviceState } from '../../../../stores/devices/device-state';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { BrewBrewingComponent } from '../../brew-brewing/brew-brewing.component';
import {
  customSeriesDef,
  FIXED_SERIES_IDS,
  fixedSeriesDef,
  type SeriesDef,
} from '../../graph/series-def';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import type { LiveCurve } from '../live-series-state';
import { machineOfForm, type FormMachine } from './machine-of-form';

/**
 * The chips above the graph of the brew form, per connected device, as the
 * template listed them by hand before.
 */
describe('BrewBrewingGraphComponent chips', () => {
  let state: DeviceState;
  let component: BrewBrewingGraphComponent;
  let styleType: PREPARATION_STYLE_TYPE | undefined;
  let machine: WritableSignal<FormMachine | undefined>;

  const translate = (key: string): string => `t(${key})`;
  /** TranslateService keeps its language in a signal, which instant reads. */
  let language: WritableSignal<string>;

  /** Every fixed series and the custom metrics, as the graph sets them up. */
  function setUpSeries(...customKeys: string[]): void {
    const defs: SeriesDef[] = [
      ...FIXED_SERIES_IDS.map((id) =>
        fixedSeriesDef(id, 'live', DEFAULT_GRAPH_COLORS, translate),
      ),
      ...customKeys.map((key) =>
        customSeriesDef(
          {
            key,
            name: key,
            unit: 'u',
            colorLight: '#010101',
            colorDark: '#fefefe',
            hiddenDefault: false,
          },
          'live',
          DEFAULT_GRAPH_COLORS,
          translate,
        ),
      ),
    ];
    (
      component as unknown as { seriesDefs: WritableSignal<SeriesDef[]> }
    ).seriesDefs.set(defs);
  }

  const chips = (): readonly LiveCurve[] => component.liveChips();

  const keys = () => chips().map((chip) => chip.key);

  /** The form publishes the style of the brew's preparation through setUIParams. */
  function chooseStyle(style: PREPARATION_STYLE_TYPE | undefined): void {
    styleType = style;
    (component as unknown as { setUIParams(): void }).setUIParams();
  }

  function connectMachine(type: PreparationDeviceType): void {
    machine.set({ type, connected: true, driver: {} });
  }

  beforeEach(() => {
    const stubs = [
      Announcer,
      ChangeDetectorRef,
      ModalController,
      TextToSpeechService,
      UIAlert,
      UIBrewHelper,
      UIBrewStorage,
      UIFileHelper,
      UIGraphStorage,
      UIHelper,
      UILog,
      UIPreparationHelper,
      UIPreparationStorage,
      UIToast,
    ].map((provide) => ({ provide, useValue: {} }));
    language = signal('t');
    TestBed.configureTestingModule({
      providers: [
        ...stubs,
        {
          provide: TranslateService,
          useValue: {
            instant: (key: string) => `${language()}(${key})`,
          },
        },
        { provide: UISettingsStorage, useValue: { getSettings: () => ({}) } },
        { provide: SettingsStore, useValue: { settings: signal({}) } },
        { provide: Platform, useValue: { is: () => true } },
        { provide: ThemeService, useValue: { dark: signal(false) } },
        { provide: BrewUsageStore, useValue: { storedBrewsOf: () => [] } },
        {
          provide: CoffeeBluetoothDevicesService,
          useValue: {
            getScale: () => state.scale(),
            attachOnEvent: () => NEVER,
          },
        },
      ],
    });
    state = TestBed.inject(DeviceState);
    machine = signal(undefined);
    createComponent();
    chooseStyle(PREPARATION_STYLE_TYPE.ESPRESSO);
    setUpSeries();
  });

  function createComponent(): void {
    component = TestBed.runInInjectionContext(
      () => new BrewBrewingGraphComponent(),
    );
    component.brewComponent = {
      timer: { isTimerRunning: () => true },
      // Differs from the stored style on purpose: the chips follow the brew.
      style: signal(PREPARATION_STYLE_TYPE.ESPRESSO),
    } as unknown as BrewBrewingComponent;
    Object.assign(component, machineOfForm(machine));
    component.data = {
      getPreparation: () => ({
        style_type: styleType,
        connectedPreparationDevice: { type: undefined },
      }),
    } as unknown as Brew;
  }

  it('shows none without a device', () => {
    expect(keys()).toEqual([]);
  });

  it('shows weight and flows of a scale', () => {
    state.setScale(new FakeScale());

    expect(keys()).toEqual(['weight', 'calc_flow', 'realtime_flow']);
  });

  describe('of a scale that weighs twice', () => {
    beforeEach(() => {
      const scale = new FakeScale();
      scale.supportsTwoWeights = true;
      state.setScale(scale);
    });

    it('add the second weight and its flow for a filter method', () => {
      chooseStyle(PREPARATION_STYLE_TYPE.POUR_OVER);

      expect(keys()).toEqual([
        'weight',
        'calc_flow',
        'realtime_flow',
        'weightSecond',
        'realtimeFlowSecond',
      ]);
    });

    it('leave them out for an espresso, which has no water on it', () => {
      expect(keys()).toEqual(['weight', 'calc_flow', 'realtime_flow']);
    });
  });

  it('shows the pressure of a pressure sensor for espresso only', () => {
    state.setPressureDevice(new FakePressure());

    expect(keys()).toEqual(['pressure']);

    chooseStyle(PREPARATION_STYLE_TYPE.POUR_OVER);

    expect(keys()).toEqual([]);
  });

  it('reads the stored style of the preparation, as the axes and tiles do', () => {
    state.setPressureDevice(new FakePressure());
    chooseStyle(undefined);

    expect(keys()).toEqual([]);
  });

  it('shows the temperature of a thermometer', () => {
    state.setTemperatureDevice(new FakeThermometer());

    expect(keys()).toEqual(['temperature']);
  });

  it('shows weight, flows and pressure of a Meticulous', () => {
    connectMachine(PreparationDeviceType.METICULOUS);

    expect(keys()).toEqual([
      'weight',
      'calc_flow',
      'realtime_flow',
      'pressure',
    ]);
  });

  it('shows pressure, temperature, water and its flow of a Sanremo YOU', () => {
    connectMachine(PreparationDeviceType.SANREMO_YOU);

    expect(keys()).toEqual([
      'pressure',
      'temperature',
      'waterDispensed',
      'waterDispensedFlowSecond',
    ]);
  });

  it('keeps those of a machine that goes out of reach while the brew runs, and its tiles', () => {
    const running = signal(false);
    Object.assign(component, { brewRunning: running });
    connectMachine(PreparationDeviceType.MOVE2);
    const shown = () => {
      const { pressure, temperature } = component.shownSources();
      return [pressure, temperature, ...keys()];
    };
    const both = ['machine', 'machine', 'pressure', 'temperature'];
    expect(shown()).toEqual(both);

    running.set(true);
    machine.update((now) => ({ ...now, connected: false }));
    expect(shown()).toEqual(both);

    running.set(false);
    expect(shown()).toEqual([null, null]);
  });

  it('shows none of a GaggiMate, whose shots are only imported', () => {
    connectMachine(PreparationDeviceType.GAGGIMATE);

    expect(keys()).toEqual([]);
  });

  it('tells the form whether a scale or machine delivers the weight', () => {
    expect(component.weightDelivered()).toBeFalse();

    state.setScale(new FakeScale());
    expect(component.weightDelivered()).toBeTrue();

    state.setScale(null);
    connectMachine(PreparationDeviceType.SANREMO_YOU);
    expect(component.weightDelivered()).toBeFalse();

    connectMachine(PreparationDeviceType.METICULOUS);
    expect(component.weightDelivered()).toBeTrue();
  });

  it('counts another scale than that of the recording as none that delivers it', () => {
    component.settings = {
      scale_id: 'scale',
      ...twoScales({ espresso: 'scale', filter: 'other' }),
    } as Settings;
    state.setScale(new RecordedScale('scale'));
    component.scaleLink.holdForRecording();
    state.setScale(new RecordedScale('other'));
    expect(component.weightDelivered()).toBeFalse();

    component.scaleLink.releaseRecording();
    expect(component.weightDelivered()).toBeTrue();
  });

  it('shows the recorded custom metrics after the fixed series', () => {
    state.setTemperatureDevice(new FakeThermometer());
    setUpSeries('boiler');

    expect(keys()).toEqual(['temperature', 'boiler']);
    expect(chips()[1].custom).toBeTrue();
  });

  it('names and colours each chip as the series and says whether it is shown', () => {
    state.setScale(new FakeScale());
    component.toggleChartLines('calc_flow');

    expect(chips()[0]).toEqual({
      key: 'weight',
      name: 't(BREW_FLOW_WEIGHT)',
      color: DEFAULT_GRAPH_COLORS.weight.active.light,
      visible: true,
      custom: false,
    });
    expect(chips()[1].visible).toBeFalse();
  });

  it('shows the chips of a device connected before the series are set up, without colour and not pressed', () => {
    (
      component as unknown as { seriesDefs: WritableSignal<SeriesDef[]> }
    ).seriesDefs.set([]);
    state.setScale(new FakeScale());

    expect(chips()).toEqual([
      {
        key: 'weight',
        name: 't(BREW_FLOW_WEIGHT)',
        color: undefined,
        visible: false,
        custom: false,
      },
      {
        key: 'calc_flow',
        name: 't(BREW_FLOW_WEIGHT_PER_SECOND)',
        color: undefined,
        visible: false,
        custom: false,
      },
      {
        key: 'realtime_flow',
        name: 't(BREW_FLOW_WEIGHT_REALTIME)',
        color: undefined,
        visible: false,
        custom: false,
      },
    ]);
  });

  it('names the chips in the language the app switches to', () => {
    state.setScale(new FakeScale());

    language.set('de');

    expect(chips()[0].name).toBe('de(BREW_FLOW_WEIGHT)');
  });

  it('shows the pressure chip of an espresso from the start, before the first drawing', () => {
    styleType = PREPARATION_STYLE_TYPE.ESPRESSO;
    createComponent();
    component['canvaContainer'] = {
      nativeElement: document.createElement('div'),
    };
    setUpSeries();
    state.setPressureDevice(new FakePressure());

    component.ngOnInit();

    expect(keys()).toEqual(['pressure']);
  });
});
