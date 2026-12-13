import { TestBed } from '@angular/core/testing';

import { AlertController, ModalController, Platform } from '@ionic/angular';

import { Brew } from '../../../../classes/brew/brew';
import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { SCALE_TIMER_COMMAND } from '../../../../classes/devices';
import { Settings } from '../../../../classes/settings/settings';
import type { BrewBarAction } from '../../../../components/ui/brew-bar/brew-bar.component';
import { BrewTrackingService } from '../../../../services/brewTracking/brew-tracking.service';
import { CoffeeBluetoothDevicesService } from '../../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBrewHelper } from '../../../../services/uiBrewHelper';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { UIHelper } from '../../../../services/uiHelper';
import { UIImage } from '../../../../services/uiImage';
import { UIPreparationHelper } from '../../../../services/uiPreparationHelper';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { UIToast } from '../../../../services/uiToast';
import { VisualizerService } from '../../../../services/visualizerService/visualizer-service.service';
import { SettingsPopoverBluetoothActionsComponent } from '../../../settings/settings-popover-bluetooth-actions/settings-popover-bluetooth-actions.component';
import { BrewEditComponent } from '../brew-edit.component';

interface BarOwner {
  barPressed(_action: BrewBarAction): void;
}

/** What the edit form does around saving: bar, keyboard, screen, leaving. */
describe('BrewEditComponent actions', () => {
  let settings: Settings;
  let modalController: { dismiss: jasmine.Spy; create: jasmine.Spy };
  let uiHelper: {
    deviceKeepAwake: jasmine.Spy;
    deviceAllowSleepAgain: jasmine.Spy;
  };
  let showConfirm: jasmine.Spy;
  let scale: { setTimer: jasmine.Spy } | null;
  let uiBrewStorage: { update: jasmine.Spy };
  let visualizer: { uploadToVisualizer: jasmine.Spy };
  let timerRunning: boolean;
  let brewBrewing: {
    timer: { isTimerRunning: () => boolean; pauseTimer: jasmine.Spy };
    brewBrewingGraphEl: { flow_profile_raw: BrewFlow };
    customCreationDate: string;
    barPressed: jasmine.Spy;
    saveFlowProfile: jasmine.Spy;
  };

  function create(): BrewEditComponent {
    const component = TestBed.runInInjectionContext(
      () => new BrewEditComponent(),
    );
    const stored = new Brew();
    stored.config.uuid = 'brew-1';
    stored.config.unix_timestamp = 1700000000;
    component.brew = stored;
    component.ngOnInit();
    spyOn(component.data, 'getPreparation').and.returnValue({} as never);
    component.brewBrewing = brewBrewing as never;
    return component;
  }

  beforeEach(() => {
    settings = new Settings();
    timerRunning = false;
    scale = null;
    showConfirm = jasmine.createSpy('showConfirm').and.resolveTo('NO');
    modalController = {
      dismiss: jasmine.createSpy('dismiss'),
      create: jasmine.createSpy('create'),
    };
    uiHelper = {
      deviceKeepAwake: jasmine.createSpy('deviceKeepAwake'),
      deviceAllowSleepAgain: jasmine.createSpy('deviceAllowSleepAgain'),
    };
    uiBrewStorage = { update: jasmine.createSpy('update').and.resolveTo(true) };
    visualizer = {
      uploadToVisualizer: jasmine.createSpy('uploadToVisualizer'),
    };
    brewBrewing = {
      timer: {
        isTimerRunning: () => timerRunning,
        pauseTimer: jasmine.createSpy('pauseTimer').and.callFake(() => {
          timerRunning = false;
        }),
      },
      brewBrewingGraphEl: { flow_profile_raw: new BrewFlow() },
      customCreationDate: new Date(1700000000 * 1000).toISOString(),
      barPressed: jasmine.createSpy('barPressed'),
      saveFlowProfile: jasmine.createSpy('saveFlowProfile'),
    };
    const stub = (token: unknown, value: unknown = {}) => ({
      provide: token,
      useValue: value,
    });
    TestBed.configureTestingModule({
      providers: [
        stub(UISettingsStorage, { getSettings: () => settings }),
        stub(ModalController, modalController),
        stub(UIHelper, uiHelper),
        stub(UIAlert, { showConfirm, showMessage: () => Promise.resolve() }),
        stub(Platform, {
          backButton: {
            subscribeWithPriority: () => ({ unsubscribe: () => undefined }),
          },
        }),
        stub(CoffeeBluetoothDevicesService, { getScale: () => scale }),
        stub(UIBrewStorage, uiBrewStorage),
        stub(VisualizerService, visualizer),
        stub(UIAnalytics, { trackEvent: () => undefined }),
        stub(UIToast, { showInfoToast: () => undefined }),
        stub(BrewTrackingService, { trackBrew: () => undefined }),
        stub(UIPreparationHelper, {
          doMachineSpecificSyncs: () => Promise.resolve(),
        }),
        stub(UIImage, {
          deleteRemovedPhotos: () => Promise.resolve(),
          deleteAddedPhotos: () => Promise.resolve(),
        }),
        ...[AlertController, UIBrewHelper, UIFileHelper].map((token) =>
          stub(token),
        ),
      ],
    });
  });

  it('saves the brew from the bar and leaves the other bar actions to the form', () => {
    const component = create();
    const press = (_action: BrewBarAction) =>
      (component as unknown as BarOwner).barPressed(_action);
    const saved = spyOn(component, 'updateBrew').and.resolveTo();

    press('save');
    press('start');

    expect(saved).toHaveBeenCalledTimes(1);
    expect(brewBrewing.barPressed).toHaveBeenCalledOnceWith('start');
  });

  it('hides the footer while the keyboard is shown', () => {
    const component = create();

    component.hideFooter();
    expect(component.showFooter()).toBeFalse();

    component.showFooterAgain();
    expect(component.showFooter()).toBeTrue();
  });

  it('keeps the screen awake while editing when the setting asks for it', () => {
    settings.wake_lock = true;
    const component = create();

    component.ionViewDidEnter();
    component.ionViewWillLeave();

    expect(uiHelper.deviceKeepAwake).toHaveBeenCalledTimes(1);
    expect(uiHelper.deviceAllowSleepAgain).toHaveBeenCalledTimes(1);
  });

  it('leaves the screen alone without the setting', () => {
    settings.wake_lock = false;
    const component = create();

    component.ionViewDidEnter();
    component.ionViewWillLeave();

    expect(uiHelper.deviceKeepAwake).not.toHaveBeenCalled();
    expect(uiHelper.deviceAllowSleepAgain).not.toHaveBeenCalled();
  });

  it('closes without asking when nothing was changed', async () => {
    const component = create();
    component.brewLoaded();

    await component.confirmDismiss();

    expect(showConfirm).not.toHaveBeenCalled();
    expect(modalController.dismiss).toHaveBeenCalledOnceWith(
      { dismissed: true },
      undefined,
      BrewEditComponent.COMPONENT_ID,
    );
  });

  it('asks before closing when a value was changed', async () => {
    const component = create();
    component.brewLoaded();
    component.data.note = 'Sweeter';

    await component.confirmDismiss();

    expect(showConfirm).toHaveBeenCalledTimes(1);
    expect(modalController.dismiss).not.toHaveBeenCalled();
  });

  it('asks before closing when the user typed while the form filled in', async () => {
    const component = create();
    component.noteInput();
    component.brewLoaded();

    await component.confirmDismiss();

    expect(showConfirm).toHaveBeenCalledTimes(1);
  });

  it('asks before closing while the timer runs', async () => {
    const component = create();
    component.brewLoaded();
    timerRunning = true;

    await component.confirmDismiss();

    expect(showConfirm).toHaveBeenCalledTimes(1);
  });

  it('stops the timer of a connected scale when it closes', () => {
    scale = { setTimer: jasmine.createSpy('setTimer') };
    const component = create();

    component.dismiss();

    expect(scale.setTimer).toHaveBeenCalledOnceWith(SCALE_TIMER_COMMAND.STOP);
  });

  it('pauses a running timer before it saves', async () => {
    timerRunning = true;
    const component = create();

    await component.updateBrew();

    expect(brewBrewing.timer.pauseTimer).toHaveBeenCalledOnceWith('click');
    expect(uiBrewStorage.update).toHaveBeenCalledTimes(1);
  });

  it('stores a changed creation date', async () => {
    const component = create();
    brewBrewing.customCreationDate = new Date(1700003600 * 1000).toISOString();

    await component.updateBrew();

    expect(component.data.config.unix_timestamp).toBe(1700003600);
  });

  it('uploads a brew with its graph to Visualizer when automatic upload is on', async () => {
    settings.visualizer_active = true;
    settings.visualizer_upload_automatic = true;
    const component = create();
    component.data.flow_profile = 'brews/brew-1_flow_profile.json';

    await component.updateBrew();

    expect(visualizer.uploadToVisualizer).toHaveBeenCalledOnceWith(
      component.data,
    );
  });

  it('uploads no brew without a graph to Visualizer', async () => {
    settings.visualizer_active = true;
    settings.visualizer_upload_automatic = true;
    const component = create();
    component.data.flow_profile = '';

    await component.updateBrew();

    expect(visualizer.uploadToVisualizer).not.toHaveBeenCalled();
  });

  it('opens the device actions as a sheet and waits until it closes', async () => {
    const popover = {
      present: jasmine.createSpy('present').and.resolveTo(),
      onWillDismiss: jasmine.createSpy('onWillDismiss').and.resolveTo({}),
    };
    modalController.create.and.resolveTo(popover);
    const component = create();

    await component.popoverActionsBrew();

    expect(modalController.create).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({
        component: SettingsPopoverBluetoothActionsComponent,
        id: SettingsPopoverBluetoothActionsComponent.COMPONENT_ID,
      }),
    );
    expect(popover.present).toHaveBeenCalled();
    expect(popover.onWillDismiss).toHaveBeenCalled();
  });
});
