import { TestBed } from '@angular/core/testing';

import { AlertController, ModalController, Platform } from '@ionic/angular';

import { Brew } from '../../../../classes/brew/brew';
import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { SCALE_TIMER_COMMAND } from '../../../../classes/devices';
import { Settings } from '../../../../classes/settings/settings';
import { BrewTrackingService } from '../../../../services/brewTracking/brew-tracking.service';
import { CoffeeBluetoothDevicesService } from '../../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBrewHelper } from '../../../../services/uiBrewHelper';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { UIHelper } from '../../../../services/uiHelper';
import { UIImage } from '../../../../services/uiImage';
import { UILog } from '../../../../services/uiLog';
import { UIPreparationHelper } from '../../../../services/uiPreparationHelper';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { UIToast } from '../../../../services/uiToast';
import { VisualizerService } from '../../../../services/visualizerService/visualizer-service.service';
import { SettingsPopoverBluetoothActionsComponent } from '../../../settings/settings-popover-bluetooth-actions/settings-popover-bluetooth-actions.component';
import { BrewEditComponent } from '../brew-edit.component';

/** What the edit form does around saving: bar, keyboard, screen, scale, leaving. */
describe('BrewEditComponent around saving', () => {
  let settings: Settings;
  let modalController: { dismiss: jasmine.Spy; create: jasmine.Spy };
  let uiAlert: { showConfirm: jasmine.Spy; showMessage: jasmine.Spy };
  let uiHelper: {
    deviceKeepAwake: jasmine.Spy;
    deviceAllowSleepAgain: jasmine.Spy;
  };
  let uiImage: {
    deleteAddedPhotos: jasmine.Spy;
    deleteRemovedPhotos: jasmine.Spy;
  };
  let scale: { setTimer: jasmine.Spy } | null;
  let component: BrewEditComponent;
  let timerRunning: boolean;
  let pauseTimer: jasmine.Spy;
  let brewBrewing: Record<string, unknown>;

  beforeEach(() => {
    settings = new Settings();
    scale = null;
    timerRunning = false;
    modalController = jasmine.createSpyObj('ModalController', [
      'dismiss',
      'create',
    ]);
    uiAlert = jasmine.createSpyObj('UIAlert', ['showConfirm', 'showMessage']);
    uiHelper = jasmine.createSpyObj('UIHelper', [
      'deviceKeepAwake',
      'deviceAllowSleepAgain',
    ]);
    uiImage = jasmine.createSpyObj('UIImage', {
      deleteAddedPhotos: Promise.resolve(),
      deleteRemovedPhotos: Promise.resolve(),
    });
    const stub = (token: unknown, value: unknown = {}) => ({
      provide: token,
      useValue: value,
    });
    TestBed.configureTestingModule({
      providers: [
        stub(UISettingsStorage, { getSettings: () => settings }),
        stub(ModalController, modalController),
        stub(UIAlert, uiAlert),
        stub(UIHelper, uiHelper),
        stub(UIImage, uiImage),
        stub(CoffeeBluetoothDevicesService, { getScale: () => scale }),
        stub(UIBrewStorage, {
          update: jasmine.createSpy('update').and.resolveTo(true),
        }),
        stub(UIFileHelper, { deleteInternalFile: () => Promise.resolve() }),
        stub(UIPreparationHelper, {
          doMachineSpecificSyncs: () => Promise.resolve(),
        }),
        stub(VisualizerService, {
          uploadToVisualizer: jasmine.createSpy('uploadToVisualizer'),
        }),
        stub(BrewTrackingService, { trackBrew: () => undefined }),
        stub(UIToast, { showInfoToast: () => undefined }),
        stub(UIAnalytics, { trackEvent: () => undefined }),
        stub(Platform, {
          backButton: {
            subscribeWithPriority: () => ({ unsubscribe: () => undefined }),
          },
        }),
        ...[AlertController, UIBrewHelper, UILog].map((token) => stub(token)),
      ],
    });
    component = TestBed.runInInjectionContext(() => new BrewEditComponent());
    pauseTimer = jasmine.createSpy('pauseTimer').and.callFake(() => {
      timerRunning = false;
    });
    brewBrewing = {
      barPressed: jasmine.createSpy('barPressed'),
      customCreationDate: new Date(1700000000 * 1000).toISOString(),
      brewBrewingGraphEl: { flow_profile_raw: new BrewFlow() },
      timer: { isTimerRunning: () => timerRunning, pauseTimer },
      saveFlowProfile: () => Promise.resolve(''),
    };
    component.brewBrewing = brewBrewing as never;
    component.data = new Brew();
    component.data.config.unix_timestamp = 1700000000;
    spyOn(component.data, 'getPreparation').and.returnValue({} as never);
  });

  function press(_action: string): void {
    (component as unknown as { barPressed: (_a: string) => void }).barPressed(
      _action,
    );
  }

  it('saves from the bar and hands every other action to the form', async () => {
    const storage = TestBed.inject(UIBrewStorage) as unknown as {
      update: jasmine.Spy;
    };

    press('start');
    expect(brewBrewing.barPressed).toHaveBeenCalledOnceWith('start');

    press('save');
    await new Promise((_resolve) => setTimeout(_resolve));
    expect(storage.update).toHaveBeenCalledOnceWith(component.data);
    expect(brewBrewing.barPressed).toHaveBeenCalledTimes(1);
  });

  it('hides the footer while the keyboard is shown', () => {
    component.hideFooter();
    expect(component.showFooter()).toBeFalse();

    component.showFooterAgain();
    expect(component.showFooter()).toBeTrue();
  });

  it('keeps the screen awake while editing when the setting asks for it', () => {
    settings.wake_lock = true;

    component.ionViewDidEnter();
    component.ionViewWillLeave();

    expect(uiHelper.deviceKeepAwake).toHaveBeenCalledTimes(1);
    expect(uiHelper.deviceAllowSleepAgain).toHaveBeenCalledTimes(1);
  });

  it('leaves the screen alone without the setting', () => {
    settings.wake_lock = false;

    component.ionViewDidEnter();
    component.ionViewWillLeave();

    expect(uiHelper.deviceKeepAwake).not.toHaveBeenCalled();
    expect(uiHelper.deviceAllowSleepAgain).not.toHaveBeenCalled();
  });

  it('stops the timer of a connected scale when leaving', () => {
    scale = { setTimer: jasmine.createSpy('setTimer') };

    component.dismiss();

    expect(scale.setTimer).toHaveBeenCalledOnceWith(SCALE_TIMER_COMMAND.STOP);
    expect(modalController.dismiss).toHaveBeenCalledOnceWith(
      { dismissed: true },
      undefined,
      BrewEditComponent.COMPONENT_ID,
    );
  });

  it('closes without asking when nothing changed', async () => {
    component.brewLoaded();

    await component.confirmDismiss();

    expect(uiAlert.showConfirm).not.toHaveBeenCalled();
    expect(modalController.dismiss).toHaveBeenCalledTimes(1);
    expect(uiImage.deleteAddedPhotos).toHaveBeenCalledOnceWith(component.data);
  });

  it('asks before leaving when something was typed while the form filled itself in', async () => {
    component.noteInput();
    component.brewLoaded();
    uiAlert.showConfirm.and.resolveTo('NO');

    await component.confirmDismiss();

    expect(uiAlert.showConfirm).toHaveBeenCalledTimes(1);
    expect(modalController.dismiss).not.toHaveBeenCalled();
    expect(uiImage.deleteAddedPhotos).not.toHaveBeenCalled();
  });

  it('asks before leaving while the timer runs', async () => {
    component.brewLoaded();
    timerRunning = true;
    uiAlert.showConfirm.and.resolveTo('YES');

    await component.confirmDismiss();

    expect(uiAlert.showConfirm).toHaveBeenCalledTimes(1);
    expect(modalController.dismiss).toHaveBeenCalledTimes(1);
  });

  it('is not left while it saves, but again once that failed', async () => {
    const storage = TestBed.inject(UIBrewStorage) as unknown as {
      update: jasmine.Spy;
    };
    let stored: (_saved: boolean) => void = () => undefined;
    storage.update.and.returnValue(
      new Promise<boolean>((resolve) => (stored = resolve)),
    );
    component.brewLoaded();

    const saving = component.updateBrew();
    await component.confirmDismiss();
    expect(uiImage.deleteAddedPhotos).not.toHaveBeenCalled();
    expect(modalController.dismiss).not.toHaveBeenCalled();

    stored(false);
    await saving;
    await component.confirmDismiss();
    expect(uiImage.deleteAddedPhotos).toHaveBeenCalledTimes(1);
    expect(modalController.dismiss).toHaveBeenCalledTimes(1);
  });

  it('can be saved again after an error', async () => {
    const storage = TestBed.inject(UIBrewStorage) as unknown as {
      update: jasmine.Spy;
    };
    storage.update.and.rejectWith(new Error('storage closed'));
    await expectAsync(component.updateBrew()).toBeRejected();

    storage.update.and.resolveTo(true);
    await component.updateBrew();

    expect(modalController.dismiss).toHaveBeenCalledTimes(1);
  });

  it('pauses a running timer before saving and stores the changed date', async () => {
    timerRunning = true;
    brewBrewing.customCreationDate = new Date(1700003600 * 1000).toISOString();

    await component.updateBrew();

    expect(pauseTimer).toHaveBeenCalledOnceWith('click');
    expect(component.data.config.unix_timestamp).toBe(1700003600);
  });

  it('uploads a brew with a graph to the visualizer when automatic upload is on', async () => {
    settings.visualizer_active = true;
    settings.visualizer_upload_automatic = true;
    component.data.flow_profile = 'brews/brew-1_flow_profile.json';
    const visualizer = TestBed.inject(VisualizerService) as unknown as {
      uploadToVisualizer: jasmine.Spy;
    };

    await component.updateBrew();

    expect(visualizer.uploadToVisualizer).toHaveBeenCalledOnceWith(
      component.data,
    );
  });

  it('uploads nothing for a brew without a graph', async () => {
    settings.visualizer_active = true;
    settings.visualizer_upload_automatic = true;
    component.data.flow_profile = '';
    const visualizer = TestBed.inject(VisualizerService) as unknown as {
      uploadToVisualizer: jasmine.Spy;
    };

    await component.updateBrew();

    expect(visualizer.uploadToVisualizer).not.toHaveBeenCalled();
  });

  it('opens the device actions as a half sheet and waits until it closes', async () => {
    const popover = jasmine.createSpyObj('HTMLIonModalElement', {
      present: Promise.resolve(),
      onWillDismiss: Promise.resolve({}),
    });
    modalController.create.and.resolveTo(popover);

    await component.popoverActionsBrew();

    expect(modalController.create).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({
        component: SettingsPopoverBluetoothActionsComponent,
        id: SettingsPopoverBluetoothActionsComponent.COMPONENT_ID,
        initialBreakpoint: 0.5,
        handleBehavior: 'none',
      }),
    );
    expect(popover.present).toHaveBeenCalledBefore(popover.onWillDismiss);
  });
});
