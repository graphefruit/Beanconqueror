import { ChangeDetectorRef, computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import { PreparationDeviceType } from '../../../../classes/preparationDevice';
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
  FakeScale,
  FakeThermometer,
} from '../../../../stores/devices/__tests__/fake-devices';
import { DeviceState } from '../../../../stores/devices/device-state';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { NO_SUPPLIERS } from '../../../../test-utils/no-suppliers';
import { BrewBrewingPreparationDeviceComponent } from '../../brew-brewing-preparation-device/brew-brewing-preparation-device.component';
import { BrewBrewingComponent } from '../../brew-brewing/brew-brewing.component';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';

/**
 * The header of the brew form shows "Maximize controls" while the graph is
 * hidden and the graph buttons once it shows. A connected device must show the
 * graph from the first render: a button swapped later takes the focus of a
 * keyboard or screen reader user with it.
 */
describe('BrewBrewingGraphComponent devices on the first render', () => {
  const NOTHING_STARTS = {
    machine: false,
    scaleWeight: false,
    pressure: false,
    temperature: false,
  };
  let state: DeviceState;
  let capacitor: boolean;

  function create(): BrewBrewingGraphComponent {
    return TestBed.runInInjectionContext(() => new BrewBrewingGraphComponent());
  }

  beforeEach(() => {
    capacitor = true;
    const stubs = [
      Announcer,
      ChangeDetectorRef,
      ModalController,
      TranslateService,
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
      UISettingsStorage,
      UIToast,
    ].map((provide) => ({ provide, useValue: {} }));
    TestBed.configureTestingModule({
      providers: [
        ...stubs,
        { provide: Platform, useValue: { is: () => capacitor } },
        { provide: ThemeService, useValue: { dark: signal(false) } },
        { provide: BrewUsageStore, useValue: { storedBrewsOf: () => [] } },
        {
          provide: SettingsStore,
          useValue: {
            settings: signal({
              bluetooth_scale_listening_threshold_active: true,
              pressure_threshold_active: true,
              temperature_threshold_active: true,
            }),
          },
        },
        {
          provide: CoffeeBluetoothDevicesService,
          useValue: {
            getScale: () => state.scale(),
          },
        },
      ],
    });
    state = TestBed.inject(DeviceState);
  });

  it('shows the graph from the start when a scale is connected', () => {
    state.setScale(new FakeScale());

    const component = create();

    expect(component.uiSmartScaleConnected).toBeTrue();
    expect(component.shallFlowProfileBeHidden()).toBeFalse();
  });

  it('keeps the graph hidden when nothing is connected', () => {
    const component = create();

    expect(component.uiSmartScaleConnected).toBeFalse();
    expect(component.shallFlowProfileBeHidden()).toBeTrue();
    expect(component.startTriggers()).toEqual(NOTHING_STARTS);
  });

  it('lets the form follow devices that connect and go later without a zone check', () => {
    const component = create();
    // A template reads the flags the same way: through the signals behind them.
    const shown = computed(() => [
      component.uiSmartScaleConnected,
      component.uiSmartScaleSupportsTaring,
      component.startTriggers().temperature,
    ]);
    expect(shown()).toEqual([false, false, false]);

    state.setScale(new FakeScale());
    state.setTemperatureDevice(new FakeThermometer());

    expect(shown()).toEqual([true, true, true]);

    state.setScale(null);

    expect(shown()).toEqual([false, false, true]);
  });

  it('shows every device in the web build, which has no Bluetooth', () => {
    capacitor = false;

    const component = create();

    expect(component.uiSmartScaleConnected).toBeTrue();
    expect(component.startTriggers()).toEqual({
      ...NOTHING_STARTS,
      scaleWeight: true,
      temperature: true,
    });
    // Its pressure sensor, too, though there is no espresso yet.
    expect(component.sources().unused).toEqual([
      { device: 'pressureSensor', why: 'espressoOnly' },
    ]);
    expect(component.shownSources()).toEqual({
      ...NO_SUPPLIERS,
      weight: 'scale',
      temperature: 'thermometer',
    });
  });

  it('records a pressure reading of a timer started before the graph is mounted', () => {
    state.setScale(new FakeScale());
    const component = create();
    Object.assign(component, {
      brewComponent: { getTime: () => 0 },
      data: {
        getPreparation: () => ({ style_type: PREPARATION_STYLE_TYPE.ESPRESSO }),
      },
    });
    const graph = component as unknown as {
      __setPressureFlow(pressure: { actual: number; old: number }): void;
    };

    expect(() => graph.__setPressureFlow({ actual: 2, old: 2 })).not.toThrow();
    expect(component.flow_profile_raw.pressureFlow.length).toBe(1);
  });

  it('hands the series of the connected scale to the graph before the start', async () => {
    state.setScale(new FakeScale());
    const component = create();
    const renderer = jasmine.createSpyObj('UplotRenderer', ['setAwaited']);
    Object.assign(component, {
      renderer,
      data: {
        getPreparation: () => ({ style_type: PREPARATION_STYLE_TYPE.ESPRESSO }),
      },
    });

    (component as unknown as { setUIParams(): void }).setUIParams();

    expect(renderer.setAwaited).toHaveBeenCalledOnceWith(
      new Set(['weight', 'flowPerSecond', 'realtimeFlow']),
    );
  });
  describe('a machine that connects after the graph was drawn', () => {
    const shownMachine = signal<
      ReturnType<BrewBrewingPreparationDeviceComponent['machine']>
    >({ connected: undefined, type: undefined, deviceSet: undefined });
    let running: boolean;
    let component: BrewBrewingGraphComponent;
    let redraw: jasmine.Spy;

    beforeEach(() => {
      running = false;
      shownMachine.set({
        connected: undefined,
        type: undefined,
        deviceSet: undefined,
      });
      component = create();
      component.brewComponent = {
        timer: { isTimerRunning: () => running },
        preparationDeviceSection: signal({
          machine: shownMachine,
          brewMachine: () => {
            const { connected, type } = shownMachine();
            return connected ? { type, choice: {} } : undefined;
          },
        }),
      } as unknown as BrewBrewingComponent;
      redraw = spyOn(component, 'redrawGraph');
      TestBed.tick();
    });

    async function connectSanremo(): Promise<void> {
      // The Sanremo YOU answers its connection check after the graph is drawn.
      await Promise.resolve(true);
      shownMachine.set({
        connected: true,
        type: PreparationDeviceType.SANREMO_YOU,
        deviceSet: true,
      });
      TestBed.tick();
    }

    it('shows its tiles and chips and draws its series', async () => {
      const shown = computed(() => component.shownSources());
      expect(shown()).toEqual(NO_SUPPLIERS);
      expect(redraw).not.toHaveBeenCalled();

      await connectSanremo();

      expect(shown()).toEqual({
        ...NO_SUPPLIERS,
        pressure: 'machine',
        temperature: 'machine',
        water: 'machine',
      });
      expect(redraw).toHaveBeenCalledTimes(1);
    });

    it('draws anew when the machine goes, but not for the same machine again', async () => {
      await connectSanremo();
      await connectSanremo();
      expect(redraw).toHaveBeenCalledTimes(1);

      shownMachine.set({
        connected: false,
        type: PreparationDeviceType.SANREMO_YOU,
        deviceSet: true,
      });
      TestBed.tick();

      expect(component.shownSources()).toEqual(NO_SUPPLIERS);
      expect(redraw).toHaveBeenCalledTimes(2);
    });

    it('keeps the graph of a running brew', async () => {
      running = true;

      await connectSanremo();

      expect(component.shownSources().pressure).toBe('machine');
      expect(redraw).not.toHaveBeenCalled();
    });

    it('hands the machine series to the graph before the start', async () => {
      await connectSanremo();
      const renderer = jasmine.createSpyObj('UplotRenderer', ['setAwaited']);
      Object.assign(component, {
        renderer,
        data: {
          getPreparation: () => ({
            style_type: PREPARATION_STYLE_TYPE.ESPRESSO,
          }),
        },
      });

      (component as unknown as { setUIParams(): void }).setUIParams();

      expect(renderer.setAwaited).toHaveBeenCalledOnceWith(
        new Set([
          'pressure',
          'temperature',
          'waterDispensed',
          'waterDispensedFlowSecond',
        ]),
      );
    });
  });
});
