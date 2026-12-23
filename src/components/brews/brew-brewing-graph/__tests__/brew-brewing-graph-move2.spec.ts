import { ChangeDetectorRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import { Brew } from '../../../../classes/brew/brew';
import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { Settings } from '../../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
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
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { UIToast } from '../../../../services/uiToast';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import {
  advance,
  installFakeClock,
  uninstallFakeClock,
} from '../../../../test-utils/fake-clock';
import type { BrewBrewingPreparationDeviceComponent } from '../../brew-brewing-preparation-device/brew-brewing-preparation-device.component';
import type { BrewBrewingComponent } from '../../brew-brewing/brew-brewing.component';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';

/**
 * A brew with a Move 2 that is switched off or carried away before or during
 * it. The machine section holds the machine all the time and tells whether it
 * is in reach; the driver keeps the last values after a loss.
 */
describe('BrewBrewingGraphComponent with a Move 2', () => {
  const machine = signal<
    ReturnType<BrewBrewingPreparationDeviceComponent['machine']>
  >({ connected: undefined, type: undefined, deviceSet: undefined });
  let graph: BrewBrewingGraphComponent;
  let startShot: jasmine.Spy;
  let showInfoToast: jasmine.Spy;
  /** What the driver knows. */
  let driver: { pressure: number; temperature: number | undefined };

  function switchMachine(on: boolean): void {
    machine.set({
      connected: on,
      type: PreparationDeviceType.MOVE2,
      deviceSet: true,
    });
  }

  const pressures = () =>
    graph.flow_profile_raw.pressureFlow.map((value) => value.actual_pressure);
  const temperatures = () =>
    graph.flow_profile_raw.temperatureFlow.map(
      (value) => value.actual_temperature,
    );

  beforeEach(() => {
    switchMachine(true);
    driver = { pressure: 8.7, temperature: 93 };
    showInfoToast = jasmine.createSpy('showInfoToast');
    startShot = jasmine
      .createSpy('startShot')
      .and.callFake(() =>
        machine().connected
          ? Promise.resolve()
          : Promise.reject(new Error('no answer')),
      );
    const stub = (token: unknown, value: unknown = {}) => ({
      provide: token,
      useValue: value,
    });
    TestBed.configureTestingModule({
      providers: [
        stub(Platform, { is: () => true }),
        stub(ThemeService, { dark: signal(false) }),
        stub(TranslateService, { instant: (key: string) => key }),
        stub(UILog, jasmine.createSpyObj('UILog', ['log', 'error'])),
        stub(UIToast, { showInfoToast }),
        stub(UIHelper, {
          toFixedIfNecessary: (value: number) => value,
          getActualTimeWithMilliseconds: () => '08:00:00.000',
        }),
        stub(CoffeeBluetoothDevicesService, {
          getScale: () => null,
          scaleTarget: () => '',
          getPressureDevice: () => null,
          getTemperatureDevice: () => null,
        }),
        ...[
          BrewUsageStore,
          ChangeDetectorRef,
          ModalController,
          TextToSpeechService,
          UIAlert,
          UIBrewHelper,
          UIBrewStorage,
          UIFileHelper,
          UIGraphStorage,
          UIPreparationHelper,
          UISettingsStorage,
        ].map((token) => stub(token)),
      ],
    });
    graph = TestBed.runInInjectionContext(
      () => new BrewBrewingGraphComponent(),
    );
    graph.settings = new Settings();
    graph.data = new Brew();
    spyOn(graph.data, 'getPreparation').and.returnValue(
      Object.assign(new Preparation(), {
        style_type: PREPARATION_STYLE_TYPE.ESPRESSO,
      }),
    );
    const section = {
      machine,
      preparationDevice: {
        startShot,
        getPressure: () => driver.pressure,
        getTemperature: () => driver.temperature,
        destroy: () => undefined,
      },
      preparationDeviceConnected: () => true,
      getPreparationDeviceType: () => PreparationDeviceType.MOVE2,
      brewMachine: () => ({ type: PreparationDeviceType.MOVE2, choice: {} }),
      machineEndsShot: () => true,
    };
    graph.brewComponent = {
      timer: { isTimerRunning: () => false },
      getTime: () => 0,
      maximizeFlowGraph: () => Promise.resolve(),
      brewBrewingPreparationDeviceEl: section,
      preparationDeviceSection: () => section,
    } as unknown as BrewBrewingComponent;
    // The machine that connects draws the graph anew, which needs a chart.
    spyOn(graph, 'redrawGraph');
    installFakeClock();
  });

  afterEach(() => {
    graph.ngOnDestroy();
    // Fails when anything goes on without the form.
    uninstallFakeClock();
  });

  it('starts the machine and records its values', async () => {
    await graph.timerStarted(undefined);
    await advance(300);

    expect(startShot).toHaveBeenCalledTimes(1);
    expect(pressures()).toEqual([8.7, 8.7, 8.7]);
    expect(temperatures()).toEqual([93, 93, 93]);
    expect(showInfoToast).not.toHaveBeenCalled();
  });

  it('records nothing of a machine out of reach, and says that it did not start', async () => {
    switchMachine(false);

    await graph.timerStarted(undefined);
    await advance(300);

    expect(pressures()).toEqual([]);
    expect(temperatures()).toEqual([]);
    expect(showInfoToast).toHaveBeenCalledOnceWith(
      'PREPARATION_DEVICE.SHOT_START_FAILED',
    );
  });

  it('records a machine that comes into reach during the brew', async () => {
    switchMachine(false);
    await graph.timerStarted(undefined);
    await advance(300);

    driver = { pressure: 2.1, temperature: 91 };
    switchMachine(true);
    await advance(200);

    expect(pressures()).toEqual([2.1, 2.1]);
    expect(temperatures()).toEqual([91, 91]);
  });

  it('leaves out the time in which the machine is out of reach', async () => {
    await graph.timerStarted(undefined);
    await advance(200);

    switchMachine(false);
    await advance(1000);
    expect(pressures()).toEqual([8.7, 8.7]);

    driver = { pressure: 6, temperature: 80 };
    switchMachine(true);
    await advance(100);

    expect(pressures()).toEqual([8.7, 8.7, 6]);
    // The water of the shot cools the boiler, so the first temperature counts.
    expect(temperatures()).toEqual([93, 93, 93]);
  });

  it('keeps the tiles of the machine in place while it is out of reach in the running brew', () => {
    const running = signal(false);
    Object.assign(graph, { brewRunning: running });
    const shown = () => [
      graph.uiPreparationDeviceConnected,
      graph.uiPreparationDeviceType,
    ];
    expect(shown()).toEqual([true, PreparationDeviceType.MOVE2]);

    running.set(true);
    switchMachine(false);
    expect(shown()).toEqual([true, PreparationDeviceType.MOVE2]);

    running.set(false);
    expect(shown()).toEqual([false, undefined]);
  });
});
