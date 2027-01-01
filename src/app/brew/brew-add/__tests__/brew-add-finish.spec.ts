import { ProviderToken } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Platform } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';
import moment from 'moment';

import type { Suppliers } from '../../../../brew-session/rules/measure-sources';
import { Bean } from '../../../../classes/bean/bean';
import { Brew } from '../../../../classes/brew/brew';
import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { sleep } from '../../../../classes/devices';
import { Mill } from '../../../../classes/mill/mill';
import { Settings } from '../../../../classes/settings/settings';
import { Water } from '../../../../classes/water/water';
import { REFERENCE_GRAPH_TYPE } from '../../../../enums/brews/referenceGraphType';
import { BrewTrackingService } from '../../../../services/brewTracking/brew-tracking.service';
import { DeviceIdentityService } from '../../../../services/deviceIdentity/device-identity.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBrewHelper } from '../../../../services/uiBrewHelper';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { UIHealthKit } from '../../../../services/uiHealthKit';
import { UILog } from '../../../../services/uiLog';
import { UIPreparationHelper } from '../../../../services/uiPreparationHelper';
import { UIPreparationStorage } from '../../../../services/uiPreparationStorage';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { UIStorage } from '../../../../services/uiStorage';
import { UIToast } from '../../../../services/uiToast';
import { VisualizerService } from '../../../../services/visualizerService/visualizer-service.service';
import { BeanCommands } from '../../../../stores/beans/bean-commands';
import { BrewCommands } from '../../../../stores/brews/brew-commands';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import {
  createMockTranslateService,
  createMockUIAlert,
  createMockUILog,
} from '../../../../test-utils';
import { useRunningClock } from '../../../../test-utils/fake-clock';
import { FakeDisk } from '../../../../test-utils/fake-disk';
import { NO_SUPPLIERS } from '../../../../test-utils/no-suppliers';
import { BrewAddComponent } from '../brew-add.component';
import { brewAddStubs, stub } from './brew-add-stubs';

const MEASURED_BY: Suppliers = { ...NO_SUPPLIERS, weight: 'scale' };

