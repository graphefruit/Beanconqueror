import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { Subscription } from 'rxjs';

import en from '../../../../assets/i18n/en.json';
import { Brew, BrewInstanceHelper } from '../../../../classes/brew/brew';
import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { SanremoYOUDevice } from '../../../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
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
import {
  withLag,
  withParams,
} from '../../../../stores/preparations/machine-rules';
import { PreparationCommands } from '../../../../stores/preparations/preparation-commands';
import { SanremoMachines } from '../../../../stores/sanremo/sanremo-machines.service';
import { MemoryDatabase } from '../../../../test-utils/memory-database';
import { until } from '../../../../test-utils/settings-section-harness';
import { typeInto } from '../../../../test-utils/type-into';
import { BrewBrewingPreparationDeviceComponent } from '../brew-brewing-preparation-device.component';

/** By the number the machine reports, which starts with 1. */
const PROGRAMS = ['P1', 'P2', 'P3', 'M'];
/** What the machine has stored at first. */
const STORED = {
  stopAtWeightP1: 36,
  stopAtWeightP2: 40,
  residualLagTimeP1: 0.8,
};

/**
 * The barista mode keeps the weight typed for a program, and the lag a shot
 * taught it, with the machine of the method.
 */
describe('BrewBrewingPreparationDeviceComponent - storing the machine settings', () => {
  let db: MemoryDatabase;
  let fixture: ComponentFixture<BrewBrewingPreparationDeviceComponent>;
  let component: BrewBrewingPreparationDeviceComponent;
  let device: SanremoYOUDevice;
  let showMessage: jasmine.Spy;
  let cache: Subscription[];

  const method = () => db.entry<IPreparation>('PREPARATION', 'method');
  const settings = () =>
    method().connectedPreparationDevice.customParams as Record<string, unknown>;

  /** Types a weight for a program into its field and leaves it. */
  async function type(program: string, grams: string): Promise<void> {
    await typeInto(
      fixture.nativeElement as HTMLElement,
      `${program}: stop at weight in grams`,
      grams,
    );
    // The save goes on after the field was left.
    await new Promise((resolve) => setTimeout(resolve));
  }

  beforeEach(async () => {
    db = new MemoryDatabase();
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    const alert = {
      showMessage,
      showLoadingSpinner: () => Promise.resolve(),
      hideLoadingSpinner: () => Promise.resolve(),
    };
    TestBed.configureTestingModule({
      imports: [BrewBrewingPreparationDeviceComponent],
      providers: [
        ...db.providers(),
        ...[
          UIHelper,
          UIBeanStorage,
          UIBrewStorage,
          UIToast,
          ModalController,
          UIBrewHelper,
          EventQueueService,
        ].map((provide) => ({ provide, useValue: {} })),
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: UIAlert, useValue: alert },
        { provide: UISettingsStorage, useValue: { getSettings: () => ({}) } },
        {
          provide: UIPreparationHelper,
          useValue: { getConnectedDevice: () => device },
        },
        {
          provide: SanremoMachines,
          useValue: { hold: () => ({ device, release: () => undefined }) },
        },
      ],
    });
    // The storage tells of a failed save itself.
    (UIAlert.getInstance as jasmine.Spy).and.returnValue(alert);
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');

    const stored = new Preparation();
    stored.name = 'Espresso';
    stored.config.uuid = 'method';
    stored.style_type = PREPARATION_STYLE_TYPE.ESPRESSO;
    Object.assign(stored.connectedPreparationDevice, {
      type: PreparationDeviceType.SANREMO_YOU,
      url: 'http://sanremo.test',
      customParams: STORED,
    });
    db.values.set('PREPARATION', [JSON.parse(JSON.stringify(stored))]);
    const storage = TestBed.inject(UIPreparationStorage);
    spyOn(UIPreparationStorage, 'getInstance').and.returnValue(storage);
    await storage.initializeStorage();
    // As the app does at its start: a changed method leaves the cache of the brews.
    BrewInstanceHelper.setEntryAmountBackToZero();
    cache = BrewInstanceHelper.forgetOnChange({
      preparations: storage,
    } as unknown as Parameters<typeof BrewInstanceHelper.forgetOnChange>[0]);

    const data = new Brew();
    data.method_of_preparation = 'method';
    device = new SanremoYOUDevice(undefined, data.getPreparation());
    spyOn(device, 'deviceConnected').and.resolveTo(true);

    fixture = TestBed.createComponent(BrewBrewingPreparationDeviceComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('baristamode', true);
    fixture.componentRef.setInput('data', data);
    fixture.componentRef.setInput('brewComponent', {
      brewBrewingGraphEl: { sanremoYOUModeSelected: () => undefined },
    });
    await fixture.whenStable();
    await component.instancePreparationDevice();
    await fixture.whenStable();
  });

  afterEach(() => {
    cache.forEach((subscription) => subscription.unsubscribe());
    BrewInstanceHelper.setEntryAmountBackToZero();
  });

  PROGRAMS.forEach((program, i) => {
    it(`stores the weight typed for ${program} once its field is left, and nothing else`, async () => {
      const before = method();
      const writes = db.writes('PREPARATION');

      await type(program, '38.5');

      expect(settings()).toEqual({
        ...STORED,
        [`stopAtWeight${program}`]: 38.5,
      });
      const { config, connectedPreparationDevice } = method();
      expect(method()).toEqual({
        ...before,
        config,
        connectedPreparationDevice,
      });
      expect(db.writes('PREPARATION')).toBe(writes + 1);
      expect(showMessage).not.toHaveBeenCalled();
    });

    it(`stores the lag a shot taught ${program}, and the machine stops the next shot with it`, async () => {
      await component.setResidualLagTimeByProgram(i + 1, {
        used: device.getResidualLagTimeByProgram(i + 1),
        lag: 1.4,
      });

      expect(settings()).toEqual({
        ...STORED,
        [`residualLagTime${program}`]: 1.4,
      });
      expect(device.getResidualLagTimeByProgram(i + 1)).toBe(1.4);
      expect(showMessage).not.toHaveBeenCalled();
    });
  });

  it('stores 0 g for a field that is left empty, so the program stops at no weight', async () => {
    await type('P2', '');

    expect(settings().stopAtWeightP2).toBe(0);
  });

  for (const { name, change, changed } of [
    {
      name: 'the weight',
      change: () => type('P1', '38'),
      changed: { stopAtWeightP1: 38 },
    },
    {
      name: 'the learned lag',
      change: () =>
        component.setResidualLagTimeByProgram(1, { used: 0.8, lag: 0.85 }),
      changed: { residualLagTimeP1: 0.85 },
    },
  ]) {
    it(`stores only ${name}, so what the page of the machine stored since the start stays`, async () => {
      await TestBed.inject(PreparationCommands).saveConnectedDevice(
        'method',
        (connection) =>
          withParams(
            { ...connection, url: 'http://moved.test' },
            { stopAtWeightP2: 45 },
          ),
      );

      await change();

      expect(method().connectedPreparationDevice).toEqual(
        jasmine.objectContaining({
          url: 'http://moved.test',
          customParams: { ...STORED, stopAtWeightP2: 45, ...changed },
        }),
      );
    });
  }

  it('keeps a lag set on the page of the machine while the shot ran with another one, and goes on with it', async () => {
    await TestBed.inject(PreparationCommands).saveConnectedDevice(
      'method',
      (connection) =>
        withLag(connection, 'residualLagTimeP1', 0.9, 1_700_000_000),
    );

    await component.setResidualLagTimeByProgram(1, { used: 0.8, lag: 0.85 });

    expect(settings()).toEqual({
      ...STORED,
      residualLagTimeP1: 0.9,
      residualLagTimeP1SetAt: 1_700_000_000,
    });
    expect(device.getResidualLagTimeByProgram(1)).toBe(0.9);
  });

  for (const { name, change } of [
    { name: 'a weight', change: () => type('P1', '38') },
    {
      name: 'a learned lag',
      change: () =>
        component.setResidualLagTimeByProgram(2, { used: 0.9, lag: 1.4 }),
    },
  ]) {
    it(`tells once that ${name} could not be stored`, async () => {
      db.failingWrites.add('PREPARATION');

      await change();
      await until(() => showMessage.calls.any());
      // Another message would follow once the failed save is over.
      await new Promise((resolve) => setTimeout(resolve));

      expect(showMessage).toHaveBeenCalledOnceWith(
        'STORAGE_SAVE_FAILED',
        undefined,
        undefined,
        true,
      );
      expect(settings()).toEqual(STORED);
    });
  }
});
