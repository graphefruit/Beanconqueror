import { Brew } from '../../../../classes/brew/brew';
import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { SCALE_TIMER_COMMAND } from '../../../../classes/devices';
import { SettingsPopoverBluetoothActionsComponent } from '../../../settings/settings-popover-bluetooth-actions/settings-popover-bluetooth-actions.component';
import { BrewEditComponent } from '../brew-edit.component';

type Spies = Record<string, jasmine.Spy>;

describe('BrewEditComponent around saving', () => {
  const STORED_UNIX = 1700000000;
  let component: BrewEditComponent;
  let parts: Record<string, Spies>;
  let brewBrewing: {
    barPressed: jasmine.Spy;
    saveFlowProfile: jasmine.Spy;
    brewBrewingGraphEl: { flow_profile_raw: BrewFlow };
    customCreationDate: string;
    timer: { isTimerRunning: () => boolean; pauseTimer: jasmine.Spy };
  };
  let timerRunning: boolean;

  beforeEach(() => {
    timerRunning = false;
    const stored = new Brew();
    stored.config.uuid = 'brew-1';
    stored.config.unix_timestamp = STORED_UNIX;
    stored.flow_profile = 'brews/brew-1_flow_profile.json';
    brewBrewing = {
      barPressed: jasmine.createSpy('barPressed'),
      saveFlowProfile: jasmine.createSpy('saveFlowProfile'),
      brewBrewingGraphEl: { flow_profile_raw: new BrewFlow() },
      customCreationDate: new Date(STORED_UNIX * 1000).toISOString(),
      timer: {
        isTimerRunning: () => timerRunning,
        pauseTimer: jasmine.createSpy('pauseTimer').and.callFake(() => {
          timerRunning = false;
        }),
      },
    };
    parts = {
      uiHelper: jasmine.createSpyObj('UIHelper', [
        'deviceKeepAwake',
        'deviceAllowSleepAgain',
      ]),
      uiBrewStorage: jasmine.createSpyObj('UIBrewStorage', {
        update: Promise.resolve(true),
      }),
      uiImage: jasmine.createSpyObj('UIImage', {
        deleteRemovedPhotos: Promise.resolve(),
      }),
      uiFileHelper: jasmine.createSpyObj('UIFileHelper', {
        deleteInternalFile: Promise.resolve(),
      }),
      uiPreparationHelper: jasmine.createSpyObj('UIPreparationHelper', {
        doMachineSpecificSyncs: Promise.resolve(),
      }),
      brewTracking: jasmine.createSpyObj('BrewTrackingService', ['trackBrew']),
      uiToast: jasmine.createSpyObj('UIToast', ['showInfoToast']),
      uiAnalytics: jasmine.createSpyObj('UIAnalytics', ['trackEvent']),
      uiAlert: jasmine.createSpyObj('UIAlert', {
        showMessage: Promise.resolve(),
      }),
      bleManager: jasmine.createSpyObj('CoffeeBluetoothDevicesService', {
        getScale: null,
      }),
      modalController: jasmine.createSpyObj('ModalController', [
        'dismiss',
        'create',
      ]),
      visualizerService: jasmine.createSpyObj('VisualizerService', [
        'uploadToVisualizer',
      ]),
    };
    component = Object.assign(Object.create(BrewEditComponent.prototype), {
      brew: stored,
      data: new Brew(),
      settings: { wake_lock: false, visualizer_active: false },
      brewBrewing,
      ...parts,
    }) as BrewEditComponent;
    component.ngOnInit();
    spyOn(component.data, 'getPreparation').and.returnValue({} as never);
  });

  it('keeps the screen awake while the form shows, when the person wants it', () => {
    component.ionViewDidEnter();
    component.ionViewWillLeave();
    expect(parts.uiHelper.deviceKeepAwake).not.toHaveBeenCalled();

    component.settings.wake_lock = true;
    component.ionViewDidEnter();
    component.ionViewWillLeave();

    expect(parts.uiHelper.deviceKeepAwake).toHaveBeenCalledTimes(1);
    expect(parts.uiHelper.deviceAllowSleepAgain).toHaveBeenCalledTimes(1);
  });

  it('stops the timer of a connected scale when it closes', () => {
    const scale = jasmine.createSpyObj('BluetoothScale', ['setTimer']);
    parts.bleManager.getScale.and.returnValue(scale);

    component.dismiss();

    expect(scale.setTimer).toHaveBeenCalledOnceWith(SCALE_TIMER_COMMAND.STOP);
    expect(parts.modalController.dismiss).toHaveBeenCalledOnceWith(
      { dismissed: true },
      undefined,
      BrewEditComponent.COMPONENT_ID,
    );
  });

  it('pauses a running timer before it stores the brew', async () => {
    timerRunning = true;
    const { timer } = brewBrewing;

    await component.updateBrew();

    expect(timer.pauseTimer).toHaveBeenCalledOnceWith('click');
    expect(timer.pauseTimer).toHaveBeenCalledBefore(parts.uiBrewStorage.update);
  });

  it('stores a changed time of the brew', async () => {
    brewBrewing.customCreationDate = new Date(
      (STORED_UNIX + 3600) * 1000,
    ).toISOString();

    await component.updateBrew();

    expect(parts.uiBrewStorage.update).toHaveBeenCalledWith(
      jasmine.objectContaining({
        config: jasmine.objectContaining({
          unix_timestamp: STORED_UNIX + 3600,
        }),
      }),
    );
  });

  it('uploads a brew with a graph to the Visualizer when set to upload on its own', async () => {
    component.settings.visualizer_active = true;
    component.settings.visualizer_upload_automatic = true;

    await component.updateBrew();
    expect(parts.visualizerService.uploadToVisualizer).toHaveBeenCalledOnceWith(
      component.data,
    );

    parts.visualizerService.uploadToVisualizer.calls.reset();
    component.data.flow_profile = '';
    await component.updateBrew();
    expect(parts.visualizerService.uploadToVisualizer).not.toHaveBeenCalled();
  });

  it('saves from the bar and hands every other action of the bar to the form', () => {
    const update = spyOn(component, 'updateBrew').and.resolveTo();
    const bar = component as unknown as {
      barPressed(action: string): void;
    };

    bar.barPressed('save');
    bar.barPressed('pause');

    expect(update).toHaveBeenCalledTimes(1);
    expect(brewBrewing.barPressed).toHaveBeenCalledOnceWith('pause');
  });

  it('opens the Bluetooth actions as a sheet', async () => {
    const sheet = jasmine.createSpyObj('HTMLIonModalElement', {
      present: Promise.resolve(),
      onWillDismiss: Promise.resolve({}),
    });
    parts.modalController.create.and.resolveTo(sheet);

    await component.popoverActionsBrew();

    expect(parts.modalController.create).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({
        component: SettingsPopoverBluetoothActionsComponent,
        id: SettingsPopoverBluetoothActionsComponent.COMPONENT_ID,
        handleBehavior: 'none',
      }),
    );
    expect(sheet.present).toHaveBeenCalled();
  });
});
