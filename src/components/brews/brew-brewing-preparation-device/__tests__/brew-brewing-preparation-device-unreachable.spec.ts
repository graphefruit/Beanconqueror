import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { Brew } from '../../../../classes/brew/brew';
import { PreparationDeviceBrew } from '../../../../classes/brew/preparationDeviceBrew';
import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import {
  SanremoYOUDevice,
  SanremoYOUParams,
} from '../../../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { SanremoYOUMode } from '../../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { LocalNetworkAccess } from '../../../../services/local-network-access.service';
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
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { SanremoMachines } from '../../../../stores/sanremo/sanremo-machines.service';
import { SanremoProfileStore } from '../../../../stores/sanremo/sanremo-profile.store';
import { BrewBrewingComponent } from '../../brew-brewing/brew-brewing.component';
import { BrewBrewingPreparationDeviceComponent } from '../brew-brewing-preparation-device.component';

/**
 * A Sanremo YOU that does not answer leaves its group in the brew form: it
 * says the machine is not reachable and shows the stop the brew starts with.
 */
describe('BrewBrewingPreparationDeviceComponent - unreachable Sanremo YOU', () => {
  let fixture: ComponentFixture<BrewBrewingPreparationDeviceComponent>;
  let params: SanremoYOUParams;
  let settings: { brew_by_weight_webhook?: { active: boolean; url: string } };
  let allowedOrTold: jasmine.Spy;
  let answer: { resolve: () => void; reject: () => void } | undefined;

  beforeEach(async () => {
    settings = {};
    allowedOrTold = jasmine.createSpy('allowedOrTold').and.resolveTo(true);
    const resolved = (name: string) => jasmine.createSpy(name).and.resolveTo();
    const sanremo = Object.assign(Object.create(SanremoYOUDevice.prototype), {
      deviceConnected: () =>
        new Promise<void>((resolve, reject) => {
          answer = { resolve, reject };
        }),
      disconnectSocket: () => undefined,
      isTurnedOff: () => false,
      isYoumodDetected: () => false,
    }) as SanremoYOUDevice;

    await TestBed.configureTestingModule({
      imports: [BrewBrewingPreparationDeviceComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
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
        { provide: LocalNetworkAccess, useValue: { allowedOrTold } },
        { provide: UIHelper, useValue: {} },
        { provide: UIBeanStorage, useValue: {} },
        { provide: UIToast, useValue: {} },
        {
          provide: UISettingsStorage,
          useValue: { getSettings: () => settings },
        },
        { provide: UIPreparationStorage, useValue: {} },
        { provide: ModalController, useValue: {} },
        { provide: UIBrewHelper, useValue: {} },
        { provide: EventQueueService, useValue: {} },
        {
          provide: SanremoMachines,
          useValue: {
            hold: (device: SanremoYOUDevice) => ({
              device,
              release: () => undefined,
            }),
          },
        },
        { provide: SanremoProfileStore, useValue: { slots: () => [] } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(BrewBrewingPreparationDeviceComponent);
    const component = fixture.componentInstance;
    component.brewComponent = {} as BrewBrewingComponent;

    const preparation = {
      config: { uuid: 'espresso' },
      connectedPreparationDevice: {
        type: PreparationDeviceType.SANREMO_YOU,
        url: 'http://10.0.0.2',
        customParams: {},
      },
    } as unknown as Preparation;
    const deviceBrew = new PreparationDeviceBrew();
    deviceBrew.type = PreparationDeviceType.SANREMO_YOU;
    params = Object.assign(new SanremoYOUParams(), {
      selectedMode: SanremoYOUMode.PROFILE_P1_CONTROLLING,
      stopAtWeight: 36.5,
    });
    deviceBrew.params = params;
    component.data = {
      getPreparation: () => preparation,
      preparationDeviceBrew: deviceBrew,
    } as unknown as Brew;
    fixture.detectChanges();
  });

  function group(): HTMLElement | null {
    return (fixture.nativeElement as HTMLElement).querySelector(
      'section.sanremo-group',
    );
  }

  /** Connects, and the machine answers or not. */
  async function connect(_answers: boolean): Promise<void> {
    answer = undefined;
    const connecting = fixture.componentInstance.instancePreparationDevice();
    while (!answer) {
      await new Promise((resolve) => setTimeout(resolve));
    }
    fixture.detectChanges();
    // While the machine is checked, the form tells nothing about it.
    expect(group()).withContext('while checking').toBeNull();
    if (_answers) {
      answer.resolve();
    } else {
      answer.reject();
    }
    await connecting;
    fixture.detectChanges();
  }

  it('says the machine is not reachable and shows the stop of the brew', async () => {
    await connect(false);

    const text = group()?.textContent ?? '';
    expect(group().getAttribute('aria-labelledby')).toBe('sanremo-group-title');
    expect(text).toContain('SANREMO_BREW.GROUP');
    expect(text).toContain('SANREMO_MACHINE_AWAY_TITLE');
    expect(text).toContain('SANREMO_MACHINE_AWAY_CHECK');
    expect(text).toContain(
      'PREPARATION_DEVICE.TYPE_SANREMO_YOU.STOP_AT_WEIGHT',
    );
    expect(text).toContain('36.5 g');
    // Nothing to choose while the machine cannot be reached.
    expect(group().querySelector('ion-radio-group')).toBeNull();
  });

  it('shows no stop when the brew only records', async () => {
    params.selectedMode = SanremoYOUMode.LISTENING;
    params.stopAtWeight = 0;
    await connect(false);

    expect(group()?.textContent).toContain('SANREMO_MACHINE_AWAY_TITLE');
    expect(group()?.textContent).not.toContain(
      'PREPARATION_DEVICE.TYPE_SANREMO_YOU.STOP_AT_WEIGHT',
    );
  });

  it('shows the group to choose in once the machine answers', async () => {
    await connect(true);

    expect(group()?.querySelector('ion-radio-group')).not.toBeNull();
    expect(group()?.textContent).not.toContain('SANREMO_MACHINE_AWAY_TITLE');
  });

  function webhookQuestions(): number {
    return allowedOrTold.calls
      .allArgs()
      .filter(([url]) => url === 'http://plug/off').length;
  }

  it('connects nothing once the form was left during the question', async () => {
    let allow: (allowed: boolean) => void;
    allowedOrTold.and.returnValue(
      new Promise<boolean>((resolve) => (allow = resolve)),
    );
    answer = undefined;
    const connecting = fixture.componentInstance.instancePreparationDevice();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.componentInstance.ngOnDestroy();
    allow(true);
    await connecting;

    expect(answer).toBeUndefined();
  });

  it('tells one refusal, and asks nothing about the webhook during a shot', async () => {
    settings.brew_by_weight_webhook = { active: true, url: 'http://plug/off' };
    allowedOrTold.and.resolveTo(false);
    await fixture.componentInstance.instancePreparationDevice();
    expect(webhookQuestions()).toBe(0);

    allowedOrTold.and.resolveTo(true);
    fixture.componentInstance.brewComponent = {
      timer: { isTimerRunning: () => true },
    } as unknown as BrewBrewingComponent;
    await connect(false);
    expect(webhookQuestions()).toBe(0);
  });

  it('asks no machine the phone keeps the app away from', async () => {
    allowedOrTold.and.resolveTo(false);
    answer = undefined;
    await fixture.componentInstance.instancePreparationDevice();

    expect(allowedOrTold).toHaveBeenCalledOnceWith(
      'http://10.0.0.2',
      'unasked',
    );
    expect(answer).toBeUndefined();
    expect(fixture.componentInstance.machine().connected).toBeFalse();
  });

  it('asks for the webhook with the form, once, and not when editing', async () => {
    settings.brew_by_weight_webhook = { active: true, url: 'http://plug/off' };
    fixture.componentInstance.isEdit = true;
    await connect(false);
    expect(webhookQuestions()).toBe(0);

    fixture.componentInstance.isEdit = false;
    await connect(false);
    await connect(false);
    expect(webhookQuestions()).toBe(1);
  });

  it('needs no webhook while a machine stops the shot', async () => {
    settings.brew_by_weight_webhook = { active: true, url: 'http://plug/off' };
    await connect(true);

    expect(webhookQuestions()).toBe(0);
  });
});
