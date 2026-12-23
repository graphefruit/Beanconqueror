import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { Brew } from '../../../../classes/brew/brew';
import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { Move2Device } from '../../../../classes/preparationDevice/move2/move2Device';
import { PreparationDevice } from '../../../../classes/preparationDevice/preparationDevice';
import { SanremoYOUDevice } from '../../../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { XeniaDevice } from '../../../../classes/preparationDevice/xenia/xeniaDevice';
import { Settings } from '../../../../classes/settings/settings';
import { SanremoYOUMode } from '../../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { IPreparationDeviceBrew } from '../../../../interfaces/brew/iPreparationDeviceBrew';
import { EventQueueService } from '../../../../services/queueService/queue-service.service';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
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
import { machineForMethod } from '../../../../stores/brews/brew-form-rules';
import { prefillIndex } from '../../../../stores/brews/brew-prefill-index';
import { BrewPrefillStore } from '../../../../stores/brews/brew-prefill.store';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { SanremoMachines } from '../../../../stores/sanremo/sanremo-machines.service';
import { SanremoProfileStore } from '../../../../stores/sanremo/sanremo-profile.store';
import { itKnownWrong } from '../../../../test-utils/known-wrong';
import { typeInto } from '../../../../test-utils/type-into';
import { BrewBrewingPreparationDeviceComponent } from '../brew-brewing-preparation-device.component';

/** A machine of the given class that answers at once. */
function reachable<T extends PreparationDevice>(
  kind: { prototype: T },
  calls: Partial<Record<keyof T, unknown>>,
): T {
  return Object.assign(Object.create(kind.prototype) as T, calls);
}

const MACHINES = {
  [PreparationDeviceType.SANREMO_YOU]: () =>
    reachable(SanremoYOUDevice, {
      deviceConnected: () => Promise.resolve(true),
      isTurnedOff: () => false,
      isYoumodDetected: () => false,
    }),
  [PreparationDeviceType.MOVE2]: () =>
    reachable(Move2Device, {
      connect: (connected: () => void) => connected(),
      destroy: () => undefined,
    }),
  [PreparationDeviceType.XENIA]: () =>
    reachable(XeniaDevice, {
      deviceConnected: () => Promise.resolve(),
      getScripts: () => Promise.resolve([]),
      mapScriptsAndSaveTemp: () => undefined,
      scriptList: [],
    }),
};

/** Brews without a stop, by what the user chose for the machine. */
const ONLY_RECORDED = {
  selectedMode: SanremoYOUMode.LISTENING,
  stopAtWeight: 0,
};
const STOPPED_BY_HAND = {
  selectedMode: SanremoYOUMode.PROFILE_P1_CONTROLLING,
  stopAtWeight: 0,
};
const FROM_A_PLACE = {
  selectedMode: SanremoYOUMode.SLOT_CONTROLLING,
  slot: 12,
  stopAtWeight: 0,
};

/** The machine of each method chosen until the Sanremo YOU is there again. */
const CHANGES_OF_METHOD = [
  {
    name: 'another method with the machine',
    machines: [PreparationDeviceType.SANREMO_YOU],
  },
  {
    name: 'a method without a machine and back',
    machines: [PreparationDeviceType.NONE, PreparationDeviceType.SANREMO_YOU],
  },
  {
    name: 'a method with another machine and back',
    machines: [PreparationDeviceType.MOVE2, PreparationDeviceType.SANREMO_YOU],
  },
];

/**
 * A new brew is stopped at the weight the page of the machine has for its
 * program or its bean, until the user types another one.
 */
