import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import { MachineWizardComponent } from '../../app/preparation/machine/machine-wizard.component';
import { MachinePage } from '../../app/preparation/machine/machine.page';
import { Preparation } from '../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../classes/preparationDevice';
import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { BrewUsageStore } from '../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../stores/core/read-only';
import { PreparationStore } from '../../stores/preparations/preparation.store';
import { UIAnalytics } from '../uiAnalytics';
import { UIHelper } from '../uiHelper';
import { UIPreparationHelper } from '../uiPreparationHelper';
import { UISettingsStorage } from '../uiSettingsStorage';
import { UIToast } from '../uiToast';

describe('UIPreparationHelper.connectDevice', () => {
  let create: jasmine.Spy;
  let entries: DeepReadonly<IPreparation>[];
  let helper: UIPreparationHelper;

  function method(type: PreparationDeviceType): Preparation {
    const preparation = new Preparation();
    preparation.name = 'Espresso';
    preparation.config.uuid = 'espresso';
    preparation.connectedPreparationDevice.type = type;
    return preparation;
  }

  beforeEach(() => {
    entries = [];
    create = jasmine.createSpy('create').and.resolveTo({
      present: () => Promise.resolve(),
      onWillDismiss: () => {
        // The dialog has stored a connection meanwhile.
        entries = [
          JSON.parse(
            JSON.stringify(method(PreparationDeviceType.GAGGIUINO)),
          ) as IPreparation,
        ];
        return Promise.resolve({});
      },
    });
    TestBed.configureTestingModule({
      providers: [
        { provide: ModalController, useValue: { create } },
        { provide: BrewUsageStore, useValue: {} },
        { provide: UIHelper, useValue: {} },
        { provide: TranslateService, useValue: {} },
        { provide: HttpClient, useValue: {} },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        { provide: UIToast, useValue: {} },
        { provide: UISettingsStorage, useValue: {} },
        { provide: PreparationStore, useValue: { entries: () => entries } },
      ],
    });
    helper = TestBed.inject(UIPreparationHelper);
  });

  it('opens the wizard for a method without a machine and leaves it as it is', async () => {
    const entry = JSON.parse(
      JSON.stringify(method(PreparationDeviceType.NONE)),
    ) as DeepReadonly<IPreparation>;

    await helper.connectDevice(entry);

    expect(create).toHaveBeenCalledOnceWith({
      component: MachineWizardComponent,
      id: MachineWizardComponent.COMPONENT_ID,
      componentProps: { preparation: entry },
    });
    expect(entry.connectedPreparationDevice.type).toBe(
      PreparationDeviceType.NONE,
    );
  });

  it('resolves the machine the wizard connected', async () => {
    const entry = JSON.parse(
      JSON.stringify(method(PreparationDeviceType.NONE)),
    ) as DeepReadonly<IPreparation>;
    const open = spyOn(MachineWizardComponent, 'open').and.callFake(() => {
      entries = [
        JSON.parse(
          JSON.stringify(method(PreparationDeviceType.SANREMO_YOU)),
        ) as IPreparation,
      ];
      return Promise.resolve(true);
    });

    expect(await helper.connectDevice(entry)).toBe(
      PreparationDeviceType.SANREMO_YOU,
    );
    entries = [];
    open.and.resolveTo(false);
    expect(await helper.connectDevice(entry)).toBe(PreparationDeviceType.NONE);
  });

  it('opens the machine page of the stored method with a machine', async () => {
    const stored = JSON.parse(
      JSON.stringify(method(PreparationDeviceType.XENIA)),
    ) as IPreparation;
    entries = [stored];

    expect(await helper.connectDevice(method(PreparationDeviceType.NONE))).toBe(
      PreparationDeviceType.NONE,
    );

    expect(create).toHaveBeenCalledOnceWith({
      component: MachinePage,
      componentProps: { uuid: 'espresso' },
      id: MachinePage.COMPONENT_ID,
    });
  });

  it('hands a method of the barista mode the stored connection', async () => {
    const held = method(PreparationDeviceType.NONE);

    await helper.connectDevice(held);

    expect(held.connectedPreparationDevice.type).toBe(
      PreparationDeviceType.GAGGIUINO,
    );
    expect(held).toBeInstanceOf(Preparation);
  });

  it('leaves a method that is not stored as it is', async () => {
    const held = method(PreparationDeviceType.NONE);
    held.config.uuid = 'gone';

    await helper.connectDevice(held);

    expect(held.connectedPreparationDevice.type).toBe(
      PreparationDeviceType.NONE,
    );
  });
});
