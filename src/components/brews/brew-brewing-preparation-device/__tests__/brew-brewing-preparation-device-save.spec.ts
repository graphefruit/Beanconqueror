import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { Brew } from '../../../../classes/brew/brew';
import { Preparation } from '../../../../classes/preparation/preparation';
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
import { BrewBrewingPreparationDeviceComponent } from '../brew-brewing-preparation-device.component';

/** The machine settings the form stores in the preparation as they change. */
describe('BrewBrewingPreparationDeviceComponent - storing the machine settings', () => {
  let component: BrewBrewingPreparationDeviceComponent;
  let update: jasmine.Spy;
  let showMessage: jasmine.Spy;

  const changes: {
    name: string;
    change: (device: BrewBrewingPreparationDeviceComponent) => Promise<void>;
  }[] = [
    {
      name: 'a stop weight',
      change: (device) => device.baristaModeWeightChanged('P1'),
    },
    {
      name: 'a learnt lag time',
      change: (device) => device.setResidualLagTimeByProgram(2, 1.4),
    },
    {
      name: 'the shown hint of the barista mode',
      change: (device) => device.setBaristaHintHasBeenShown(),
    },
  ];

  beforeEach(() => {
    update = jasmine.createSpy('update').and.resolveTo(true);
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    const stubs = [
      UIBrewStorage,
      UIHelper,
      UIPreparationHelper,
      UIBeanStorage,
      UIToast,
      UISettingsStorage,
      ChangeDetectorRef,
      ModalController,
      UIBrewHelper,
      EventQueueService,
    ].map((provide) => ({ provide, useValue: {} }));
    TestBed.configureTestingModule({
      providers: [
        ...stubs,
        { provide: UIAlert, useValue: { showMessage } },
        { provide: UIPreparationStorage, useValue: { update } },
      ],
    });
    component = TestBed.runInInjectionContext(
      () => new BrewBrewingPreparationDeviceComponent(),
    );
    component.data = new Brew();
    component.data.preparationDeviceBrew.params = { stopAtWeightP1: 36 };
    component.preparation = new Preparation();
  });

  for (const { name, change } of changes) {
    it(`stores ${name} without a message`, async () => {
      await change(component);

      expect(update).toHaveBeenCalledOnceWith(component.preparation);
      expect(
        component.preparation.connectedPreparationDevice.customParams,
      ).not.toEqual({});
      expect(showMessage).not.toHaveBeenCalled();
    });

    it(`reports ${name} that could not be stored`, async () => {
      update.and.resolveTo(false);

      await change(component);

      expect(showMessage).toHaveBeenCalledOnceWith(
        'STORAGE_SAVE_FAILED',
        undefined,
        undefined,
        true,
      );
    });
  }
});