describe('BrewBrewingPreparationDeviceComponent - stop weight of the user', () => {
  let fixture: ComponentFixture<BrewBrewingPreparationDeviceComponent>;
  let component: BrewBrewingPreparationDeviceComponent;
  let brew: Brew;
  let preparation: Preparation;
  /** Machine settings the form holds back for a method with their machine. */
  let aside: IPreparationDeviceBrew | undefined;
  /** The program chosen in the sheet. */
  let program: SanremoYOUMode;

  const host = () => fixture.nativeElement as HTMLElement;

  /**
   * Opens a new brew with a bean that is stopped at 36 g, another one at 42 g.
   * The other settings of the machine are those of the last brew, and so is the
   * weight when that one is repeated.
   */
  async function open(
    type: keyof typeof MACHINES,
    lastParams?: Record<string, unknown>,
    repeat = false,
  ): Promise<void> {
    const params = (weight: number) =>
      type === PreparationDeviceType.XENIA
        ? { scriptStartId: 1, scriptAtWeightReachedNumber: weight }
        : {
            selectedMode: SanremoYOUMode.PROFILE_P1_CONTROLLING,
            stopAtWeight: weight,
          };
    const stored = (bean: string, at: number, weight: number) => ({
      config: { uuid: bean, unix_timestamp: at },
      method_of_preparation: 'method',
      bean,
      preparationDeviceBrew: { type, params: params(weight) },
    });
    const last = new Brew();
    last.config.unix_timestamp = 300;
    last.preparationDeviceBrew.type = type;
    last.preparationDeviceBrew.params = lastParams ?? params(40);

    aside = undefined;
    preparation = new Preparation();
    preparation.config.uuid = 'method';
    preparation.style_type = PREPARATION_STYLE_TYPE.ESPRESSO;
    preparation.connectedPreparationDevice.type = type;
    preparation.connectedPreparationDevice.customParams = {
      stopWeightStart: 'bean',
      brewStopAtWeightP2: 45,
    };

    TestBed.configureTestingModule({
      imports: [BrewBrewingPreparationDeviceComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        {
          provide: UIAlert,
          useValue: {
            showLoadingSpinner: () => Promise.resolve(),
            setLoadingSpinnerMessage: () => Promise.resolve(),
            hideLoadingSpinner: () => Promise.resolve(),
          },
        },
        {
          provide: UILog,
          useValue: jasmine.createSpyObj('UILog', ['error', 'warn']),
        },
        {
          provide: UIPreparationHelper,
          useValue: {
            getConnectedDevice: (method: Preparation) =>
              MACHINES[
                method.connectedPreparationDevice.type as keyof typeof MACHINES
              ]?.(),
          },
        },
        { provide: UIBrewStorage, useValue: { getAllEntries: () => [last] } },
        {
          provide: BrewUsageStore,
          useValue: {
            storedBrewsOf: () => [
              stored('kenya', 100, 36),
              stored('brazil', 200, 42),
            ],
          },
        },
        {
          provide: BrewPrefillStore,
          useValue: { index: () => prefillIndex([last]) },
        },
        {
          provide: UIHelper,
          useValue: { cloneData: (value: unknown) => structuredClone(value) },
        },
        {
          provide: UISettingsStorage,
          useValue: { getSettings: () => new Settings() },
        },
        { provide: UIBrewHelper, useValue: { fieldVisible: () => true } },
        {
          provide: ModalController,
          useValue: {
            create: () =>
              Promise.resolve({
                present: () => Promise.resolve(),
                onWillDismiss: () =>
                  Promise.resolve({ data: program, role: 'choose' }),
              }),
          },
        },
        { provide: TabletLayoutService, useValue: { tablet: () => false } },
        {
          provide: SanremoMachines,
          useValue: {
            hold: (device: unknown) => ({ device, release: () => undefined }),
          },
        },
        { provide: SanremoProfileStore, useValue: { slots: () => [] } },
        ...[
          UIBeanStorage,
          UIPreparationStorage,
          UIToast,
          EventQueueService,
        ].map((provide) => ({ provide, useValue: {} })),
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');

    brew = new Brew();
    brew.method_of_preparation = 'method';
    brew.bean = 'kenya';
    spyOn(brew, 'getPreparation').and.returnValue(preparation);
    fixture = TestBed.createComponent(BrewBrewingPreparationDeviceComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('data', brew);
    fixture.componentRef.setInput('brewComponent', {
      choosenPreparation: preparation,
      shotImport: () => undefined,
      brewBrewingGraphEl: {
        uiSmartScaleConnected: true,
        sanremoYOUModeSelected: () => undefined,
      },
    });
    await fixture.whenStable();
    await component.instancePreparationDevice(repeat ? last : null, repeat);
    await fixture.whenStable();
  }

  /** Chooses methods with these machines one after the other, as the form does. */
  async function chooseMethods(
    ...machines: PreparationDeviceType[]
  ): Promise<void> {
    for (const machine of machines) {
      preparation.connectedPreparationDevice.type = machine;
      const settings = machineForMethod(
        brew.preparationDeviceBrew,
        aside,
        machine,
      );
      brew.preparationDeviceBrew = settings.data;
      aside = settings.aside;
      await component.instancePreparationDevice();
      await fixture.whenStable();
    }
  }

  /** The weight the brew is stopped at. */
  const weight = () => {
    const { stopAtWeight, scriptAtWeightReachedNumber } =
      brew.preparationDeviceBrew.params;
    return (stopAtWeight ?? scriptAtWeightReachedNumber) as number;
  };

  async function type(grams: string): Promise<void> {
    const xenia =
      brew.preparationDeviceBrew.type === PreparationDeviceType.XENIA;
    await typeInto(
      host(),
      xenia ? 'Weight for script execution' : 'Stop at weight',
      grams,
    );
    await fixture.whenStable();
  }

  async function chooseBean(bean: string): Promise<void> {
    brew.bean = bean;
    component.beanChanged();
    await fixture.whenStable();
  }

  async function chooseProgram(mode: SanremoYOUMode): Promise<void> {
    program = mode;
    [...host().querySelectorAll('ion-item')]
      .find((row) => row.textContent.includes('Program'))
      .dispatchEvent(new Event('click'));
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  }

  /** Lets the app control the machine, or only record what it does. */
  async function control(on: boolean): Promise<void> {
    host()
      .querySelector('ion-radio-group')
      .dispatchEvent(new CustomEvent('ionChange', { detail: { value: on } }));
    await fixture.whenStable();
  }

  it('starts with the weight of its bean once the app is to control a machine it only recorded before', async () => {
    await open(PreparationDeviceType.SANREMO_YOU, ONLY_RECORDED);
    expect(weight()).toBe(0);

    await control(true);

    expect(weight()).toBe(36);
  });

  it('starts with it once a program is chosen after a brew from a place without a stop', async () => {
    await open(PreparationDeviceType.SANREMO_YOU, FROM_A_PLACE);
    expect(weight()).toBe(0);

    await chooseProgram(SanremoYOUMode.PROFILE_P1_CONTROLLING);

    expect(weight()).toBe(36);
  });

  it('starts with it again when the app only recorded in between', async () => {
    await open(PreparationDeviceType.SANREMO_YOU);
    await control(false);
    expect(weight()).toBe(0);

    await control(true);

    expect(weight()).toBe(36);
  });

  for (const { name, machines } of CHANGES_OF_METHOD) {
    it(`starts with it also after ${name}, chosen while the app only recorded`, async () => {
      await open(PreparationDeviceType.SANREMO_YOU);
      await control(false);

      await chooseMethods(...machines);
      await control(true);

      expect(weight()).toBe(36);
    });

    for (const grams of [0, 38]) {
      it(`stays at the ${grams} g the user typed after ${name}, whatever bean or program follows`, async () => {
        await open(PreparationDeviceType.SANREMO_YOU);
        await type(String(grams));

        await chooseMethods(...machines);
        await chooseBean('brazil');
        expect(weight()).withContext('another bean').toBe(grams);
        await chooseProgram(SanremoYOUMode.PROFILE_P2_CONTROLLING);
        expect(weight()).withContext('another program').toBe(grams);
      });
    }
  }

  it('stays at the 0 g the user typed before the app only recorded, also with another method then', async () => {
    await open(PreparationDeviceType.SANREMO_YOU);
    await type('0');
    await control(false);

    await chooseMethods(PreparationDeviceType.SANREMO_YOU);
    await control(true);

    expect(weight()).toBe(0);
  });

  it('stays at the 0 g the user typed between two changes of the method', async () => {
    await open(PreparationDeviceType.SANREMO_YOU);
    await chooseMethods(PreparationDeviceType.SANREMO_YOU);
    await type('0');

    await chooseMethods(PreparationDeviceType.SANREMO_YOU);
    await chooseBean('brazil');

    expect(weight()).toBe(0);
  });

  it('stays at the 0 g of a repeated brew after another method with the machine', async () => {
    await open(PreparationDeviceType.SANREMO_YOU, STOPPED_BY_HAND, true);

    await chooseMethods(PreparationDeviceType.SANREMO_YOU);
    await chooseBean('brazil');

    expect(weight()).toBe(0);
  });

  it('starts with a weight there when the repeated brew was only recorded', async () => {
    await open(PreparationDeviceType.SANREMO_YOU, ONLY_RECORDED, true);

    await chooseMethods(PreparationDeviceType.SANREMO_YOU);
    await control(true);

    expect(weight()).toBe(36);
  });

  it('starts another program with its weight after one that is switched off, also with another method', async () => {
    await open(PreparationDeviceType.SANREMO_YOU);
    await chooseProgram(SanremoYOUMode.PROFILE_P3_CONTROLLING);
    expect(weight()).withContext('switched off').toBe(0);

    await chooseMethods(PreparationDeviceType.SANREMO_YOU);
    await chooseProgram(SanremoYOUMode.PROFILE_P2_CONTROLLING);

    expect(weight()).toBe(45);
  });

  itKnownWrong(
    'follows the bean also after another method with the machine',
    'the weight stays as if the user had typed it',
    async () => {
      await open(PreparationDeviceType.SANREMO_YOU);

      await chooseMethods(PreparationDeviceType.SANREMO_YOU);
      await chooseBean('brazil');

      expect(weight()).toBe(42);
    },
  );

  it('follows the program and the bean until the user types a weight', async () => {
    await open(PreparationDeviceType.SANREMO_YOU);
    expect(weight()).toBe(36);
    await chooseBean('brazil');
    expect(weight()).toBe(42);
    await chooseProgram(SanremoYOUMode.PROFILE_P2_CONTROLLING);
    expect(weight()).toBe(45);

    await type('38');
    await chooseProgram(SanremoYOUMode.PROFILE_P1_CONTROLLING);
    await chooseBean('kenya');

    expect(weight()).toBe(38);
  });

  for (const machine of [
    PreparationDeviceType.MOVE2,
    PreparationDeviceType.XENIA,
  ] as const) {
    it(`follows the bean on a ${machine} until the user types a weight`, async () => {
      await open(machine);
      expect(weight()).toBe(36);
      await chooseBean('brazil');
      expect(weight()).toBe(42);

      await type('38');
      await chooseBean('kenya');

      expect(weight()).toBe(38);
    });
  }

  it('is stopped at no weight once the user typed 0 g, whatever program or bean follows', async () => {
    await open(PreparationDeviceType.SANREMO_YOU);

    await type('0');
    await chooseProgram(SanremoYOUMode.PROFILE_P2_CONTROLLING);
    expect(weight()).withContext('another program').toBe(0);
    await chooseBean('brazil');
    expect(weight()).withContext('another bean').toBe(0);
    await control(false);
    await control(true);
    expect(weight()).withContext('only recorded in between').toBe(0);
  });

  for (const machine of [
    PreparationDeviceType.MOVE2,
    PreparationDeviceType.XENIA,
  ] as const) {
    // Left empty, the field reads 0 g.
    it(`is stopped at no weight on a ${machine} once the user emptied the field, also with another bean or method`, async () => {
      await open(machine);
      expect(weight()).toBe(36);

      await type('');
      await chooseBean('brazil');
      expect(weight()).withContext('another bean').toBe(0);
      await chooseMethods(machine);
      await chooseBean('kenya');
      expect(weight()).withContext('another method').toBe(0);
    });
  }
});
