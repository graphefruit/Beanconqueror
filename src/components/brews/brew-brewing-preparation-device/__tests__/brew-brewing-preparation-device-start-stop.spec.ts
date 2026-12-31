import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import { Brew } from '../../../../classes/brew/brew';
import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { Move2Device } from '../../../../classes/preparationDevice/move2/move2Device';
import { PreparationDevice } from '../../../../classes/preparationDevice/preparationDevice';
import {
  SanremoYOUDevice,
  SanremoYOUParams,
} from '../../../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { XeniaDevice } from '../../../../classes/preparationDevice/xenia/xeniaDevice';
import { StorageClass } from '../../../../classes/storageClass';
import { SanremoYOUMode } from '../../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { EventQueueService } from '../../../../services/queueService/queue-service.service';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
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
import { driverDouble } from '../../../../test-utils/driver-double';
import { CHOSEN_ROLE } from '../../../ui/choice-sheet/choice-sheet.component';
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

/** What the group of a Sanremo YOU does when its row is tapped. */
interface SanremoGroup {
  chooseSanremoProgram(): Promise<void>;
}

const { SANREMO_YOU, MOVE2, XENIA } = PreparationDeviceType;

/** None of them is there, but the Xenia, whose settings only a machine that answers brings. */
const MACHINES = {
  [SANREMO_YOU]: () =>
    driverDouble(SanremoYOUDevice, {
      deviceConnected: () => Promise.reject(new Error('not reachable')),
      usePreparation: () => undefined,
    }),
  [MOVE2]: () =>
    driverDouble(Move2Device, {
      connect: (_connected: () => void, failed: () => void) => failed(),
      destroy: () => undefined,
    }),
  [XENIA]: () =>
    driverDouble(XeniaDevice, {
      deviceConnected: () => Promise.resolve(true),
      getScripts: () => Promise.resolve([]),
      mapScriptsAndSaveTemp: () => undefined,
      scriptList: [],
    }),
};

