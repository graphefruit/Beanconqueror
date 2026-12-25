import type { Provider } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import { Brew } from '../../../classes/brew/brew';
import { Preparation } from '../../../classes/preparation/preparation';
import { GaggimateDevice } from '../../../classes/preparationDevice/gaggimate/gaggimateDevice';
import { GaggiuinoDevice } from '../../../classes/preparationDevice/gaggiuino/gaggiuinoDevice';
import { MeticulousDevice } from '../../../classes/preparationDevice/meticulous/meticulousDevice';
import { Move2Device } from '../../../classes/preparationDevice/move2/move2Device';
import { PreparationDevice } from '../../../classes/preparationDevice/preparationDevice';
import { SanremoYOUDevice } from '../../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { XeniaDevice } from '../../../classes/preparationDevice/xenia/xeniaDevice';
import { BrewBrewingPreparationDeviceComponent } from '../../../components/brews/brew-brewing-preparation-device/brew-brewing-preparation-device.component';
import { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import { SanremoYOUMode } from '../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import type { IPreparationDeviceBrew } from '../../../interfaces/brew/iPreparationDeviceBrew';
import { EventQueueService } from '../../../services/queueService/queue-service.service';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIBeanStorage } from '../../../services/uiBeanStorage';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { UIHelper } from '../../../services/uiHelper';
import { UILog } from '../../../services/uiLog';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { UIPreparationStorage } from '../../../services/uiPreparationStorage';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { UIToast } from '../../../services/uiToast';
import { SanremoMachines } from '../../sanremo/sanremo-machines.service';
import { SanremoProfileStore } from '../../sanremo/sanremo-profile.store';
import { machineForMethod } from '../brew-form-rules';
import { prefillIndex } from '../brew-prefill-index';
import { BrewPrefillStore } from '../brew-prefill.store';
import { BrewUsageStore } from '../brew-usage.store';
import type { Kitchen, Opening } from './machine-form';

type Names = ReadonlyMap<string | number, string>;

/** A machine of this class that is there or away, and tells what it has. */
function driver<T extends PreparationDevice>(
  kind: { prototype: T },
  calls: Partial<Record<keyof T, unknown>>,
): T {
  return Object.assign(Object.create(kind.prototype) as T, calls);
}

function driverOf(
  type: PreparationDeviceType,
  isThere: boolean,
  names: Names,
): PreparationDevice | null {
  const answer = () =>
    isThere ? Promise.resolve(true) : Promise.reject(new Error('away'));
  const ids = [...names.keys()];
  switch (type) {
    case PreparationDeviceType.SANREMO_YOU:
      return driver(SanremoYOUDevice, {
        deviceConnected: answer,
        isTurnedOff: () => false,
        isYoumodDetected: () => true,
      });
    case PreparationDeviceType.METICULOUS:
      return driver(MeticulousDevice, {
        connectToSocket: () => Promise.resolve(isThere),
        disconnectSocket: () => undefined,
        loadProfiles: () => Promise.resolve(),
        getProfiles: () => ids.map((id) => ({ id, name: names.get(id) })),
      });
    case PreparationDeviceType.XENIA:
      return driver(XeniaDevice, {
        deviceConnected: answer,
        getScripts: () => Promise.resolve([]),
        mapScriptsAndSaveTemp: () => undefined,
        scriptList: ids.map((INDEX) => ({ INDEX, TITLE: names.get(INDEX) })),
      });
    case PreparationDeviceType.MOVE2:
      return driver(Move2Device, {
        connect: (connected: () => void, failed: () => void) =>
          isThere ? connected() : failed(),
        destroy: () => undefined,
      });
    case PreparationDeviceType.GAGGIUINO:
      return driver(GaggiuinoDevice, { deviceConnected: answer });
    case PreparationDeviceType.GAGGIMATE:
      return driver(GaggimateDevice, { deviceConnected: answer });
    default:
      return null;
  }
}

const quiet = () => Promise.resolve();

