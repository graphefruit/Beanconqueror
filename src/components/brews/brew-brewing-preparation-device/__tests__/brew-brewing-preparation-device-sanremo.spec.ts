import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import { Brew } from '../../../../classes/brew/brew';
import { PreparationDeviceBrew } from '../../../../classes/brew/preparationDeviceBrew';
import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import {
  SanremoYOUDevice,
  SanremoYOUParams,
} from '../../../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { SanremoYOUMode } from '../../../../enums/preparationDevice/sanremo/sanremoYOUMode';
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
import { prefillIndex } from '../../../../stores/brews/brew-prefill-index';
import { BrewPrefillStore } from '../../../../stores/brews/brew-prefill.store';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { SanremoMachines } from '../../../../stores/sanremo/sanremo-machines.service';
import { SanremoProfileStore } from '../../../../stores/sanremo/sanremo-profile.store';
import { ChoiceOption } from '../../../ui/choice-sheet/choice-sheet.component';
import { BrewBrewingComponent } from '../../brew-brewing/brew-brewing.component';
import { BrewBrewingPreparationDeviceComponent } from '../brew-brewing-preparation-device.component';
import { SanremoPlaceSheetComponent } from '../sanremo-place-sheet.component';

interface SanremoGroup {
  control: boolean;
  programKey: string;
  place: number | undefined;
  placeMissing: boolean;
  placeName: string | undefined;
}

interface SanremoForm {
  sanremoGroup: () => SanremoGroup;
  sanremoControlChanged: (control: boolean) => void;
  chooseSanremoProgram: () => Promise<void>;
  chooseSanremoPlace: () => Promise<void>;
  sanremoStart: () => { key: string; spokenKey: string } | undefined;
}