describe('BrewBrewingPreparationDeviceComponent - stop of a new brew', () => {
  let component: BrewBrewingPreparationDeviceComponent;
  let preparation: Preparation;
  let lastBrews: Brew[];
  let stored: Record<string, unknown>[];

  /** What the machine of the method is, and what is chosen in the sheet that opens. */
  let device: PreparationDevice;
  let chosen: SanremoYOUMode;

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
      storedBrew('b1', 100, 'daterra', SANREMO_YOU, {
        selectedMode: SanremoYOUMode.PROFILE_P1_CONTROLLING,
        stopAtWeight: 38,
      }),
      storedBrew('b2', 200, 'kenia', SANREMO_YOU, {
        selectedMode: SanremoYOUMode.PROFILE_P1_CONTROLLING,
        stopAtWeight: 42,
      }),
      storedBrew('b3', 300, 'daterra', SANREMO_YOU, {
        selectedMode: SanremoYOUMode.PROFILE_P2_CONTROLLING,
        stopAtWeight: 45,
      }),
    ];
    lastBrews = [
      lastBrew(SANREMO_YOU, {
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
        {
          provide: UIPreparationHelper,
          useValue: { getConnectedDevice: () => device },
        },
        { provide: TabletLayoutService, useValue: { tablet: () => false } },
        {
          provide: ModalController,
          useValue: {
            create: () =>
              Promise.resolve({
                present: () => Promise.resolve(),
                onWillDismiss: () =>
                  Promise.resolve({ data: chosen, role: CHOSEN_ROLE }),
              }),
          },
        },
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
  });

  function machine(params: Record<string, unknown>): void {
    preparation.connectedPreparationDevice.customParams = params;
  }

  /** Chooses the method of the machine for the brew, which is a new one unless it is `repeated`. */
  function choose(type: keyof typeof MACHINES, repeated = false) {
    preparation.connectedPreparationDevice.type = type;
    device = MACHINES[type]();
    return component.instancePreparationDevice(null, repeated);
  }

  function chooseProgram(program: SanremoYOUMode): Promise<void> {
    chosen = program;
    return (component as unknown as SanremoGroup).chooseSanremoProgram();
  }

  const weight = () =>
    component.data.preparationDeviceBrew.params.stopAtWeight as number;

  it('starts per bean from the last brew with the bean on the program', async () => {
    machine({ stopWeightStart: 'bean', brewStopAtWeightP1: 36 });

    await choose(SANREMO_YOU);

    expect(weight()).toBe(38);
    // The rest of the settings still come from the last brew with the machine.
    expect(component.data.preparationDeviceBrew.params.selectedMode).toBe(
      SanremoYOUMode.PROFILE_P1_CONTROLLING,
    );
  });

  it('starts with the fixed value of the program when chosen', async () => {
    machine({ stopWeightStart: 'fixed', brewStopAtWeightP1: 36 });

    await choose(SANREMO_YOU);

    expect(weight()).toBe(36);
  });

  it('starts like last time on the program when nothing was chosen', async () => {
    // A machine connected before keeps what the app did before.
    machine({});

    await choose(SANREMO_YOU);

    expect(weight()).toBe(42);
  });

  it('starts with the fixed value for a bean without a brew', async () => {
    machine({ stopWeightStart: 'bean', brewStopAtWeightP1: 36 });
    component.data.bean = 'brazil';

    await choose(SANREMO_YOU);

    expect(weight()).toBe(36);
  });

  it('keeps the stop of a repeated or edited brew', async () => {
    machine({ stopWeightStart: 'fixed', brewStopAtWeightP1: 36 });

    await choose(SANREMO_YOU, true);

    expect(weight()).toBe(40);
  });

  it('starts another program with its own stop unless the weight was changed', async () => {
    machine({
      stopWeightStart: 'fixed',
      brewStopAtWeightP1: 36,
      brewStopAtWeightP2: 44,
    });
    await choose(SANREMO_YOU);
    await chooseProgram(SanremoYOUMode.PROFILE_P2_CONTROLLING);
    expect(weight()).toBe(44);

    component.data.preparationDeviceBrew.params.stopAtWeight = 50;
    await chooseProgram(SanremoYOUMode.PROFILE_P1_CONTROLLING);
    expect(weight()).toBe(50);
  });

  it('starts like last time with the weight of the last brew with the machine when the program has none', async () => {
    // A machine connected before keeps what the app did before: no 0 = off.
    machine({});
    stored = [];

    await choose(SANREMO_YOU);
    expect(weight()).toBe(40);

    await chooseProgram(SanremoYOUMode.PROFILE_P3_CONTROLLING);
    expect(weight()).toBe(40);
  });

  it('starts like last time with the fixed value once it was set', async () => {
    machine({ brewStopAtWeightP1: 0 });
    stored = [];

    await choose(SANREMO_YOU);

    expect(weight()).toBe(0);
  });

  it('takes the stop of the bean chosen after the machine connected', async () => {
    machine({ stopWeightStart: 'bean', brewStopAtWeightP1: 36 });
    component.data.bean = '';
    await choose(SANREMO_YOU);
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
    await choose(SANREMO_YOU);
    component.data.preparationDeviceBrew.params.stopAtWeight = 50;

    component.data.bean = 'kenia';
    component.beanChanged();

    expect(weight()).toBe(50);
  });

  it('changes no stop of a repeated brew when the bean changes', async () => {
    machine({ stopWeightStart: 'bean', brewStopAtWeightP1: 36 });

    await choose(SANREMO_YOU, true);

    component.data.bean = 'kenia';
    component.beanChanged();

    expect(weight()).toBe(40);
  });

  it('starts a Move 2 with its fixed value', async () => {
    machine({ stopWeightStart: 'fixed', brewStopAtWeight: 33 });
    lastBrews = [lastBrew(MOVE2, { stopAtWeight: 40 })];

    await choose(MOVE2);

    expect(weight()).toBe(33);
  });

  it('starts a Xenia with the weight of its script and "Brew by weight"', async () => {
    machine({
      stopWeightStart: 'fixed',
      brewStopAtWeight: 34,
      brewByWeightActive: true,
    });
    lastBrews = [
      lastBrew(XENIA, {
        scriptAtWeightReachedNumber: 40,
        brew_by_weight_active: false,
      }),
    ];

    await choose(XENIA);

    expect(component.data.preparationDeviceBrew.params).toEqual(
      jasmine.objectContaining({
        scriptAtWeightReachedNumber: 34,
        brew_by_weight_active: true,
      }),
    );
  });

  describe('in the barista mode', () => {
    let params: SanremoYOUParams;
    let fresh: Preparation;

    beforeEach(async () => {
      component.baristamode = true;
      machine({ stopAtWeightP1: 30, stopAtWeightP2: 40 });
      preparation.connectedPreparationDevice.type = SANREMO_YOU;
      device = driverDouble(SanremoYOUDevice, {
        deviceConnected: () => Promise.resolve(true),
      });
      await component.instancePreparationDevice();
      params = component.data.preparationDeviceBrew.params as SanremoYOUParams;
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
