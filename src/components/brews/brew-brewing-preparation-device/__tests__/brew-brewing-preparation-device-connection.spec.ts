import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { Brew } from '../../../../classes/brew/brew';
import { PreparationDeviceBrew } from '../../../../classes/brew/preparationDeviceBrew';
import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { GaggimateDevice } from '../../../../classes/preparationDevice/gaggimate/gaggimateDevice';
import { GaggiuinoDevice } from '../../../../classes/preparationDevice/gaggiuino/gaggiuinoDevice';
import { MeticulousDevice } from '../../../../classes/preparationDevice/meticulous/meticulousDevice';
import { Move2Device } from '../../../../classes/preparationDevice/move2/move2Device';
import { PreparationDevice } from '../../../../classes/preparationDevice/preparationDevice';
import { SanremoYOUDevice } from '../../../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import {
  XeniaDevice,
  XeniaParams,
} from '../../../../classes/preparationDevice/xenia/xeniaDevice';
import { SanremoYOUMode } from '../../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { EventQueueService } from '../../../../services/queueService/queue-service.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIBeanStorage } from '../../../../services/uiBeanStorage';
import { UIBrewHelper } from '../../../../services/uiBrewHelper';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { UIHelper } from '../../../../services/uiHelper';
import { UILog } from '../../../../services/uiLog';
import { UIPreparationHelper } from '../../../../services/uiPreparationHelper';
import { UIPreparationStorage } from '../../../../services/uiPreparationStorage';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { UIToast } from '../../../../services/uiToast';
import { prefillIndex } from '../../../../stores/brews/brew-prefill-index';
import { BrewPrefillStore } from '../../../../stores/brews/brew-prefill.store';
import { SanremoMachines } from '../../../../stores/sanremo/sanremo-machines.service';
import { BrewBrewingComponent } from '../../brew-brewing/brew-brewing.component';
import { BrewBrewingPreparationDeviceComponent } from '../brew-brewing-preparation-device.component';

/** A machine of the given class whose network calls the test answers. */
function machine<T extends PreparationDevice>(
  kind: { prototype: T },
  calls: Partial<Record<keyof T, unknown>>,
): T {
  return Object.assign(Object.create(kind.prototype) as T, calls);
}