/** What the form asks of the app and that says nothing of the choice at the machine. */
const AROUND_THE_FORM: readonly Provider[] = [
  {
    provide: UIAlert,
    useValue: {
      showLoadingSpinner: quiet,
      setLoadingSpinnerMessage: quiet,
      hideLoadingSpinner: quiet,
      showMessage: quiet,
    },
  },
  { provide: UILog, useValue: { error: quiet, warn: quiet, log: quiet } },
  {
    provide: UIHelper,
    useValue: { cloneData: (value: unknown) => structuredClone(value) },
  },
  {
    provide: SanremoMachines,
    useValue: {
      hold: (device: unknown) => ({ device, release: () => undefined }),
    },
  },
  { provide: TranslateService, useValue: { instant: (key: string) => key } },
  { provide: TabletLayoutService, useValue: { tablet: () => false } },
  { provide: SanremoProfileStore, useValue: { slots: () => [] } },
  ...[
    UIBrewStorage,
    UIBeanStorage,
    UIToast,
    UISettingsStorage,
    UIPreparationStorage,
    ModalController,
    UIBrewHelper,
    EventQueueService,
  ].map((provide) => ({ provide, useValue: {} })),
];

function storedIn({ brews = [] }: Kitchen): Provider[] {
  return [
    {
      provide: BrewPrefillStore,
      useValue: { index: () => prefillIndex(brews) },
    },
    {
      provide: BrewUsageStore,
      useValue: {
        storedBrewsOf: (_key: string, uuid: string) =>
          (brews as readonly { method_of_preparation?: string }[]).filter(
            (brew) => brew.method_of_preparation === uuid,
          ),
      },
    },
  ];
}

/** What the form of today keeps private. */
interface Inside {
  sanremoControlChanged(control: boolean): void;
  chooseSanremoProgram(): Promise<void>;
  openSheet: () => Promise<unknown>;
}

/**
 * The form of today as far as its machine goes, to say what the new rules have to say as well.
 * It goes with that form.
 */
export class TodaysMachineForm {
  public readonly brew = new Brew();
  private readonly component: BrewBrewingPreparationDeviceComponent;
  private aside: IPreparationDeviceBrew | undefined;

  constructor(
    private readonly kitchen: Kitchen,
    /** Whether the machines answer, and what each of them has. */
    isThere: boolean,
    names: Names,
  ) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        ...storedIn(kitchen),
        ...AROUND_THE_FORM,
        {
          provide: UIPreparationHelper,
          useValue: {
            getConnectedDevice: ({ connectedPreparationDevice }: Preparation) =>
              driverOf(connectedPreparationDevice.type, isThere, names),
          },
        },
      ],
    });
    this.component = TestBed.runInInjectionContext(
      () => new BrewBrewingPreparationDeviceComponent(),
    );
    this.brew.getPreparation = () => this.method();
    this.component.data = this.brew;
  }

  public async opens(
    method: string,
    { bean = 'kenya', from, repeats, edits }: Opening = {},
  ): Promise<void> {
    this.brew.method_of_preparation = method;
    this.brew.bean = bean;
    const started = (from ?? repeats ?? edits) as Brew | undefined;
    if (edits) {
      this.component.isEdit = true;
      const { preparationDeviceBrew } = structuredClone(edits) as Brew;
      this.brew.preparationDeviceBrew = preparationDeviceBrew;
    }
    await this.component.instancePreparationDevice(
      started ?? null,
      repeats !== undefined,
    );
  }

  public async choosesMethod(uuid: string): Promise<void> {
    this.brew.method_of_preparation = uuid;
    const machine = machineForMethod(
      this.brew.preparationDeviceBrew,
      this.aside,
      this.method().connectedPreparationDevice.type,
    );
    this.brew.preparationDeviceBrew = machine.data;
    this.aside = machine.aside;
    await this.component.instancePreparationDevice();
  }

  public choosesBean(uuid: string): void {
    this.brew.bean = uuid;
    this.component.beanChanged();
  }

  /** The two of its mode, or a program; a place is one of them. */
  public async choosesMode(mode: SanremoYOUMode): Promise<void> {
    const inside = this.component as unknown as Inside;
    if (mode === SanremoYOUMode.LISTENING) {
      inside.sanremoControlChanged(false);
      return;
    }
    const { params } = this.brew.preparationDeviceBrew;
    if (params.selectedMode === SanremoYOUMode.LISTENING) {
      inside.sanremoControlChanged(true);
    }
    const answers: unknown[] = [mode, 12];
    inside.openSheet = () => Promise.resolve(answers.shift());
    await inside.chooseSanremoProgram();
  }

  /** Any other field is bound to the settings themselves. */
  public sets(params: object): void {
    Object.assign(this.brew.preparationDeviceBrew.params, params);
  }

  private method(): Preparation {
    const method = new Preparation();
    const { method_of_preparation: uuid } = this.brew;
    method.config.uuid = uuid;
    Object.assign(
      method.connectedPreparationDevice,
      { type: PreparationDeviceType.NONE },
      this.kitchen.methods[uuid],
    );
    return method;
  }
}
