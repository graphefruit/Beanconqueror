import { ProviderToken } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { Brew } from '../../../../classes/brew/brew';
import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { SCALE_TIMER_COMMAND } from '../../../../classes/devices';
import { Settings } from '../../../../classes/settings/settings';
import { BrewTrackingService } from '../../../../services/brewTracking/brew-tracking.service';
import { CoffeeBluetoothDevicesService } from '../../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { UIHelper } from '../../../../services/uiHelper';
import { UIImage } from '../../../../services/uiImage';
import { UILog } from '../../../../services/uiLog';
import { UIPreparationHelper } from '../../../../services/uiPreparationHelper';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { UIToast } from '../../../../services/uiToast';
import { VisualizerService } from '../../../../services/visualizerService/visualizer-service.service';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { SettingsPopoverBluetoothActionsComponent } from '../../../settings/settings-popover-bluetooth-actions/settings-popover-bluetooth-actions.component';
import { stub } from '../../brew-add/__tests__/brew-add-stubs';
import { BrewEditComponent } from '../brew-edit.component';
import { brewEditStubs } from './brew-edit-stubs';

/** What the edit form does around saving: bar, keyboard, screen, scale, leaving. */
describe('BrewEditComponent around saving', () => {
  let settings: Settings;
  let modalController: { dismiss: jasmine.Spy; create: jasmine.Spy };
  let uiAlert: {
    showConfirm: jasmine.Spy;
    showMessage: jasmine.Spy;
    showMessageWithDetails: jasmine.Spy;
    hideLoadingSpinner: jasmine.Spy;
    isLoadingSpinnerShown: jasmine.Spy;
  };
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
    uiAlert = jasmine.createSpyObj('UIAlert', [
      'showConfirm',
      'showMessage',
      'showMessageWithDetails',
      'hideLoadingSpinner',
      'isLoadingSpinnerShown',
    ]);
    uiHelper = jasmine.createSpyObj('UIHelper', [
      'deviceKeepAwake',
      'deviceAllowSleepAgain',
    ]);
    uiImage = jasmine.createSpyObj('UIImage', {
      deleteAddedPhotos: Promise.resolve(),
      deleteRemovedPhotos: Promise.resolve(),
    });
    TestBed.configureTestingModule({
      providers: [
        ...brewEditStubs(),
        stub(UISettingsStorage, { getSettings: () => settings }),
        stub(SettingsStore, { settings: () => settings }),
        stub(ModalController, modalController),
        stub(UIAlert, uiAlert),
        stub(UIHelper, uiHelper),
        stub(UIImage, uiImage),
        stub(CoffeeBluetoothDevicesService, { getScale: () => scale }),
        stub(UIBrewStorage, {
          getByUUID: (): undefined => undefined,
          update: jasmine.createSpy('update').and.resolveTo(true),
        }),
        stub(UIFileHelper, { deleteInternalFile: () => Promise.resolve() }),
        stub(
          UIPreparationHelper,
          jasmine.createSpyObj('UIPreparationHelper', {
            doMachineSpecificSyncs: Promise.resolve(),
          }),
        ),
        stub(
          VisualizerService,
          jasmine.createSpyObj('VisualizerService', {
            uploadToVisualizer: Promise.resolve(),
          }),
        ),
        stub(
          BrewTrackingService,
          jasmine.createSpyObj('BrewTrackingService', ['trackBrew']),
        ),
        stub(UIToast, jasmine.createSpyObj('UIToast', ['showInfoToast'])),
        stub(UIAnalytics, jasmine.createSpyObj('UIAnalytics', ['trackEvent'])),
        stub(UILog, jasmine.createSpyObj('UILog', ['log', 'error'])),
        stub(Platform, {
          backButton: {
            subscribeWithPriority: () => ({ unsubscribe: () => undefined }),
          },
        }),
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
    };
    component.brewBrewing = brewBrewing as never;
    component.data = new Brew();
    component.data.config.unix_timestamp = 1700000000;
    spyOn(component.data, 'getPreparation').and.returnValue({} as never);
  });

  /** A service of the form that a test reads or lets fail. */
  function service(token: ProviderToken<unknown>): Record<string, jasmine.Spy> {
    return TestBed.inject(token) as Record<string, jasmine.Spy>;
  }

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
    expect(storage.update).toHaveBeenCalledTimes(1);
    expect(storage.update.calls.mostRecent().args[0]).toBe(component.data);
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

  it('says that an error kept the brew from being stored, stays open and can be saved again', async () => {
    const { update } = service(UIBrewStorage);
    const error = new Error('storage closed');
    update.and.rejectWith(error);
    component.data.note = 'Sweet';

    await component.updateBrew();

    expect(uiAlert.showMessageWithDetails).toHaveBeenCalledOnceWith(
      'BREW_NOT_SAVED',
      error,
    );
    expect(modalController.dismiss).not.toHaveBeenCalled();
    expect(service(UIToast).showInfoToast).not.toHaveBeenCalled();
    expect(component.data.note).toBe('Sweet');

    update.and.resolveTo(true);
    await component.updateBrew();

    expect(uiAlert.showMessageWithDetails).toHaveBeenCalledTimes(1);
    expect(modalController.dismiss).toHaveBeenCalledTimes(1);
  });

  describe('a step that fails after the brew was stored', () => {
    /** `later`: the step is asynchronous, so it rejects. */
    const steps: {
      name: string;
      ran: () => jasmine.Spy;
      later?: boolean;
    }[] = [
      {
        name: 'the photos removed in the form',
        ran: () => service(UIImage).deleteRemovedPhotos,
        later: true,
      },
      {
        name: 'the note to the machine',
        ran: () => service(UIPreparationHelper).doMachineSpecificSyncs,
        later: true,
      },
      {
        name: 'the upload to Visualizer',
        ran: () => service(VisualizerService).uploadToVisualizer,
        later: true,
      },
      {
        name: 'the brew of a scanned bean',
        ran: () => service(BrewTrackingService).trackBrew,
      },
      {
        name: 'the statistics of the brew',
        ran: () => service(UIAnalytics).trackEvent,
      },
    ];

    for (const { name, ran, later } of steps) {
      it(`leaves the brew saved and the form closed: ${name}`, async () => {
        settings.visualizer_active = true;
        settings.visualizer_upload_automatic = true;
        component.data.flow_profile = 'brews/brew-1_flow_profile.json';
        const failure = new Error('no connection');
        if (later) {
          ran().and.rejectWith(failure);
        } else {
          ran().and.throwError(failure);
        }

        await component.updateBrew();
        // A step nobody waits for reports a moment later.
        await new Promise((resolve) => setTimeout(resolve));

        expect(service(UIBrewStorage).update).toHaveBeenCalledTimes(1);
        expect(service(UIToast).showInfoToast).toHaveBeenCalledOnceWith(
          'TOAST_BREW_EDITED_SUCCESSFULLY',
        );
        expect(uiAlert.showMessage).not.toHaveBeenCalled();
        expect(uiAlert.showMessageWithDetails).not.toHaveBeenCalled();
        expect(modalController.dismiss).toHaveBeenCalledTimes(1);
        for (const step of steps) {
          expect(step.ran()).withContext(step.name).toHaveBeenCalled();
        }
        expect(service(UILog).error).toHaveBeenCalledOnceWith(
          jasmine.any(String),
          failure,
        );
      });
    }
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