describe('BrewBrewingPreparationDeviceComponent - Sanremo group', () => {
  let component: BrewBrewingPreparationDeviceComponent;
  let form: SanremoForm;
  let params: SanremoYOUParams;
  let youmodDetected: boolean;
  /** What the sheets answer, in order: a value, or undefined for closed. */
  let answers: unknown[];
  let opened: { component: unknown; componentProps: Record<string, unknown> }[];
  let hold: jasmine.Spy;
  let giveBack: jasmine.Spy;
  let disconnectSocket: jasmine.Spy;

  beforeEach(async () => {
    youmodDetected = false;
    giveBack = jasmine.createSpy('giveBack');
    disconnectSocket = jasmine.createSpy('disconnectSocket');
    hold = jasmine
      .createSpy('hold')
      .and.callFake((device: SanremoYOUDevice) => ({
        device,
        release: giveBack,
      }));
    answers = [];
    opened = [];
    const modalController = {
      create: (options: {
        component: unknown;
        componentProps: Record<string, unknown>;
      }) => {
        opened.push(options);
        const answer = answers.shift();
        return Promise.resolve({
          present: () => Promise.resolve(),
          onWillDismiss: () =>
            Promise.resolve(
              answer === undefined
                ? { data: undefined, role: 'cancel' }
                : { data: answer, role: 'choose' },
            ),
        });
      },
    };
    const resolved = (name: string) => jasmine.createSpy(name).and.resolveTo();
    const sanremo = Object.assign(Object.create(SanremoYOUDevice.prototype), {
      deviceConnected: () => Promise.resolve(true),
      disconnectSocket,
      isTurnedOff: () => false,
      isYoumodDetected: () => youmodDetected,
    }) as SanremoYOUDevice;

    TestBed.configureTestingModule({
      providers: [
        {
          provide: UIAlert,
          useValue: {
            showLoadingSpinner: resolved('showLoadingSpinner'),
            hideLoadingSpinner: resolved('hideLoadingSpinner'),
            showMessage: resolved('showMessage'),
          },
        },
        { provide: UILog, useValue: jasmine.createSpyObj('UILog', ['error']) },
        {
          provide: UIPreparationHelper,
          useValue: { getConnectedDevice: () => sanremo },
        },
        { provide: UIBrewStorage, useValue: { getAllEntries: () => [] } },
        {
          provide: BrewPrefillStore,
          useValue: { index: () => prefillIndex([]) },
        },
        { provide: BrewUsageStore, useValue: { storedBrewsOf: () => [] } },
        { provide: UIHelper, useValue: {} },
        { provide: UIBeanStorage, useValue: {} },
        { provide: UIToast, useValue: {} },
        { provide: UISettingsStorage, useValue: {} },
        { provide: UIPreparationStorage, useValue: {} },
        { provide: ModalController, useValue: modalController },
        { provide: UIBrewHelper, useValue: {} },
        { provide: EventQueueService, useValue: {} },
        { provide: TabletLayoutService, useValue: { tablet: () => false } },
        { provide: SanremoMachines, useValue: { hold } },
        {
          provide: SanremoProfileStore,
          useValue: {
            slots: () => [
              {
                config: { uuid: 'r', unix_timestamp: 1 },
                kind: 'slot',
                machine: 'espresso',
                slot: 11,
                state: 'sent',
                profile: 'own',
                name: 'Turbo 6 bar',
                data: 'packed',
                at: 1,
              },
            ],
          },
        },
        {
          provide: TranslateService,
          useValue: { instant: (key: string) => key },
        },
      ],
    });
    component = TestBed.runInInjectionContext(
      () => new BrewBrewingPreparationDeviceComponent(),
    );
    component.brewComponent = {} as BrewBrewingComponent;
    form = component as unknown as SanremoForm;

    const preparation = {
      config: { uuid: 'espresso' },
      connectedPreparationDevice: {
        type: PreparationDeviceType.SANREMO_YOU,
        customParams: {},
      },
    } as unknown as Preparation;
    const deviceBrew = new PreparationDeviceBrew();
    deviceBrew.type = PreparationDeviceType.SANREMO_YOU;
    params = Object.assign(new SanremoYOUParams(), {
      selectedMode: SanremoYOUMode.PROFILE_P2_CONTROLLING,
      stopAtWeight: 36,
    });
    deviceBrew.params = params;
    component.data = {
      getPreparation: () => preparation,
      preparationDeviceBrew: deviceBrew,
    } as unknown as Brew;
    await component.instancePreparationDevice();
  });

  it('shows "control" with the program of the brew', () => {
    expect(form.sanremoGroup()).toEqual(
      jasmine.objectContaining({
        control: true,
        programKey: 'SANREMO_BREW.PROGRAM_P2',
        place: undefined,
      }),
    );
  });

  it('records only, without a target, and returns to the program after', () => {
    form.sanremoControlChanged(false);
    expect(params.selectedMode).toBe(SanremoYOUMode.LISTENING);
    expect(params.stopAtWeight).toBe(0);
    expect(form.sanremoGroup().control).toBeFalse();

    form.sanremoControlChanged(true);
    expect(params.selectedMode).toBe(SanremoYOUMode.PROFILE_P2_CONTROLLING);
  });

  it('offers no place on the standard firmware', async () => {
    answers = [SanremoYOUMode.PROFILE_P3_CONTROLLING];
    await form.chooseSanremoProgram();

    const options = opened[0].componentProps[
      'options'
    ] as ChoiceOption<SanremoYOUMode>[];
    expect(options.map((option) => option.value)).not.toContain(
      SanremoYOUMode.SLOT_CONTROLLING,
    );
    expect(params.selectedMode).toBe(SanremoYOUMode.PROFILE_P3_CONTROLLING);
  });

  it('asks for the place when the place is chosen as program', async () => {
    youmodDetected = true;
    answers = [SanremoYOUMode.SLOT_CONTROLLING, 12];

    await form.chooseSanremoProgram();

    expect(opened[1].component).toBe(SanremoPlaceSheetComponent);
    expect(params.selectedMode).toBe(SanremoYOUMode.SLOT_CONTROLLING);
    expect(params.slot).toBe(12);
    expect(form.sanremoGroup()).toEqual(
      jasmine.objectContaining({
        place: 12,
        programKey: 'SANREMO_BREW.PROGRAM_PLACE',
      }),
    );
  });

  it('keeps the program when the place sheet is closed without a place', async () => {
    youmodDetected = true;
    answers = [SanremoYOUMode.SLOT_CONTROLLING, undefined];

    await form.chooseSanremoProgram();

    expect(params.selectedMode).toBe(SanremoYOUMode.PROFILE_P2_CONTROLLING);
    expect(params.slot).toBeUndefined();
  });

  it('changes the place and names a built-in one', async () => {
    params.selectedMode = SanremoYOUMode.SLOT_CONTROLLING;
    params.slot = 12;
    answers = [2];

    await form.chooseSanremoPlace();

    expect(opened[0].componentProps['value']).toBe(12);
    expect(params.slot).toBe(2);
    expect(form.sanremoGroup().placeName).toBe(
      (opened[0].componentProps['builtinNames'] as string[])[1],
    );
    expect(form.sanremoGroup().placeName).toBeTruthy();
  });

  it('shows a place chosen before even while the custom firmware is not seen yet', async () => {
    params.selectedMode = SanremoYOUMode.SLOT_CONTROLLING;
    params.slot = 12;
    answers = [undefined];
    await form.chooseSanremoProgram();

    const options = opened[0].componentProps[
      'options'
    ] as ChoiceOption<SanremoYOUMode>[];
    expect(options.map((option) => option.value)).toContain(
      SanremoYOUMode.SLOT_CONTROLLING,
    );
  });

  it('names a place after what BeanConqueror loaded onto it, and starts it by its number', async () => {
    params.selectedMode = SanremoYOUMode.SLOT_CONTROLLING;
    params.slot = 2;
    answers = [12];

    await form.chooseSanremoPlace();

    expect(
      (opened[0].componentProps['slots'] as Map<number, unknown>).has(11),
    ).toBeTrue();
    expect(form.sanremoGroup().placeName).toBe('Turbo 6 bar');
    expect(form.sanremoStart()).toEqual(
      jasmine.objectContaining({
        key: 'SANREMO_BREW.START_PLACE',
        spokenKey: 'SANREMO_BREW.START_PLACE_NAMED_SPOKEN',
      }),
    );
  });

  describe('says how long the coffee runs on after a stop', () => {
    const lags = () => {
      const { lag } = component.connection();
      return [lag('P1'), lag('P2'), lag('M'), lag('single')];
    };

    beforeEach(() => {
      const { connectedPreparationDevice } = component.data.getPreparation();
      connectedPreparationDevice.customParams = {
        residualLagTime: 1.1,
        brewResidualLagTimeP2: 0.7,
        residualLagTimeP1: 0.4,
        residualLagTimeP2: 0.5,
      };
    });

    it('for a new brew as it is set, a program without a value of its own by the one for all', () => {
      expect(lags()).toEqual([1.1, 0.7, 1.1, 1.1]);
    });

    it('in the barista mode as each program has learned it, and for a place as in the form', () => {
      component.baristamode = true;

      expect(lags()).toEqual([0.4, 0.5, 0.9, 1.1]);
    });
  });

  it('shares the machine with the profile screens and gives it back instead of closing it', async () => {
    expect(hold).toHaveBeenCalledTimes(1);
    expect(giveBack).not.toHaveBeenCalled();
    const told = jasmine.createSpy('givesMachineBack');
    component.givesMachineBack.subscribe(told);

    await component.ngOnDestroy();
    await component.ngOnDestroy();

    expect(told).toHaveBeenCalledTimes(1);
    expect(told).toHaveBeenCalledBefore(giveBack);
    expect(giveBack).toHaveBeenCalledTimes(1);
    expect(disconnectSocket).not.toHaveBeenCalled();
  });

  it('uses the connection the machine page holds open, with the method of the brew', async () => {
    const shared = Object.assign(Object.create(SanremoYOUDevice.prototype), {
      deviceConnected: () => Promise.resolve(true),
      isTurnedOff: () => false,
      isYoumodDetected: () => false,
    }) as SanremoYOUDevice;
    const release = jasmine.createSpy('release');
    hold.and.returnValue({ device: shared, release });

    await component.instancePreparationDevice();

    expect(giveBack).toHaveBeenCalledTimes(1);
    expect(component.preparationDevice).toBe(shared);
    expect(shared.getPreparation()).toBe(component.data.getPreparation());
    await component.ngOnDestroy();
    expect(release).toHaveBeenCalledTimes(1);
  });
});
