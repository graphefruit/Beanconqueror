import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import { Brew } from '../../../../classes/brew/brew';
import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { PreparationDevice } from '../../../../classes/preparationDevice/preparationDevice';
import { SanremoYOUParams } from '../../../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { StorageClass } from '../../../../classes/storageClass';
import { SanremoYOUMode } from '../../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { EventQueueService } from '../../../../services/queueService/queue-service.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIBeanStorage } from '../../../../services/uiBeanStorage';
import { UIBrewHelper } from '../../../../services/uiBrewHelper';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { UIHelper } from '../../../../services/uiHelper';
import { UIPreparationHelper } from '../../../../services/uiPreparationHelper';
import { UIPreparationStorage } from '../../../../services/uiPreparationStorage';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { UIToast } from '../../../../services/uiToast';
import { prefillIndex } from '../../../../stores/brews/brew-prefill-index';
import { BrewPrefillStore } from '../../../../stores/brews/brew-prefill.store';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { SanremoMachines } from '../../../../stores/sanremo/sanremo-machines.service';
import { BrewBrewingComponent } from '../../brew-brewing/brew-brewing.component';
import { BrewBrewingPreparationDeviceComponent } from '../brew-brewing-preparation-device.component';

/** A brew of method `m1` as the storage holds it. */
function storedBrew(
  uuid: string,
  at: number,
  bean: string,
  type: PreparationDeviceType,
  params: Record<string, unknown>,
): Record<string, unknown> {
  return {
    config: { uuid, unix_timestamp: at },
    method_of_preparation: 'm1',
    bean,
    preparationDeviceBrew: { type, params },
  };
}

/** The private parts that start a new brew. */
interface Starting {
  startsStop: boolean;
  instanceSanremoYOUPreparationDevice(device: unknown): Promise<void>;
  instanceMove2PreparationDevice(device: unknown): Promise<void>;
  instanceXeniaPreparationDevice(device: unknown): Promise<void>;
  chooseSanremoProgram(): Promise<void>;
  openSheet: () => Promise<unknown>;
  device: { set(device: unknown): void };
}