describe('BrewBrewingPreparationDeviceComponent - connecting the machine', () => {
  let component: BrewBrewingPreparationDeviceComponent;
  let showMessage: jasmine.Spy;
  let hideLoadingSpinner: jasmine.Spy;
  let logError: jasmine.Spy;
  let device: PreparationDevice | null;

  const connect = (
    type: PreparationDeviceType,
    connected: PreparationDevice,
  ) => {
    device = connected;
    const preparation = {
      connectedPreparationDevice: { type, customParams: {} },
    } as unknown as Preparation;
    component.data = {
      getPreparation: () => preparation,
      preparationDeviceBrew: new PreparationDeviceBrew(),
    } as unknown as Brew;
    return component.instancePreparationDevice();
  };

  beforeEach(() => {
    device = null;
    const resolved = (name: string) => jasmine.createSpy(name).and.resolveTo();
    showMessage = resolved('showMessage');
    hideLoadingSpinner = resolved('hideLoadingSpinner');
    logError = jasmine.createSpy('error');
    const uiAlert = {
      showLoadingSpinner: resolved('showLoadingSpinner'),
      setLoadingSpinnerMessage: resolved('setLoadingSpinnerMessage'),
      hideLoadingSpinner,
      showMessage,
    };
    const uiLog = { error: logError, warn: jasmine.createSpy('warn') };

    TestBed.configureTestingModule({
      providers: [
        // The profile screens borrow a connected Sanremo YOU.
        {
          provide: SanremoMachines,
          useValue: {
            hold: (device: SanremoYOUDevice) => ({
              device,
              release: () => undefined,
            }),
          },
        },
        { provide: UIAlert, useValue: uiAlert },
        { provide: UILog, useValue: uiLog },
        {
          provide: UIPreparationHelper,
          useValue: { getConnectedDevice: () => device },
        },
        { provide: UIBrewStorage, useValue: { getAllEntries: () => [] } },
        {
          provide: BrewPrefillStore,
          useValue: { index: () => prefillIndex([]) },
        },
        { provide: UIHelper, useValue: {} },
        { provide: UIBeanStorage, useValue: {} },
        { provide: UIToast, useValue: {} },
        { provide: UISettingsStorage, useValue: {} },
        { provide: UIPreparationStorage, useValue: {} },
        { provide: ModalController, useValue: {} },
        { provide: UIBrewHelper, useValue: {} },
        { provide: EventQueueService, useValue: {} },
      ],
    });
    component = TestBed.runInInjectionContext(
      () => new BrewBrewingPreparationDeviceComponent(),
    );
    component.brewComponent = {
      timer: { isTimerRunning: () => false },
    } as BrewBrewingComponent;
  });

  it('publishes a reachable machine as signals, read without a change detection', async () => {
    const sanremo = machine(SanremoYOUDevice, {
      deviceConnected: () => Promise.resolve(true),
      disconnectSocket: () => undefined,
    });
    const shown = TestBed.runInInjectionContext(() =>
      computed(() => ({
        connected: component.uiPreparationDeviceConnected,
        type: component.uiPreparationDeviceType,
        set: component.uiHasAPreparationDeviceSet,
        device: component.preparationDevice,
      })),
    );
    expect(shown().connected).toBeUndefined();

    await connect(PreparationDeviceType.SANREMO_YOU, sanremo);

    expect(shown()).toEqual({
      connected: true,
      type: PreparationDeviceType.SANREMO_YOU,
      set: true,
      device: sanremo,
    });
    expect(component.machine()).toEqual({
      connected: true,
      type: PreparationDeviceType.SANREMO_YOU,
      deviceSet: true,
    });
    expect(showMessage).not.toHaveBeenCalled();
  });

  it('shows a reachable Sanremo YOU that is switched off as connected and off', async () => {
    for (const turnedOff of [true, false]) {
      await connect(
        PreparationDeviceType.SANREMO_YOU,
        machine(SanremoYOUDevice, {
          deviceConnected: () => Promise.resolve(true),
          isTurnedOff: () => turnedOff,
          disconnectSocket: () => undefined,
        }),
      );

      expect(component.uiPreparationDeviceConnected).toBeTrue();
      expect(component.uiPreparationDeviceTurnedOff).toBe(turnedOff);
    }
    expect(showMessage).not.toHaveBeenCalled();
  });

  it('drops the off once the Sanremo YOU is switched on after opening the form', async () => {
    const turnedOff = signal(true);
    await connect(
      PreparationDeviceType.SANREMO_YOU,
      machine(SanremoYOUDevice, {
        deviceConnected: () => Promise.resolve(true),
        isTurnedOff: () => turnedOff(),
        disconnectSocket: () => undefined,
      }),
    );
    expect(component.uiPreparationDeviceTurnedOff).toBeTrue();

    turnedOff.set(false);
    expect(component.uiPreparationDeviceTurnedOff).toBeFalse();
  });

  it('shows the section of the connected kind of machine only', async () => {
    const sanremo = machine(SanremoYOUDevice, {
      deviceConnected: () => Promise.resolve(true),
      disconnectSocket: () => undefined,
    });
    const view = component as unknown as Record<string, () => unknown>;

    await connect(PreparationDeviceType.SANREMO_YOU, sanremo);

    expect(view['sanremoYOU']()).toBe(sanremo);
    for (const other of [
      'xenia',
      'meticulous',
      'gaggiuino',
      'gaggimate',
      'move2',
    ]) {
      expect(view[other]()).withContext(other).toBeUndefined();
    }

    await component.ngOnDestroy();

    expect(component.preparationDevice).toBeUndefined();
    expect(view['sanremoYOU']()).toBeUndefined();
  });

  const xenia = () =>
    machine(XeniaDevice, {
      deviceConnected: () => Promise.resolve(true),
      getScripts: () => Promise.resolve([]),
      mapScriptsAndSaveTemp: () => undefined,
      scriptList: [],
    });
  const reachable: {
    view: string;
    type: PreparationDeviceType;
    device: () => PreparationDevice;
  }[] = [
    {
      view: 'xenia',
      type: PreparationDeviceType.XENIA,
      device: xenia,
    },
    {
      view: 'meticulous',
      type: PreparationDeviceType.METICULOUS,
      device: () =>
        machine(MeticulousDevice, {
          connectToSocket: () => Promise.resolve(true),
          disconnectSocket: () => undefined,
          loadProfiles: () => Promise.resolve(),
          getProfiles: () => [],
        }),
    },
    {
      view: 'gaggiuino',
      type: PreparationDeviceType.GAGGIUINO,
      device: () =>
        machine(GaggiuinoDevice, {
          deviceConnected: () => Promise.resolve(true),
        }),
    },
    {
      view: 'gaggimate',
      type: PreparationDeviceType.GAGGIMATE,
      device: () =>
        machine(GaggimateDevice, {
          deviceConnected: () => Promise.resolve(true),
        }),
    },
    {
      view: 'move2',
      type: PreparationDeviceType.MOVE2,
      device: () =>
        machine(Move2Device, {
          connect: (connected: () => void) => connected(),
          destroy: () => undefined,
        }),
    },
  ];

  for (const kind of reachable) {
    it(`connects a reachable ${kind.type} and shows its section`, async () => {
      const connected = kind.device();
      component.brewComponent = {
        timer: { isTimerRunning: () => false },
        brewBrewingGraphEl: { redrawGraph: () => undefined },
      } as unknown as BrewBrewingComponent;

      await connect(kind.type, connected);

      const view = component as unknown as Record<string, () => unknown>;
      expect(view[kind.view]()).toBe(connected);
      expect(component.uiPreparationDeviceConnected).toBeTrue();
      expect(component.uiPreparationDeviceType).toBe(kind.type);
      expect(showMessage).not.toHaveBeenCalled();
      // The app follows no shot of these two.
      const imported = [
        PreparationDeviceType.GAGGIUINO,
        PreparationDeviceType.GAGGIMATE,
      ].includes(kind.type);
      expect(component.importOffered()).toBe(imported);
      expect(component.machineEndsShot())
        .withContext('without a weight')
        .toBe(kind.type === PreparationDeviceType.METICULOUS);
      chooseWeight();
      expect(component.machineEndsShot())
        .withContext('with a weight')
        .toBe(!imported);

      await component.ngOnDestroy();

      expect(component.importOffered()).toBeFalse();
    });
  }

  /** Of each machine that takes one, for a shot that the app starts. */
  const chooseWeight = () => {
    Object.assign(component.data.preparationDeviceBrew.params, {
      selectedMode: SanremoYOUMode.PROFILE_P1_CONTROLLING,
      stopAtWeight: 36,
      scriptStartId: 1,
      scriptAtWeightReachedNumber: 36,
    });
  };

  it('is the machine of the start while it is connected, with what the brew chose at it', async () => {
    expect(component.brewMachine()).toBeUndefined();

    await connect(
      PreparationDeviceType.SANREMO_YOU,
      machine(SanremoYOUDevice, {
        deviceConnected: () => Promise.resolve(true),
        disconnectSocket: () => undefined,
      }),
    );
    expect(component.brewMachine()).toEqual({
      type: PreparationDeviceType.SANREMO_YOU,
      choice: component.data.preparationDeviceBrew.params,
    });

    await component.ngOnDestroy();
    expect(component.brewMachine()).toBeUndefined();
  });

  it('is no machine of the start for an edited brew that was made without it', async () => {
    component.isEdit = true;
    await connect(
      PreparationDeviceType.XENIA,
      machine(XeniaDevice, {
        deviceConnected: () => Promise.resolve(true),
        getScripts: () => Promise.resolve([]),
        mapScriptsAndSaveTemp: () => undefined,
        scriptList: [],
      }),
    );

    expect(component.preparationDevice).toBeDefined();
    expect(component.preparationDeviceConnected()).toBeFalse();
    expect(component.brewMachine()).toBeUndefined();
  });

  it('reports a Sanremo YOU that cannot be reached and counts it as not connected', async () => {
    await connect(
      PreparationDeviceType.SANREMO_YOU,
      machine(SanremoYOUDevice, {
        deviceConnected: () => Promise.reject(new Error('not reachable')),
      }),
    );

    expect(showMessage).toHaveBeenCalledOnceWith(
      'PREPARATION_DEVICE.TYPE_SANREMO_YOU.ERROR_CONNECTION_COULD_NOT_BE_ESTABLISHED',
      'CARE',
      'OK',
      true,
    );
    expect(component.preparationDevice).toBeUndefined();
    expect(component.uiPreparationDeviceConnected).toBeFalse();
    expect(component.uiHasAPreparationDeviceSet).toBeTrue();
    chooseWeight();
    expect(component.machineEndsShot()).toBeFalse();
  });

  for (const reachable of [true, false]) {
    it(`shows the machine of a newly chosen method as not connected until it answered (${reachable ? 'answers' : 'unreachable'})`, async () => {
      await connect(
        PreparationDeviceType.SANREMO_YOU,
        machine(SanremoYOUDevice, {
          deviceConnected: () => Promise.resolve(true),
          disconnectSocket: () => undefined,
        }),
      );
      expect(component.uiPreparationDeviceConnected).toBeTrue();

      let answer!: () => void;
      const answered = new Promise<boolean>((resolve, reject) => {
        answer = () =>
          reachable ? resolve(true) : reject(new Error('not reachable'));
      });
      let checking!: () => void;
      const checked = new Promise<void>((resolve) => (checking = resolve));
      const switching = connect(
        PreparationDeviceType.SANREMO_YOU,
        machine(SanremoYOUDevice, {
          deviceConnected: () => {
            checking();
            return answered;
          },
          disconnectSocket: () => undefined,
        }),
      );
      await checked;

      // Not connected, and not known to be unreachable yet.
      expect(component.machine()).toEqual({
        connected: undefined,
        type: PreparationDeviceType.SANREMO_YOU,
        deviceSet: true,
      });

      answer();
      await switching;

      expect(component.uiPreparationDeviceConnected).toBe(reachable);
    });
  }

  it('writes nothing of a Meticulous into the brew when another method was chosen while its profiles loaded', async () => {
    let loaded!: () => void;
    const loading = new Promise<void>((resolve) => (loaded = resolve));
    let askedForProfiles!: () => void;
    const asked = new Promise<void>((resolve) => (askedForProfiles = resolve));
    const connecting = connect(
      PreparationDeviceType.METICULOUS,
      machine(MeticulousDevice, {
        connectToSocket: () => Promise.resolve(true),
        disconnectSocket: () => undefined,
        loadProfiles: () => {
          askedForProfiles();
          return loading;
        },
        getProfiles: () => [],
      }),
    );
    await asked;

    await connect(PreparationDeviceType.XENIA, xenia());
    loaded();
    await connecting;

    expect(component.data.preparationDeviceBrew).toEqual(
      Object.assign(new PreparationDeviceBrew(), {
        type: PreparationDeviceType.XENIA,
        params: new XeniaParams(),
      }),
    );
  });

  it('reports a Meticulous whose socket does not connect', async () => {
    await connect(
      PreparationDeviceType.METICULOUS,
      machine(MeticulousDevice, {
        connectToSocket: () => Promise.resolve(false),
      }),
    );

    expect(showMessage).toHaveBeenCalledOnceWith(
      'PREPARATION_DEVICE.TYPE_METICULOUS.ERROR_CONNECTION_COULD_NOT_BE_ESTABLISHED',
      'CARE',
      'OK',
      true,
    );
    expect(component.uiPreparationDeviceConnected).toBeFalse();
  });

  it('reports a connection that fails unexpectedly, logs it and closes the spinner', async () => {
    const failure = new Error('Bluetooth off');

    await connect(
      PreparationDeviceType.MOVE2,
      machine(Move2Device, {
        connect: () => {
          throw failure;
        },
        destroy: () => undefined,
      }),
    );

    expect(logError).toHaveBeenCalledWith(
      'Preparation device could not be connected',
      failure,
    );
    expect(hideLoadingSpinner).toHaveBeenCalled();
    expect(showMessage).toHaveBeenCalledOnceWith(
      'PREPARATION_DEVICE.TYPE_MOVE2.ERROR_CONNECTION_COULD_NOT_BE_ESTABLISHED',
      'CARE',
      'OK',
      true,
    );
    expect(component.preparationDevice).toBeUndefined();
    expect(component.uiPreparationDeviceConnected).toBeFalse();
    chooseWeight();
    expect(component.machineEndsShot())
      .withContext('its driver was let go, so nobody stops it')
      .toBeFalse();
  });

  describe('target values', () => {
    type Target =
      | 'chosenProfileId'
      | 'scriptStartId'
      | 'scriptAtFirstDripId'
      | 'scriptAtWeightReachedId'
      | 'preinfusionPauseStart'
      | 'preinfusionPauseTime'
      | 'stopAtWeight';
    const shownTargets = () =>
      TestBed.runInInjectionContext(() => {
        const targets = (
          component as unknown as {
            targets: () => Partial<Record<Target, unknown>> | undefined;
          }
        ).targets;
        return computed(() => ({ ...targets() }));
      });

    it('shows a Meticulous profile that no longer exists as none, read without a change detection', async () => {
      const shown = shownTargets();
      const meticulous = machine(MeticulousDevice, {
        connectToSocket: () => Promise.resolve(true),
        loadProfiles: () => Promise.resolve(),
        getProfiles: () => [{ id: 'kept', name: 'Kept' }],
      });
      device = meticulous;
      component.data = {
        getPreparation: () =>
          ({
            connectedPreparationDevice: {
              type: PreparationDeviceType.METICULOUS,
              customParams: {},
            },
          }) as unknown as Preparation,
        preparationDeviceBrew: Object.assign(new PreparationDeviceBrew(), {
          type: PreparationDeviceType.METICULOUS,
          params: { chosenProfileId: 'deleted' },
        }),
      } as unknown as Brew;
      expect(shown().chosenProfileId).toBe('deleted');

      await component.instancePreparationDevice();

      expect(shown().chosenProfileId).toBe('');
    });

    it('resets the Xenia scripts after the start script was cleared', async () => {
      jasmine.clock().install();
      try {
        const params = {
          scriptStartId: 0,
          scriptAtFirstDripId: 5,
          scriptAtWeightReachedId: 6,
        };
        component.data = {
          preparationDeviceBrew: { params },
        } as unknown as Brew;
        const shown = shownTargets();
        expect(shown().scriptAtFirstDripId).toBe(5);

        component.checkXeniaScripts();
        jasmine.clock().tick(50);

        expect(shown()).toEqual({
          scriptStartId: 0,
          scriptAtFirstDripId: 0,
          scriptAtWeightReachedId: 0,
        });
      } finally {
        jasmine.clock().uninstall();
      }
    });

    it('clamps the Move 2 preinfusion values when the field is left', () => {
      const params = {
        preinfusionPauseStart: '2,98',
        preinfusionPauseTime: 99,
      };
      component.data = {
        preparationDeviceBrew: { params },
      } as unknown as Brew;
      const shown = shownTargets();
      expect(shown().preinfusionPauseTime).toBe(99);

      component.preinfusionPauseStartBlur();
      component.preinfusionPauseTimeBlur();

      expect(shown().preinfusionPauseStart).toBe(2.9);
      expect(shown().preinfusionPauseTime).toBe(30);
    });

    it('takes the smallest Move 2 preinfusion value for one it cannot read', () => {
      const params = {
        preinfusionPauseStart: '2.9.8',
        preinfusionPauseTime: '1.2.3',
      };
      component.data = {
        preparationDeviceBrew: { params },
      } as unknown as Brew;
      const shown = shownTargets();

      component.preinfusionPauseStartBlur();
      component.preinfusionPauseTimeBlur();

      expect(shown().preinfusionPauseStart).toBe(0.1);
      expect(shown().preinfusionPauseTime).toBe(0.1);
    });

    it('clears the Sanremo YOU target weight when only listening', () => {
      const selected = jasmine.createSpy('sanremoYOUModeSelected');
      component.brewComponent = {
        brewBrewingGraphEl: { sanremoYOUModeSelected: selected },
      } as unknown as BrewBrewingComponent;
      component.data = {
        preparationDeviceBrew: {
          params: { selectedMode: SanremoYOUMode.LISTENING, stopAtWeight: 36 },
        },
      } as unknown as Brew;
      const shown = shownTargets();
      expect(shown().stopAtWeight).toBe(36);

      component.sanremoSelectedModeChange();

      expect(shown().stopAtWeight).toBe(0);
      expect(selected).toHaveBeenCalled();
    });

    it('follows a brew that is handed in anew', () => {
      component.data = {
        preparationDeviceBrew: { params: { stopAtWeight: 1 } },
      } as unknown as Brew;
      const shown = shownTargets();
      expect(shown().stopAtWeight).toBe(1);

      component.data = {
        preparationDeviceBrew: { params: { stopAtWeight: 2 } },
      } as unknown as Brew;

      expect(shown().stopAtWeight).toBe(2);
    });
  });

  it('shows no machine for a method without one', async () => {
    component.data = {
      getPreparation: () =>
        ({
          connectedPreparationDevice: { type: PreparationDeviceType.NONE },
        }) as unknown as Preparation,
      preparationDeviceBrew: new PreparationDeviceBrew(),
    } as unknown as Brew;

    await component.instancePreparationDevice();

    expect(component.uiHasAPreparationDeviceSet).toBeFalse();
    expect(component.uiPreparationDeviceConnected).toBeFalse();
    expect(showMessage).not.toHaveBeenCalled();
  });
});
