import { Brew } from '../../../../classes/brew/brew';
import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { SCALE_TIMER_COMMAND } from '../../../../classes/devices';
import { UIAlert } from '../../../../services/uiAlert';
import { BrewEditComponent } from '../brew-edit.component';

describe('BrewEditComponent flow profile file', () => {
  const STORED_PATH = 'brews/brew-1_flow_profile.json';
  let component: BrewEditComponent;
  let uiFileHelper: jasmine.SpyObj<any>;
  let uiImage: jasmine.SpyObj<any>;
  let uiBrewStorage: jasmine.SpyObj<any>;
  let brewBrewing: jasmine.SpyObj<any>;
  let modalController: jasmine.SpyObj<any>;
  let uiAlert: jasmine.SpyObj<Pick<UIAlert, 'showMessage'>>;
  let graph: { flow_profile_raw: BrewFlow };
  let calls: string[];
  let storedFlowProfile: string | undefined;

  function recordedFlow(): BrewFlow {
    const flow = new BrewFlow();
    flow.weight.push({ actual_weight: 12 } as any);
    return flow;
  }

  /** What the graph does when a connected device resets it. */
  function resetGraph(): void {
    component.data.flow_profile = '';
    graph.flow_profile_raw = new BrewFlow();
  }

  function createComponent(_storedPath: string): void {
    const stored = new Brew();
    stored.config.uuid = 'brew-1';
    stored.config.unix_timestamp = 1700000000;
    stored.flow_profile = _storedPath;

    graph = {
      flow_profile_raw: _storedPath === '' ? new BrewFlow() : recordedFlow(),
    };
    brewBrewing = jasmine.createSpyObj('BrewBrewingComponent', [
      'saveFlowProfile',
    ]);
    brewBrewing.brewBrewingGraphEl = graph;
    brewBrewing.customCreationDate = new Date(1700000000 * 1000).toISOString();
    brewBrewing.saveFlowProfile.and.callFake((_uuid: string) => {
      calls.push('write');
      return Promise.resolve('brews/' + _uuid + '_flow_profile.json');
    });
    modalController = jasmine.createSpyObj('ModalController', ['dismiss']);
    uiAlert = jasmine.createSpyObj('UIAlert', {
      showMessage: Promise.resolve(),
    });

    component = Object.assign(Object.create(BrewEditComponent.prototype), {
      brew: stored,
      data: new Brew(),
      settings: {
        visualizer_active: false,
      },
      brewBrewing,
      uiFileHelper,
      uiImage,
      uiBrewStorage,
      uiBrewHelper: jasmine.createSpyObj('UIBrewHelper', [
        'cleanInvisibleBrewData',
      ]),
      uiPreparationHelper: jasmine.createSpyObj('UIPreparationHelper', {
        doMachineSpecificSyncs: Promise.resolve(),
      }),
      brewTracking: jasmine.createSpyObj('BrewTrackingService', ['trackBrew']),
      uiToast: jasmine.createSpyObj('UIToast', ['showInfoToast']),
      uiAnalytics: jasmine.createSpyObj('UIAnalytics', ['trackEvent']),
      bleManager: jasmine.createSpyObj('CoffeeBluetoothDevicesService', {
        getScale: null,
      }),
      modalController,
      uiAlert,
      visualizerService: jasmine.createSpyObj('VisualizerService', [
        'uploadToVisualizer',
      ]),
    });
    component.ngOnInit();
    spyOn(component.data, 'getPreparation').and.returnValue({} as any);
  }

  beforeEach(() => {
    calls = [];
    storedFlowProfile = undefined;
    uiFileHelper = jasmine.createSpyObj('UIFileHelper', ['deleteInternalFile']);
    uiFileHelper.deleteInternalFile.and.callFake((_path: string) => {
      calls.push('delete ' + _path);
      return Promise.resolve();
    });
    uiImage = jasmine.createSpyObj('UIImage', {
      deleteRemovedPhotos: Promise.resolve(),
    });
    uiBrewStorage = jasmine.createSpyObj('UIBrewStorage', ['update']);
    uiBrewStorage.update.and.callFake((_brew: Brew) => {
      calls.push('store');
      storedFlowProfile = _brew.flow_profile;
      return Promise.resolve(true);
    });
    createComponent(STORED_PATH);
  });

  it('removes the file after the brew was stored without its graph', async () => {
    resetGraph();

    await component.updateBrew();

    expect(storedFlowProfile).toBe('');
    expect(calls).toEqual(['store', 'delete ' + STORED_PATH]);
  });

  it('replaces the file when a new graph was recorded after the reset', async () => {
    resetGraph();
    graph.flow_profile_raw = recordedFlow();

    await component.updateBrew();

    expect(brewBrewing.saveFlowProfile).toHaveBeenCalledOnceWith('brew-1');
    expect(storedFlowProfile).toBe(STORED_PATH);
    expect(calls).toEqual(['write', 'store']);
  });

  it('removes the file when the new graph could not be written', async () => {
    resetGraph();
    graph.flow_profile_raw = recordedFlow();
    brewBrewing.saveFlowProfile.and.resolveTo('');

    await component.updateBrew();

    expect(storedFlowProfile).toBe('');
    expect(calls).toEqual(['store', 'delete ' + STORED_PATH]);
  });

  it('keeps file and reference when the graph was not reset', async () => {
    await component.updateBrew();

    expect(storedFlowProfile).toBe(STORED_PATH);
    expect(uiFileHelper.deleteInternalFile).not.toHaveBeenCalled();
  });

  it('keeps file and reference when a reset emptied only the shown graph', async () => {
    graph.flow_profile_raw = new BrewFlow();

    await component.updateBrew();

    expect(brewBrewing.saveFlowProfile).not.toHaveBeenCalled();
    expect(storedFlowProfile).toBe(STORED_PATH);
    expect(uiFileHelper.deleteInternalFile).not.toHaveBeenCalled();
  });

  it('still finishes saving when the file cannot be removed', async () => {
    resetGraph();
    uiFileHelper.deleteInternalFile.and.rejectWith(new Error('no such file'));

    await component.updateBrew();

    expect(storedFlowProfile).toBe('');
    expect(modalController.dismiss).toHaveBeenCalledTimes(1);
  });

  it('keeps the file when the brew could not be stored', async () => {
    resetGraph();
    uiBrewStorage.update.and.resolveTo(false);

    await component.updateBrew();

    expect(uiFileHelper.deleteInternalFile).not.toHaveBeenCalled();
  });

  it('deletes the photos removed in the form after the brew was stored', async () => {
    await component.updateBrew();

    expect(uiImage.deleteRemovedPhotos).toHaveBeenCalledOnceWith(
      component.data,
    );
    expect(uiBrewStorage.update).toHaveBeenCalledBefore(
      uiImage.deleteRemovedPhotos,
    );
  });

  it('keeps the photos removed in the form when the brew could not be stored', async () => {
    uiBrewStorage.update.and.resolveTo(false);

    await component.updateBrew();

    expect(uiImage.deleteRemovedPhotos).not.toHaveBeenCalled();
  });

  it('tells of success, tracks and closes when the brew was stored', async () => {
    const component_ = component as unknown as Record<
      string,
      Record<string, jasmine.Spy>
    >;

    await component.updateBrew();

    expect(component_.uiToast.showInfoToast).toHaveBeenCalledOnceWith(
      'TOAST_BREW_EDITED_SUCCESSFULLY',
    );
    expect(component_.brewTracking.trackBrew).toHaveBeenCalledTimes(1);
    expect(component_.uiAnalytics.trackEvent).toHaveBeenCalled();
    expect(modalController.dismiss).toHaveBeenCalledTimes(1);
    expect(uiAlert.showMessage).not.toHaveBeenCalled();
  });

  it('stays open with one message and tells, tracks and uploads nothing when the brew could not be stored', async () => {
    const component_ = component as unknown as Record<
      string,
      Record<string, jasmine.Spy>
    >;
    component.settings.visualizer_active = true;
    component.settings.visualizer_upload_automatic = true;
    component_.uiAnalytics.trackEvent.calls.reset();
    uiBrewStorage.update.and.resolveTo(false);

    await component.updateBrew();

    expect(uiAlert.showMessage).toHaveBeenCalledOnceWith(
      'STORAGE_SAVE_FAILED',
      undefined,
      undefined,
      true,
    );
    expect(component_.uiToast.showInfoToast).not.toHaveBeenCalled();
    expect(component_.brewTracking.trackBrew).not.toHaveBeenCalled();
    expect(component_.uiAnalytics.trackEvent).not.toHaveBeenCalled();
    expect(
      component_.uiPreparationHelper.doMachineSpecificSyncs,
    ).not.toHaveBeenCalled();
    expect(
      component_.visualizerService.uploadToVisualizer,
    ).not.toHaveBeenCalled();
    expect(modalController.dismiss).not.toHaveBeenCalled();
  });

  it('touches no file for a brew that never had a graph', async () => {
    createComponent('');

    await component.updateBrew();

    expect(storedFlowProfile).toBe('');
    expect(uiFileHelper.deleteInternalFile).not.toHaveBeenCalled();
    expect(brewBrewing.saveFlowProfile).not.toHaveBeenCalled();
  });

  it('leaves brew and file alone when editing is left after a reset', async () => {
    resetGraph();

    component.dismiss();

    expect(modalController.dismiss).toHaveBeenCalledTimes(1);
    expect(uiBrewStorage.update).not.toHaveBeenCalled();
    expect(uiFileHelper.deleteInternalFile).not.toHaveBeenCalled();
    expect(component.brew.flow_profile).toBe(STORED_PATH);
  });

  // Fields switched off since keep their values: editing empties nothing.
  it('keeps every value of the edited brew when saving', async () => {
    component.data.note = 'Sweet';
    component.data.rating = 4;

    await component.updateBrew();

    const { uiBrewHelper } = component as unknown as {
      uiBrewHelper: { cleanInvisibleBrewData: jasmine.Spy };
    };
    expect(uiBrewHelper.cleanInvisibleBrewData).not.toHaveBeenCalled();
    expect(uiBrewStorage.update).toHaveBeenCalledWith(
      jasmine.objectContaining({ note: 'Sweet', rating: 4 }),
    );
  });

  it('saves from the bar and hands every other bar button to the form', () => {
    const updateBrew = spyOn(component, 'updateBrew').and.resolveTo();
    brewBrewing.barPressed = jasmine.createSpy('barPressed');
    const bar = component as unknown as {
      barPressed(_action: string): void;
    };

    bar.barPressed('save');
    bar.barPressed('tare');

    expect(updateBrew).toHaveBeenCalledTimes(1);
    expect(brewBrewing.barPressed).toHaveBeenCalledOnceWith('tare');
  });

  it('pauses a running timer before it stores the brew', async () => {
    const timer = jasmine.createSpyObj('BrewTimer', {
      isTimerRunning: true,
      pauseTimer: undefined,
    });
    brewBrewing.timer = timer;

    await component.updateBrew();

    expect(timer.pauseTimer).toHaveBeenCalledOnceWith('click');
    expect(timer.pauseTimer).toHaveBeenCalledBefore(uiBrewStorage.update);
  });

  it('stores the changed date of the brew', async () => {
    brewBrewing.customCreationDate = new Date(1700003600 * 1000).toISOString();

    await component.updateBrew();

    expect(uiBrewStorage.update).toHaveBeenCalledWith(
      jasmine.objectContaining({
        config: jasmine.objectContaining({ unix_timestamp: 1700003600 }),
      }),
    );
  });

  it('uploads a brew with its graph when the automatic upload is on', async () => {
    const component_ = component as unknown as Record<
      string,
      Record<string, jasmine.Spy>
    >;
    component.settings.visualizer_active = true;
    component.settings.visualizer_upload_automatic = true;

    await component.updateBrew();

    expect(
      component_.visualizerService.uploadToVisualizer,
    ).toHaveBeenCalledOnceWith(component.data);
  });

  it('uploads nothing without a graph even when the automatic upload is on', async () => {
    createComponent('');
    const component_ = component as unknown as Record<
      string,
      Record<string, jasmine.Spy>
    >;
    component.settings.visualizer_active = true;
    component.settings.visualizer_upload_automatic = true;

    await component.updateBrew();

    expect(
      component_.visualizerService.uploadToVisualizer,
    ).not.toHaveBeenCalled();
  });

  it('stops the timer of a connected scale when it closes', () => {
    const scale = jasmine.createSpyObj('BluetoothScale', ['setTimer']);
    const component_ = component as unknown as Record<
      string,
      Record<string, jasmine.Spy>
    >;
    component_.bleManager.getScale.and.returnValue(scale);

    component.dismiss();

    expect(scale.setTimer).toHaveBeenCalledOnceWith(SCALE_TIMER_COMMAND.STOP);
  });

  it('keeps the screen awake while it is shown when the setting asks for it', () => {
    const uiHelper = jasmine.createSpyObj('UIHelper', [
      'deviceKeepAwake',
      'deviceAllowSleepAgain',
    ]);
    Object.assign(component, { uiHelper });
    component.settings.wake_lock = true;

    component.ionViewDidEnter();
    component.ionViewWillLeave();

    expect(uiHelper.deviceKeepAwake).toHaveBeenCalledTimes(1);
    expect(uiHelper.deviceAllowSleepAgain).toHaveBeenCalledTimes(1);
  });

  it('leaves the screen alone when the setting is off', () => {
    const uiHelper = jasmine.createSpyObj('UIHelper', [
      'deviceKeepAwake',
      'deviceAllowSleepAgain',
    ]);
    Object.assign(component, { uiHelper });
    component.settings.wake_lock = false;

    component.ionViewDidEnter();
    component.ionViewWillLeave();

    expect(uiHelper.deviceKeepAwake).not.toHaveBeenCalled();
    expect(uiHelper.deviceAllowSleepAgain).not.toHaveBeenCalled();
  });
});