describe('BrewBrewingPreparationDeviceComponent - stop of a new brew', () => {
  let component: BrewBrewingPreparationDeviceComponent;
  let starting: Starting;
  let preparation: Preparation;
  let lastBrews: Brew[];
  let stored: Record<string, unknown>[];

  const sanremo = {
    deviceConnected: () => Promise.reject(new Error('not reachable')),
    usePreparation: () => undefined,
  };
  const move2 = {
    connect: (_connected: () => void, failed: () => void) => failed(),
    destroy: () => undefined,
  };
  const xenia = {
    deviceConnected: () => Promise.resolve(),
    getScripts: () => Promise.resolve([]),
    mapScriptsAndSaveTemp: () => undefined,
    scriptList: [],
  };

  /** The newest brew with the machine, which the form copies as before. */
  function lastBrew(type: PreparationDeviceType, params: object): Brew {
    const brew = new Brew();
    brew.config.unix_timestamp = 900;
    brew.preparationDeviceBrew.type = type;
    brew.preparationDeviceBrew.params = { ...params };
    return brew;
  }

  beforeEach(() => {
    preparation = new Preparation();
    preparation.config.uuid = 'm1';
    stored = [
      storedBrew('b1', 100, 'daterra', PreparationDeviceType.SANREMO_YOU, {
        selectedMode: SanremoYOUMode.PROFILE_P1_CONTROLLING,
        stopAtWeight: 38,
      }),
      storedBrew('b2', 200, 'kenia', PreparationDeviceType.SANREMO_YOU, {
        selectedMode: SanremoYOUMode.PROFILE_P1_CONTROLLING,
        stopAtWeight: 42,
      }),
      storedBrew('b3', 300, 'daterra', PreparationDeviceType.SANREMO_YOU, {
        selectedMode: SanremoYOUMode.PROFILE_P2_CONTROLLING,
        stopAtWeight: 45,
      }),
    ];
    lastBrews = [
      lastBrew(PreparationDeviceType.SANREMO_YOU, {
        selectedMode: SanremoYOUMode.PROFILE_P1_CONTROLLING,
        stopAtWeight: 40,
      }),
    ];

    TestBed.configureTestingModule({
      providers: [
        {
          provide: UIBrewStorage,
          useValue: { getAllEntries: () => lastBrews },
        },
        {
          provide: BrewPrefillStore,
          useValue: { index: () => prefillIndex(lastBrews) },
        },
        {
          provide: BrewUsageStore,
          useValue: {
            storedBrewsOf: (key: string, uuid: string) =>
              key === 'method_of_preparation' && uuid === 'm1' ? stored : [],
          },
        },
        {
          provide: UIHelper,
          useValue: {
            cloneData: (value: unknown) => StorageClass.cloneData(value),
          },
        },
        {
          provide: UIAlert,
          useValue: {
            showLoadingSpinner: () => Promise.resolve(),
            setLoadingSpinnerMessage: () => Promise.resolve(),
            hideLoadingSpinner: () => Promise.resolve(),
            showMessage: () => Promise.resolve(),
          },
        },
        { provide: UIPreparationHelper, useValue: {} },
        {
          provide: SanremoMachines,
          useValue: {
            hold: (device: unknown) => ({ device, release: () => undefined }),
          },
        },
        { provide: UIBeanStorage, useValue: {} },
        { provide: UIToast, useValue: {} },
        { provide: UISettingsStorage, useValue: {} },
        { provide: UIPreparationStorage, useValue: {} },
        { provide: ChangeDetectorRef, useValue: {} },
        { provide: ModalController, useValue: {} },
        { provide: UIBrewHelper, useValue: {} },
        { provide: EventQueueService, useValue: {} },
        {
          provide: TranslateService,
          useValue: { instant: (key: string) => key },
        },
      ],
    });
    component = TestBed.runInInjectionContext(
      () => new BrewBrewingPreparationDeviceComponent(),
    );
    component.data = new Brew();
    component.data.bean = 'daterra';
    spyOn(component.data, 'getPreparation').and.returnValue(preparation);
    component.brewComponent = {
      timer: { isTimerRunning: () => false },
      brewBrewingGraphEl: { sanremoYOUModeSelected: () => undefined },
    } as unknown as BrewBrewingComponent;
    starting = component as unknown as Starting;
    starting.startsStop = true;
  });

  function machine(params: Record<string, unknown>): void {
    preparation.connectedPreparationDevice.customParams = params;
  }

  const weight = () =>
    component.data.preparationDeviceBrew.params.stopAtWeight as number;

  it('starts per bean from the last brew with the bean on the program', async () => {
    machine({ stopWeightStart: 'bean', brewStopAtWeightP1: 36 });

    await starting.instanceSanremoYOUPreparationDevice(sanremo);

    expect(weight()).toBe(38);
    // The rest of the settings still come from the last brew with the machine.
    expect(component.data.preparationDeviceBrew.params.selectedMode).toBe(
      SanremoYOUMode.PROFILE_P1_CONTROLLING,
    );
  });

  it('starts with the fixed value of the program when chosen', async () => {
    machine({ stopWeightStart: 'fixed', brewStopAtWeightP1: 36 });

    await starting.instanceSanremoYOUPreparationDevice(sanremo);

    expect(weight()).toBe(36);
  });

  it('starts like last time on the program when nothing was chosen', async () => {
    // A machine connected before keeps what the app did before.
    machine({});

    await starting.instanceSanremoYOUPreparationDevice(sanremo);

    expect(weight()).toBe(42);
  });

  it('starts with the fixed value for a bean without a brew', async () => {
    machine({ stopWeightStart: 'bean', brewStopAtWeightP1: 36 });
    component.data.bean = 'brazil';

    await starting.instanceSanremoYOUPreparationDevice(sanremo);

    expect(weight()).toBe(36);
  });

  it('keeps the stop of a repeated or edited brew', async () => {
    machine({ stopWeightStart: 'fixed', brewStopAtWeightP1: 36 });
    starting.startsStop = false;

    await starting.instanceSanremoYOUPreparationDevice(sanremo);

    expect(weight()).toBe(40);
  });

  it('starts another program with its own stop unless the weight was changed', async () => {
    machine({
      stopWeightStart: 'fixed',
      brewStopAtWeightP1: 36,
      brewStopAtWeightP2: 44,
    });
    await starting.instanceSanremoYOUPreparationDevice(sanremo);
    starting.openSheet = () =>
      Promise.resolve(SanremoYOUMode.PROFILE_P2_CONTROLLING);

    await starting.chooseSanremoProgram();
    expect(weight()).toBe(44);

    component.data.preparationDeviceBrew.params.stopAtWeight = 50;
    starting.openSheet = () =>
      Promise.resolve(SanremoYOUMode.PROFILE_P1_CONTROLLING);
    await starting.chooseSanremoProgram();
    expect(weight()).toBe(50);
  });

  it('starts like last time with the weight of the last brew with the machine when the program has none', async () => {
    // A machine connected before keeps what the app did before: no 0 = off.
    machine({});
    stored = [];

    await starting.instanceSanremoYOUPreparationDevice(sanremo);
    expect(weight()).toBe(40);

    starting.openSheet = () =>
      Promise.resolve(SanremoYOUMode.PROFILE_P3_CONTROLLING);
    await starting.chooseSanremoProgram();
    expect(weight()).toBe(40);
  });

  it('starts like last time with the fixed value once it was set', async () => {
    machine({ brewStopAtWeightP1: 0 });
    stored = [];

    await starting.instanceSanremoYOUPreparationDevice(sanremo);

    expect(weight()).toBe(0);
  });

  it('takes the stop of the bean chosen after the machine connected', async () => {
    machine({ stopWeightStart: 'bean', brewStopAtWeightP1: 36 });
    component.data.bean = '';
    await starting.instanceSanremoYOUPreparationDevice(sanremo);
    expect(weight()).toBe(36);

    component.data.bean = 'kenia';
    component.beanChanged();
    expect(weight()).toBe(42);

    component.data.bean = 'daterra';
    component.beanChanged();
    expect(weight()).toBe(38);
  });

  it('keeps a weight the user changed when the bean changes', async () => {
    machine({ stopWeightStart: 'bean', brewStopAtWeightP1: 36 });
    await starting.instanceSanremoYOUPreparationDevice(sanremo);
    component.data.preparationDeviceBrew.params.stopAtWeight = 50;

    component.data.bean = 'kenia';
    component.beanChanged();

    expect(weight()).toBe(50);
  });

  it('changes no stop of a repeated brew when the bean changes', async () => {
    machine({ stopWeightStart: 'bean', brewStopAtWeightP1: 36 });
    starting.startsStop = false;
    await starting.instanceSanremoYOUPreparationDevice(sanremo);

    component.data.bean = 'kenia';
    component.beanChanged();

    expect(weight()).toBe(40);
  });

  it('starts a Move 2 with its fixed value', async () => {
    machine({ stopWeightStart: 'fixed', brewStopAtWeight: 33 });
    lastBrews = [lastBrew(PreparationDeviceType.MOVE2, { stopAtWeight: 40 })];

    await starting.instanceMove2PreparationDevice(move2);

    expect(weight()).toBe(33);
  });

  it('starts a Xenia with the weight of its script and "Brew by weight"', async () => {
    machine({
      stopWeightStart: 'fixed',
      brewStopAtWeight: 34,
      brewByWeightActive: true,
    });
    lastBrews = [
      lastBrew(PreparationDeviceType.XENIA, {
        scriptAtWeightReachedNumber: 40,
        brew_by_weight_active: false,
      }),
    ];

    // Who chose the method notes which machine it asks.
    Object.assign(component, { activeConnectingDevice: xenia });
    await starting.instanceXeniaPreparationDevice(xenia);

    expect(component.data.preparationDeviceBrew.params).toEqual(
      jasmine.objectContaining({
        scriptAtWeightReachedNumber: 34,
        brew_by_weight_active: true,
      }),
    );
  });

  describe('in the barista mode', () => {
    let params: SanremoYOUParams;
    let device: PreparationDevice;
    let fresh: Preparation;

    beforeEach(() => {
      component.baristamode = true;
      params = new SanremoYOUParams();
      params.stopAtWeightP1 = 30;
      params.stopAtWeightP2 = 40;
      component.data.preparationDeviceBrew.type =
        PreparationDeviceType.SANREMO_YOU;
      component.data.preparationDeviceBrew.params = params;
      device = new PreparationDevice(undefined as never, preparation);
      starting.device.set(device);
      // The machine page stored a new preparation meanwhile.
      fresh = new Preparation();
      fresh.config.uuid = 'm1';
      fresh.connectedPreparationDevice.customParams = {
        stopAtWeightP1: 36,
        residualLagTimeP1: 0.9,
      };
      (component.data.getPreparation as jasmine.Spy).and.returnValue(fresh);
    });

    it('takes the weights of the machine page, a program without one stops at none', () => {
      component.baristaWeightsFromMachine();

      expect(params.stopAtWeightP1).toBe(36);
      expect(params.stopAtWeightP2).toBe(0);
      expect(params.stopAtWeightP3).toBe(0);
      expect(params.stopAtWeightM).toBe(0);
    });

    it('lets the machine read the lags the page stored, e.g. after Reset', () => {
      component.baristaWeightsFromMachine();

      expect(device.getPreparation()).toBe(fresh);
    });

    it('changes nothing outside the barista mode', () => {
      component.baristamode = false;

      component.baristaWeightsFromMachine();

      expect(params.stopAtWeightP1).toBe(30);
      expect(device.getPreparation()).toBe(preparation);
    });
  });
});