describe('BrewAddComponent finish', () => {
  useRunningClock();

  const CUSTOM_DATE = '2024-01-02T03:04:05.000Z';
  let mockUIStorage: jasmine.SpyObj<UIStorage>;
  let brewStorage: UIBrewStorage;
  let events: { type: string }[];
  let settings: Settings;
  /** What says which fields the method of the brew shows. */
  let preparation: {
    use_custom_parameters: boolean;
    manage_parameters?: { set_custom_brew_time: boolean };
  };
  let uiBrewHelper: Record<string, jasmine.Spy>;
  let brewing: any;
  let component: BrewAddComponent;
  let dismiss: jasmine.Spy;
  let disk: FakeDisk;
  let capacitor: boolean;

  /** A service whose methods answer with a promise. */
  const spies = (token: { name: string }, methods: string[]) =>
    stub(
      token,
      jasmine.createSpyObj(
        token.name,
        Object.fromEntries(
          methods.map((method) => [method, Promise.resolve()]),
        ),
      ),
    );

  const createComponent = (setCustomBrewTime: boolean): BrewAddComponent => {
    settings.manage_parameters.set_custom_brew_time = setCustomBrewTime;
    const form = TestBed.runInInjectionContext(() => new BrewAddComponent());
    form.data = Object.assign(new Brew(), {
      grind_weight: 18,
      brew_quantity: 36,
      note: 'Sweet',
    });
    form.brewBrewing = brewing;
    form.brew_flow_preset = {} as BrewFlow;
    dismiss = spyOn(form, 'dismiss').and.resolveTo();
    return form;
  };

  beforeEach(async () => {
    mockUIStorage = jasmine.createSpyObj<UIStorage>('UIStorage', [
      'get',
      'getOrFail',
      'set',
    ]);
    mockUIStorage.getOrFail.and.resolveTo(null);
    mockUIStorage.set.and.resolveTo(true);
    disk = new FakeDisk();
    capacitor = true;
    settings = new Settings();
    settings.bean_manage_parameters.openDate = false;
    preparation = { use_custom_parameters: false };
    uiBrewHelper = jasmine.createSpyObj('UIBrewHelper', {
      cleanInvisibleBrewData: undefined,
      logUsedBrewParameters: undefined,
      checkIfBeanPackageIsConsumedTriggerMessageAndArchive: Promise.resolve(),
    });
    TestBed.configureTestingModule({
      providers: [
        ...brewAddStubs(),
        stub(UIFileHelper, disk),
        stub(Platform, { is: () => capacitor }),
        stub(UIStorage, mockUIStorage),
        stub(UILog, createMockUILog()),
        stub(TranslateService, createMockTranslateService()),
        stub(DeviceIdentityService, { getDeviceId: () => 'device-a' }),
        stub(UISettingsStorage, { getSettings: () => settings }),
        stub(SettingsStore, { settings: () => settings }),
        stub(UIPreparationStorage, {
          getAllEntries: (): unknown[] => [],
          getByUUID: () => preparation,
        }),
        { provide: BrewCommands, useClass: BrewCommands },
        stub(
          UIAlert,
          jasmine.createSpyObj('UIAlert', {
            showLoadingMessage: Promise.resolve(),
            isLoadingSpinnerShown: true,
            hideLoadingSpinner: Promise.resolve(),
            showMessage: Promise.resolve(),
            showMessageWithDetails: Promise.resolve(),
          }),
        ),
        stub(UIBrewHelper, uiBrewHelper),
        spies(UIPreparationHelper, ['doMachineSpecificSyncs']),
        spies(VisualizerService, ['uploadToVisualizer']),
        spies(UIHealthKit, ['trackCaffeineConsumption']),
        spies(BeanCommands, ['setOpenDate']),
        spies(BrewTrackingService, ['trackBrew']),
        spies(UIAnalytics, ['trackBulkEvents']),
        spies(UIToast, ['showInfoToast']),
      ],
    });
    spyOn(UIAlert, 'getInstance').and.returnValue(createMockUIAlert());
    brewStorage = TestBed.inject(UIBrewStorage);
    await brewStorage.initializeStorage();
    events = [];
    brewStorage.attachOnEvent().subscribe((event) => events.push(event));

    const method = { type: 'ESPRESSO', style_type: 'ESPRESSO' };
    spyOn(Brew.prototype, 'getPreparation').and.returnValue(method as any);
    spyOn(Brew.prototype, 'getBean').and.returnValue({
      roaster: '',
      openDate: '2024-01-01',
    } as any);

    brewing = {
      timer: { isTimerRunning: () => false },
      endForSaving: () => false,
      takeRunningClocks: () => undefined,
      measured: new Map(),
      shotImport: () => undefined,
      customCreationDate: CUSTOM_DATE,
      startedAt: () => undefined,
      flowProfile: { weight: [1], pressureFlow: [], temperatureFlow: [] },
      stopScaleTimer: () => undefined,
      session: () => ({ sources: () => MEASURED_BY }),
      brewBrewingGraphEl: { reference_profile_raw: { weight: [2] } },
    };
  });

  /** A service of the form that a test reads or lets fail. */
  function service(token: ProviderToken<unknown>): Record<string, jasmine.Spy> {
    return TestBed.inject(token) as Record<string, jasmine.Spy>;
  }

  it('stores a new brew with flow profile and custom time with one write and one event', async () => {
    component = createComponent(true);
    const before = JSON.parse(JSON.stringify(component.data));

    await component.finish();

    expect(mockUIStorage.set.calls.count()).toBe(1);
    expect(events.map((event) => event.type)).toEqual(['ADD']);
    const [stored] = brewStorage.getAllEntries();
    const uuid = stored.config.uuid;
    expect(uuid).toBeTruthy();
    const { reference_profile_raw } = brewing.brewBrewingGraphEl;
    expect([...disk.files]).toEqual([
      [`brews/${uuid}_flow_profile.json`, JSON.stringify(brewing.flowProfile)],
      [
        `importedGraph/${uuid}_flow_profile.json`,
        JSON.stringify(reference_profile_raw),
      ],
    ]);

    const { config, ...fields } = JSON.parse(JSON.stringify(stored));
    const expected = before;
    delete expected.config;
    expected.flow_profile = `brews/${uuid}_flow_profile.json`;
    expected.reference_flow_profile = {
      type: REFERENCE_GRAPH_TYPE.IMPORTED_GRAPH,
      uuid,
    };
    expect(fields).toEqual(expected);
    expect(config.unix_timestamp).toBe(moment(CUSTOM_DATE).unix());
    expect(config.rev).toBe(1);
    expect(dismiss).toHaveBeenCalled();
  });

  it('uploads the stored brew with its graph to the Visualizer when set to upload on its own', async () => {
    component = createComponent(false);
    const upload = service(VisualizerService).uploadToVisualizer;
    component.settings.visualizer_active = true;
    component.settings.visualizer_upload_automatic = true;

    await component.finish();

    const [stored] = brewStorage.getAllEntries();
    expect(upload).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({ flow_profile: stored.flow_profile }),
    );
  });

  it('uploads nothing to the Visualizer for a brew without a graph', async () => {
    brewing.flowProfile.weight = [];
    component = createComponent(false);
    const upload = service(VisualizerService).uploadToVisualizer;
    component.settings.visualizer_active = true;
    component.settings.visualizer_upload_automatic = true;

    await component.finish();

    expect(brewStorage.getAllEntries().length).toBe(1);
    expect(upload).not.toHaveBeenCalled();
  });

  it('ends a brew that runs before it stores it', async () => {
    const endForSaving = jasmine.createSpy('endForSaving').and.callFake(() => {
      expect(brewStorage.getAllEntries().length).toBe(0);
      return true;
    });
    Object.assign(brewing, { endForSaving });
    component = createComponent(false);

    await component.finish();

    expect(endForSaving).toHaveBeenCalledTimes(1);
    expect(brewStorage.getAllEntries().length).toBe(1);
  });

  it('asks about the package of each bean of the brew', async () => {
    const kenya = { name: 'Kenya' };
    const brazil = { name: 'Brazil' };
    spyOn(Brew.prototype, 'getBeans').and.returnValue([kenya, brazil] as any);
    component = createComponent(false);

    await component.finish();

    expect(
      uiBrewHelper.checkIfBeanPackageIsConsumedTriggerMessageAndArchive.calls.allArgs(),
    ).toEqual([[kenya], [brazil]]);
  });

  it('counts the devices that have measured the brew', async () => {
    component = createComponent(false);
    await component.finish();
    expect(uiBrewHelper.logUsedBrewParameters).toHaveBeenCalledOnceWith(
      brewStorage.getAllEntries()[0],
      MEASURED_BY,
    );
  });

  describe('what is tracked', () => {
    const tracked = () =>
      service(UIAnalytics).trackBulkEvents.calls.mostRecent()
        .args[0] as unknown[];
    const method = [
      { category: 'BREW', action: 'ADD_FINISH' },
      {
        category: 'BREW',
        action: 'ADD_FINISH_PREPARATION_TYPE',
        name: 'PORTAFILTER',
      },
      {
        category: 'BREW',
        action: 'ADD_FINISH_PREPARATION_STYLE',
        name: 'ESPRESSO',
      },
    ];
    const withBean = (name: string) => ({
      category: 'BEAN',
      action: 'BREW_TRACKED_Roaster_Bean',
      name,
    });

    beforeEach(() => {
      (Brew.prototype.getPreparation as jasmine.Spy).and.returnValue({
        name: 'Lever',
        type: 'PORTAFILTER',
        style_type: 'ESPRESSO',
      });
      (Brew.prototype.getBean as jasmine.Spy).and.returnValue({
        roaster: 'Roaster',
        name: 'Bean',
        openDate: '2024-01-01',
      });
    });

    it('is the method, and for the bean what it was brewed with', async () => {
      spyOn(Brew.prototype, 'getWater').and.returnValue({
        name: 'Soft',
      } as Water);
      spyOn(Brew.prototype, 'getMill').and.returnValue({
        name: 'Mill',
      } as Mill);
      component = createComponent(false);

      await component.finish();

      expect(tracked()).toEqual([
        ...method,
        withBean('PREPARATION_NAME_Lever'),
        withBean('PREPARATION_TYPE_PORTAFILTER'),
        withBean('PREPARATION_STYLE_ESPRESSO'),
        withBean('WATER_NAME_Soft'),
        withBean('GRINDER_NAME_Mill'),
      ]);
    });

    it('names no water and no grinder where the brew has none', async () => {
      spyOn(Brew.prototype, 'getWater').and.returnValue(undefined);
      spyOn(Brew.prototype, 'getMill').and.returnValue({ name: '' } as Mill);
      component = createComponent(false);

      await component.finish();

      expect(tracked()).toEqual([
        ...method,
        withBean('PREPARATION_NAME_Lever'),
        withBean('PREPARATION_TYPE_PORTAFILTER'),
        withBean('PREPARATION_STYLE_ESPRESSO'),
      ]);
    });

    it('says nothing of a bean without a roaster', async () => {
      (Brew.prototype.getBean as jasmine.Spy).and.returnValue({
        roaster: '',
        name: 'Bean',
        openDate: '2024-01-01',
      });
      component = createComponent(false);

      await component.finish();

      expect(tracked()).toEqual(method);
    });
  });

  it('keeps the save time and an empty flow profile when nothing else is set', async () => {
    brewing.flowProfile.weight = [];
    component = createComponent(false);
    const savedAfter = Math.floor(Date.now() / 1000);

    await component.finish();

    expect(mockUIStorage.set.calls.count()).toBe(1);
    expect(events.map((event) => event.type)).toEqual(['ADD']);
    const [stored] = brewStorage.getAllEntries();
    expect(disk.files.size).toBe(0);
    expect(stored.flow_profile).toBe('');
    expect(stored.reference_flow_profile.type).toBe(REFERENCE_GRAPH_TYPE.NONE);
    expect(stored.config.unix_timestamp).toBeGreaterThanOrEqual(savedAfter);
  });

  it('keeps the flow profile empty without a file system, and says nothing', async () => {
    capacitor = false;
    component = createComponent(true);

    await component.finish();

    expect(mockUIStorage.set.calls.count()).toBe(1);
    const [stored] = brewStorage.getAllEntries();
    expect(stored.flow_profile).toBe('');
    expect(service(UIAlert).showMessage).not.toHaveBeenCalled();
  });

  it('still stores the brew when its flow profile cannot be written, and says so', async () => {
    disk.refuses = (action) => action === 'write';
    component = createComponent(true);
    const order: string[] = [];
    const { showMessage, hideLoadingSpinner } = service(UIAlert);
    hideLoadingSpinner.and.callFake(() => order.push('spinner gone'));
    showMessage.and.callFake(() => order.push('message'));
    dismiss.and.callFake(() => order.push('closed'));

    await component.finish();

    expect(mockUIStorage.set.calls.count()).toBe(1);
    const [stored] = brewStorage.getAllEntries();
    expect(stored.flow_profile).toBe('');
    expect(stored.note).toBe('Sweet');
    expect(showMessage).toHaveBeenCalledOnceWith(
      'BREW_GRAPH_NOT_SAVED',
      'CARE',
      undefined,
      true,
    );
    // The message would wait behind the spinner; the form closes after it.
    expect(order).toEqual(['spinner gone', 'message', 'closed']);
  });

  it('refers to no reference graph that could not be written, and only logs it: the graph of the brew is saved', async () => {
    disk.refuses = (_action, path) => path.startsWith('importedGraph/');
    component = createComponent(true);

    await component.finish();

    const [stored] = brewStorage.getAllEntries();
    expect(stored.flow_profile).toBe(
      `brews/${stored.config.uuid}_flow_profile.json`,
    );
    expect(stored.reference_flow_profile.type).toBe(REFERENCE_GRAPH_TYPE.NONE);
    expect(service(UIAlert).showMessage).not.toHaveBeenCalled();
    expect(service(UILog).error).toHaveBeenCalledOnceWith(
      jasmine.any(String),
      jasmine.any(Error),
    );
  });

  it('takes no graph over from a try before that failed', async () => {
    component = createComponent(true);
    mockUIStorage.set.and.resolveTo(false);
    await component.finish();
    brewing.flowProfile.weight = [];
    mockUIStorage.set.and.resolveTo(true);

    await component.finish();

    expect(brewStorage.getAllEntries()[0].flow_profile).toBe('');
  });

  it('stays open with what was entered when the brew could not be stored, and stores it on the next try', async () => {
    component = createComponent(true);
    mockUIStorage.set.and.resolveTo(false);

    await component.finish();

    expect(brewStorage.getAllEntries()).toEqual([]);
    expect(dismiss).not.toHaveBeenCalled();
    expect(service(UIToast).showInfoToast).not.toHaveBeenCalled();
    expect(service(BrewTrackingService).trackBrew).not.toHaveBeenCalled();
    expect(component.data.note).toBe('Sweet');
    expect(service(UIAlert).hideLoadingSpinner).toHaveBeenCalledTimes(1);
    // The collection has reported the failed save itself.
    expect(service(UIAlert).showMessage).not.toHaveBeenCalled();

    mockUIStorage.set.and.resolveTo(true);
    await component.finish();

    const [stored] = brewStorage.getAllEntries();
    expect(brewStorage.getAllEntries().length).toBe(1);
    expect(stored.note).toBe('Sweet');
    // The same files again, none is left behind under another name.
    expect([...disk.files.keys()]).toEqual([
      `brews/${stored.config.uuid}_flow_profile.json`,
      `importedGraph/${stored.config.uuid}_flow_profile.json`,
    ]);
    expect(service(UIToast).showInfoToast).toHaveBeenCalledOnceWith(
      'TOAST_BREW_ADDED_SUCCESSFULLY',
    );
    expect(dismiss).toHaveBeenCalledTimes(1);
  });

  it('ends the countdown of automatic saving before it saves by hand', async () => {
    component = createComponent(false);
    const stop = spyOn(component['automaticSave'], 'stop').and.callFake(() =>
      expect(mockUIStorage.set.calls.count()).toBe(0),
    );

    await component.finish();

    expect(stop).toHaveBeenCalled();
    expect(brewStorage.getAllEntries().length).toBe(1);
  });

  it('saves once when it is tapped twice, or the countdown runs out meanwhile', async () => {
    component = createComponent(false);

    await Promise.all([
      component.finish(),
      component.finish(),
      component.finish(true),
    ]);
    // The form is still closing.
    await component.finish();

    expect(brewStorage.getAllEntries().length).toBe(1);
    expect(dismiss).toHaveBeenCalledTimes(1);
  });

  it('is stored once where the card is closed while it is still being stored, and Save is tapped again', async () => {
    component = createComponent(false);
    let stored: (done: boolean) => void;
    mockUIStorage.set.and.returnValue(
      new Promise<boolean>((resolve) => (stored = resolve)),
    );
    const saving = component.finish();
    await sleep(11_000);
    expect(mockUIStorage.set.calls.count()).toBe(1);

    // The card is gone, and so is what kept the form from being tapped.
    const again = component.finish();
    await sleep(1_000);
    expect(dismiss).not.toHaveBeenCalled();
    stored(true);
    await Promise.all([saving, again]);

    expect(brewStorage.getAllEntries().length).toBe(1);
    expect(mockUIStorage.set.calls.count()).toBe(1);
    expect(dismiss).toHaveBeenCalledTimes(1);
  });

  it('closes after the save whatever happens', async () => {
    component = createComponent(false);
    service(UIAlert).hideLoadingSpinner.and.rejectWith(new Error('gone'));

    await expectAsync(component.finish()).toBeRejectedWithError('gone');

    expect(brewStorage.getAllEntries().length).toBe(1);
    expect(dismiss).toHaveBeenCalledTimes(1);
  });

  describe('an error before the brew is stored', () => {
    const error = new Error('the grinder has no timer');

    beforeEach(() => {
      component = createComponent(true);
      service(UIBrewHelper).cleanInvisibleBrewData.and.throwError(error);
    });

    for (const automatic of [false, true]) {
      it(`is reported, keeps the form open and stores nothing (${automatic ? 'saved automatically' : 'saved by hand'})`, async () => {
        await component.finish(automatic);

        const { showMessageWithDetails, hideLoadingSpinner } = service(UIAlert);
        expect(showMessageWithDetails).toHaveBeenCalledOnceWith(
          'BREW_NOT_SAVED',
          error,
        );
        // Else the message would wait behind the spinner.
        expect(hideLoadingSpinner).toHaveBeenCalledBefore(
          showMessageWithDetails,
        );
        expect(brewStorage.getAllEntries()).toEqual([]);
        expect(mockUIStorage.set.calls.count()).toBe(0);
        expect(dismiss).not.toHaveBeenCalled();
        expect(service(UIToast).showInfoToast).not.toHaveBeenCalled();
        expect(component.data.note).toBe('Sweet');
      });
    }

    it('does not keep the brew from being stored on the next try', async () => {
      await component.finish();
      service(UIBrewHelper).cleanInvisibleBrewData.and.stub();
      await component.finish();

      expect(brewStorage.getAllEntries().length).toBe(1);
      expect(brewStorage.getAllEntries()[0].note).toBe('Sweet');
      expect(dismiss).toHaveBeenCalledTimes(1);
    });
  });

  describe('a step that fails after the brew was stored', () => {
    /** `later`: the step is asynchronous, so it rejects. */
    const steps: {
      name: string;
      fails: () => jasmine.Spy;
      later?: boolean;
    }[] = [
      {
        name: 'the note to the machine',
        fails: () => service(UIPreparationHelper).doMachineSpecificSyncs,
        later: true,
      },
      {
        name: 'the upload to Visualizer',
        fails: () => service(VisualizerService).uploadToVisualizer,
        later: true,
      },
      {
        name: 'the caffeine for Apple Health',
        fails: () => service(UIHealthKit).trackCaffeineConsumption,
      },
      {
        name: 'the opening date of the bean',
        fails: () => service(BeanCommands).setOpenDate,
        later: true,
      },
      {
        name: 'the brew of a scanned bean',
        fails: () => service(BrewTrackingService).trackBrew,
      },
      {
        name: 'the question about the empty package',
        fails: () =>
          service(UIBrewHelper)
            .checkIfBeanPackageIsConsumedTriggerMessageAndArchive,
      },
      {
        name: 'the statistics of the fields used',
        fails: () => service(UIBrewHelper).logUsedBrewParameters,
      },
      {
        name: 'the statistics of the brew',
        fails: () => service(UIAnalytics).trackBulkEvents,
        later: true,
      },
    ];

    for (const { name, fails, later } of steps) {
      it(`leaves the brew saved and the form closed: ${name}`, async () => {
        spyOn(Brew.prototype, 'getBeans').and.returnValue([
          { config: { uuid: 'unopened' }, openDate: '' } as Bean,
        ]);
        component = createComponent(true);
        Object.assign(component.settings, {
          visualizer_active: true,
          visualizer_upload_automatic: true,
          track_caffeine_consumption: true,
        });
        component.settings.bean_manage_parameters.openDate = true;
        const failing = fails();
        const failure = new Error('no connection');
        if (later) {
          failing.and.rejectWith(failure);
        } else {
          failing.and.throwError(failure);
        }

        await component.finish();
        // A step nobody waits for reports a moment later.
        await new Promise((resolve) => setTimeout(resolve));

        expect(failing).toHaveBeenCalled();
        expect(brewStorage.getAllEntries().length).toBe(1);
        expect(service(UIToast).showInfoToast).toHaveBeenCalledOnceWith(
          'TOAST_BREW_ADDED_SUCCESSFULLY',
        );
        expect(service(UIAlert).showMessage).not.toHaveBeenCalled();
        expect(service(UIAlert).showMessageWithDetails).not.toHaveBeenCalled();
        expect(dismiss).toHaveBeenCalledTimes(1);
        // The steps after it still run, and the log tells what failed.
        for (const step of steps) {
          expect(step.fails()).withContext(step.name).toHaveBeenCalled();
        }
        expect(service(UILog).error).toHaveBeenCalledOnceWith(
          jasmine.any(String),
          failure,
        );
      });
    }

    it('closes the form without waiting for the upload', async () => {
      const upload = service(VisualizerService).uploadToVisualizer;
      upload.and.returnValue(new Promise(() => undefined));
      component = createComponent(true);
      Object.assign(component.settings, {
        visualizer_active: true,
        visualizer_upload_automatic: true,
      });

      await component.finish();

      expect(upload).toHaveBeenCalledTimes(1);
      expect(dismiss).toHaveBeenCalledTimes(1);
    });
  });

  describe('brew time picked by hand', () => {
    const preparationWithOwnParameters = (setCustomBrewTime: boolean) => ({
      use_custom_parameters: true,
      manage_parameters: { set_custom_brew_time: setCustomBrewTime },
    });

    it('is stored when the preparation with its own parameters shows it, whatever the settings say', async () => {
      component = createComponent(false);
      preparation = preparationWithOwnParameters(true);

      await component.finish();

      const [stored] = brewStorage.getAllEntries();
      expect(stored.config.unix_timestamp).toBe(moment(CUSTOM_DATE).unix());
    });

    it('gives way to the save time when the preparation with its own parameters hides it', async () => {
      component = createComponent(true);
      preparation = preparationWithOwnParameters(false);
      const savedAfter = Math.floor(Date.now() / 1000);

      await component.finish();

      const [stored] = brewStorage.getAllEntries();
      expect(stored.config.unix_timestamp).toBeGreaterThanOrEqual(savedAfter);
    });

    for (const [shown, expected] of [
      [true, 'wins over the start of the timer'],
      [false, 'gives way to the start of the timer while its field is hidden'],
    ] as const) {
      it(expected, async () => {
        const startedAt = Date.parse(CUSTOM_DATE) + 60_000;
        brewing.startedAt = () => startedAt;
        component = createComponent(shown);

        await component.finish();

        const [stored] = brewStorage.getAllEntries();
        expect(stored.config.unix_timestamp * 1000).toBe(
          shown ? Date.parse(CUSTOM_DATE) : startedAt,
        );
      });
    }

    it('keeps the time of an imported shot, also while the field is hidden', async () => {
      component = createComponent(true);
      preparation = preparationWithOwnParameters(false);
      brewing.shotImport = () => ({ machine: 'GaggiMate', time: '', rows: [] });

      await component.finish();

      const [stored] = brewStorage.getAllEntries();
      expect(stored.config.unix_timestamp).toBe(moment(CUSTOM_DATE).unix());
    });
  });

  describe('opening date of the beans', () => {
    let setOpenDate: jasmine.Spy;

    beforeEach(() => {
      spyOn(Brew.prototype, 'getBeans').and.returnValue([
        { config: { uuid: 'unopened' }, openDate: '' },
        { config: { uuid: 'opened' }, openDate: '2023-12-24T10:00:00.000Z' },
      ] as any);
      setOpenDate = service(BeanCommands).setOpenDate;
      setOpenDate.and.resolveTo(true);
    });

    function withOpenDateField(shown: boolean, customDate = CUSTOM_DATE) {
      component = createComponent(true);
      brewing.customCreationDate = customDate;
      component.settings.bean_manage_parameters.openDate = shown;
    }

    it('is set to the brew date for a bean not opened yet', async () => {
      withOpenDateField(true);

      await component.finish();

      expect(setOpenDate.calls.allArgs()).toEqual([['unopened', CUSTOM_DATE]]);
    });

    it('is set to now without a brew date', async () => {
      withOpenDateField(true, '');
      const before = Date.now();

      await component.finish();

      expect(setOpenDate).toHaveBeenCalledOnceWith(
        'unopened',
        jasmine.any(String),
      );
      const [, openDate] = setOpenDate.calls.mostRecent().args as string[];
      expect(moment(openDate).valueOf()).toBeGreaterThanOrEqual(before - 1000);
    });

    it('stays empty while the opening date field is turned off', async () => {
      withOpenDateField(false);

      await component.finish();

      expect(setOpenDate).not.toHaveBeenCalled();
    });
  });

  describe('caffeine for Apple Health', () => {
    let trackCaffeineConsumption: jasmine.Spy;

    function withTracking(active: boolean): void {
      component = createComponent(true);
      component.settings.track_caffeine_consumption = active;
      trackCaffeineConsumption = service(UIHealthKit).trackCaffeineConsumption;
    }

    it('hands over 0.8 % of the dose at the brew date while tracking is on', async () => {
      withTracking(true);

      await component.finish();

      expect(trackCaffeineConsumption).toHaveBeenCalledOnceWith(
        18 * 0.008,
        moment(CUSTOM_DATE).toDate(),
      );
    });

    it('hands over nothing while tracking is off', async () => {
      withTracking(false);

      await component.finish();

      expect(trackCaffeineConsumption).not.toHaveBeenCalled();
    });

    it('hands over nothing for a decaffeinated bean', async () => {
      (Brew.prototype.getBean as jasmine.Spy).and.returnValue({
        roaster: '',
        openDate: '2024-01-01',
        decaffeinated: true,
      } as any);
      withTracking(true);

      await component.finish();

      expect(trackCaffeineConsumption).not.toHaveBeenCalled();
    });

    it('hands over nothing without a dose', async () => {
      withTracking(true);
      component.data.grind_weight = 0;

      await component.finish();

      expect(trackCaffeineConsumption).not.toHaveBeenCalled();
    });
  });

  it('ends a brew that runs before it writes anything', async () => {
    let writesBeforeEnd = -1;
    const endForSaving = jasmine.createSpy('endForSaving').and.callFake(() => {
      writesBeforeEnd = mockUIStorage.set.calls.count();
      return true;
    });
    Object.assign(brewing, { endForSaving });
    component = createComponent(false);

    await component.finish();

    expect(endForSaving).toHaveBeenCalledTimes(1);
    expect(writesBeforeEnd).toBe(0);
    expect(mockUIStorage.set.calls.count()).toBe(1);
  });

  describe('automatic upload to Visualizer', () => {
    let uploadToVisualizer: jasmine.Spy;

    const withUpload = (): void => {
      component = createComponent(true);
      component.settings.visualizer_active = true;
      component.settings.visualizer_upload_automatic = true;
      uploadToVisualizer = service(VisualizerService).uploadToVisualizer;
    };

    it('uploads the stored brew with its graph', async () => {
      withUpload();

      await component.finish();

      const [stored] = brewStorage.getAllEntries();
      expect(uploadToVisualizer).toHaveBeenCalledTimes(1);
      expect(uploadToVisualizer.calls.mostRecent().args[0].config.uuid).toBe(
        stored.config.uuid,
      );
    });

    it('uploads nothing for a brew without a graph', async () => {
      brewing.flowProfile.weight = [];
      withUpload();

      await component.finish();

      expect(uploadToVisualizer).not.toHaveBeenCalled();
    });
  });
});
