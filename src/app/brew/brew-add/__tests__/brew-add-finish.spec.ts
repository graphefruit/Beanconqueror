import { TestBed } from '@angular/core/testing';

import { TranslateService } from '@ngx-translate/core';
import moment from 'moment';

import { Bean } from '../../../../classes/bean/bean';
import { Brew } from '../../../../classes/brew/brew';
import { Mill } from '../../../../classes/mill/mill';
import { Water } from '../../../../classes/water/water';
import { STOP_TO_SAVE } from '../../../../components/brews/brew-brewing/brew-brewing.component';
import { REFERENCE_GRAPH_TYPE } from '../../../../enums/brews/referenceGraphType';
import { DeviceIdentityService } from '../../../../services/deviceIdentity/device-identity.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { UILog } from '../../../../services/uiLog';
import { UIStorage } from '../../../../services/uiStorage';
import { BrewCommands } from '../../../../stores/brews/brew-commands';
import {
  createMockTranslateService,
  createMockUIAlert,
  createMockUILog,
} from '../../../../test-utils';
import { BrewAddComponent } from '../brew-add.component';

describe('BrewAddComponent finish', () => {
  const CUSTOM_DATE = '2024-01-02T03:04:05.000Z';
  let mockUIStorage: jasmine.SpyObj<UIStorage>;
  let brewStorage: UIBrewStorage;
  let events: { type: string }[];
  let brewing: any;
  let component: BrewAddComponent;
  let dismiss: jasmine.Spy;

  const spies = (
    name: string,
    methods: string[],
  ): Record<string, jasmine.Spy> => {
    const obj: Record<string, jasmine.Spy> = jasmine.createSpyObj(
      name,
      methods,
    );
    for (const method of methods) {
      obj[method].and.returnValue(Promise.resolve());
    }
    return obj;
  };

  let uiToast: jasmine.SpyObj<{ showInfoToast: (_text: string) => void }>;
  let brewTracking: jasmine.SpyObj<{ trackBrew: (_brew: Brew) => void }>;

  const createComponent = (setCustomBrewTime: boolean): BrewAddComponent => {
    const data = new Brew();
    data.grind_weight = 18;
    data.brew_quantity = 36;
    data.note = 'Sweet';
    const uiBrewHelper = jasmine.createSpyObj('UIBrewHelper', [
      'cleanInvisibleBrewData',
      'logUsedBrewParameters',
      'checkIfBeanPackageIsConsumed',
      'checkIfBeanPackageIsConsumedTriggerMessageAndArchive',
    ]);
    uiBrewHelper.checkIfBeanPackageIsConsumed.and.returnValue(false);
    dismiss = jasmine.createSpy('dismiss');
    uiToast = jasmine.createSpyObj('UIToast', ['showInfoToast']);
    brewTracking = jasmine.createSpyObj('BrewTracking', ['trackBrew']);
    return Object.assign(Object.create(BrewAddComponent.prototype), {
      data,
      brewBrewing: brewing,
      brew_flow_preset: {},
      hide_toast_message: true,
      settings: {
        manage_parameters: { set_custom_brew_time: setCustomBrewTime },
        bean_manage_parameters: { openDate: false },
        visualizer_active: false,
        track_caffeine_consumption: false,
      },
      brewCommands: TestBed.inject(BrewCommands),
      uiBrewHelper,
      uiPreparationStorage: {
        getByUUID: () => ({ use_custom_parameters: false }),
      },
      uiPreparationHelper: spies('UIPreparationHelper', [
        'doMachineSpecificSyncs',
      ]),
      uiAlert: spies('UIAlert', [
        'showLoadingMessage',
        'hideLoadingSpinner',
        'showMessage',
        'showMessageWithDetails',
      ]),
      uiLog: createMockUILog(),
      uiToast,
      brewTracking,
      uiAnalytics: jasmine.createSpyObj('UIAnalytics', ['trackBulkEvents']),
      dismiss,
    }) as BrewAddComponent;
  };

  beforeEach(async () => {
    mockUIStorage = jasmine.createSpyObj<UIStorage>('UIStorage', [
      'get',
      'getOrFail',
      'set',
    ]);
    mockUIStorage.getOrFail.and.resolveTo(null);
    mockUIStorage.set.and.resolveTo(true);
    TestBed.configureTestingModule({
      providers: [
        { provide: UIStorage, useValue: mockUIStorage },
        { provide: UILog, useValue: createMockUILog() },
        { provide: TranslateService, useValue: createMockTranslateService() },
        {
          provide: DeviceIdentityService,
          useValue: { getDeviceId: () => 'device-a' },
        },
      ],
    });
    spyOn(UIAlert, 'getInstance').and.returnValue(createMockUIAlert());
    brewStorage = TestBed.inject(UIBrewStorage);
    await brewStorage.initializeStorage();
    events = [];
    brewStorage.attachOnEvent().subscribe((event) => events.push(event));

    const preparation = { type: 'ESPRESSO', style_type: 'ESPRESSO' };
    spyOn(Brew.prototype, 'getPreparation').and.returnValue(preparation as any);
    spyOn(Brew.prototype, 'getBean').and.returnValue({
      roaster: '',
      openDate: '2024-01-01',
    } as any);

    brewing = {
      endAutomaticSave: jasmine.createSpy('endAutomaticSave'),
      timer: { isTimerRunning: () => false },
      shotImport: () => undefined,
      customCreationDate: CUSTOM_DATE,
      brewBrewingGraphEl: {
        flow_profile_raw: {
          weight: [1],
          pressureFlow: [],
          temperatureFlow: [],
        },
        reference_profile_raw: { weight: [2] },
      },
      saveFlowProfile: jasmine
        .createSpy('saveFlowProfile')
        .and.callFake((uuid: string) =>
          Promise.resolve(`brews/${uuid}_flow_profile.json`),
        ),
      saveReferenceFlowProfile: jasmine
        .createSpy('saveReferenceFlowProfile')
        .and.callFake((uuid: string) =>
          Promise.resolve(`importedGraph/${uuid}_flow_profile.json`),
        ),
    };
  });

  /** The services of the form that a test reads or lets fail. */
  function service(_name: string): Record<string, jasmine.Spy> {
    return (
      component as unknown as Record<string, Record<string, jasmine.Spy>>
    )[_name];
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
    expect(brewing.saveFlowProfile).toHaveBeenCalledOnceWith(uuid);
    expect(brewing.saveReferenceFlowProfile).toHaveBeenCalledOnceWith(uuid);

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
    const upload = jasmine.createSpy('uploadToVisualizer');
    Object.assign(component, {
      visualizerService: { uploadToVisualizer: upload },
    });
    component.settings.visualizer_active = true;
    component.settings.visualizer_upload_automatic = true;

    await component.finish();

    const [stored] = brewStorage.getAllEntries();
    expect(upload).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({ flow_profile: stored.flow_profile }),
    );
  });

  it('uploads nothing to the Visualizer for a brew without a graph', async () => {
    brewing.brewBrewingGraphEl.flow_profile_raw.weight = [];
    component = createComponent(false);
    const upload = jasmine.createSpy('uploadToVisualizer');
    Object.assign(component, {
      visualizerService: { uploadToVisualizer: upload },
    });
    component.settings.visualizer_active = true;
    component.settings.visualizer_upload_automatic = true;

    await component.finish();

    expect(brewStorage.getAllEntries().length).toBe(1);
    expect(upload).not.toHaveBeenCalled();
  });

  it('pauses a running timer before it stores the brew', async () => {
    let running = true;
    const pauseTimer = jasmine.createSpy('pauseTimer').and.callFake(() => {
      running = false;
      expect(brewStorage.getAllEntries().length).toBe(0);
    });
    brewing.timer = { isTimerRunning: () => running, pauseTimer };
    component = createComponent(false);

    await component.finish();

    expect(pauseTimer).toHaveBeenCalledOnceWith(STOP_TO_SAVE);
    expect(brewStorage.getAllEntries().length).toBe(1);
  });

  it('asks about the package of each bean of the brew that looks consumed', async () => {
    const kenya = { name: 'Kenya' };
    const brazil = { name: 'Brazil' };
    spyOn(Brew.prototype, 'getBeans').and.returnValue([kenya, brazil] as any);
    component = createComponent(false);
    const helper = (component as any).uiBrewHelper;
    helper.checkIfBeanPackageIsConsumed.and.callFake(
      (_bean: unknown) => _bean === brazil,
    );
    helper.checkIfBeanPackageIsConsumedTriggerMessageAndArchive.and.resolveTo();

    await component.finish();

    expect(helper.checkIfBeanPackageIsConsumed.calls.allArgs()).toEqual([
      [kenya],
      [brazil],
    ]);
    expect(
      helper.checkIfBeanPackageIsConsumedTriggerMessageAndArchive.calls.allArgs(),
    ).toEqual([[brazil]]);
  });

  describe('what is tracked', () => {
    const tracked = () =>
      service('uiAnalytics').trackBulkEvents.calls.mostRecent()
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
    brewing.brewBrewingGraphEl.flow_profile_raw.weight = [];
    component = createComponent(false);
    const savedAfter = Math.floor(Date.now() / 1000);

    await component.finish();

    expect(mockUIStorage.set.calls.count()).toBe(1);
    expect(events.map((event) => event.type)).toEqual(['ADD']);
    const [stored] = brewStorage.getAllEntries();
    expect(brewing.saveFlowProfile).not.toHaveBeenCalled();
    expect(stored.flow_profile).toBe('');
    expect(stored.reference_flow_profile.type).toBe(REFERENCE_GRAPH_TYPE.NONE);
    expect(stored.config.unix_timestamp).toBeGreaterThanOrEqual(savedAfter);
  });

  it('keeps the flow profile empty without a file system, and says nothing', async () => {
    brewing.saveFlowProfile.and.resolveTo('');
    component = createComponent(true);

    await component.finish();

    expect(mockUIStorage.set.calls.count()).toBe(1);
    const [stored] = brewStorage.getAllEntries();
    expect(stored.flow_profile).toBe('');
    expect(service('uiAlert').showMessage).not.toHaveBeenCalled();
  });

  it('still stores the brew when its flow profile cannot be written, and says so', async () => {
    brewing.saveFlowProfile.and.rejectWith(new Error('disk full'));
    component = createComponent(true);
    const order: string[] = [];
    const { showMessage, hideLoadingSpinner } = service('uiAlert');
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
    const failure = new Error('disk full');
    brewing.saveReferenceFlowProfile.and.rejectWith(failure);
    component = createComponent(true);

    await component.finish();

    const [stored] = brewStorage.getAllEntries();
    expect(stored.flow_profile).toBe(
      `brews/${stored.config.uuid}_flow_profile.json`,
    );
    expect(stored.reference_flow_profile.type).toBe(REFERENCE_GRAPH_TYPE.NONE);
    expect(service('uiAlert').showMessage).not.toHaveBeenCalled();
    expect(service('uiLog').error).toHaveBeenCalledOnceWith(
      jasmine.any(String),
      failure,
    );
  });

  it('takes no graph over from a try before that failed', async () => {
    component = createComponent(true);
    mockUIStorage.set.and.resolveTo(false);
    await component.finish();
    brewing.brewBrewingGraphEl.flow_profile_raw.weight = [];
    mockUIStorage.set.and.resolveTo(true);

    await component.finish();

    expect(brewStorage.getAllEntries()[0].flow_profile).toBe('');
  });

  it('stays open with what was entered when the brew could not be stored, and stores it on the next try', async () => {
    component = createComponent(true);
    Object.assign(component, { hide_toast_message: false });
    mockUIStorage.set.and.resolveTo(false);

    await component.finish();

    expect(brewStorage.getAllEntries()).toEqual([]);
    expect(dismiss).not.toHaveBeenCalled();
    expect(uiToast.showInfoToast).not.toHaveBeenCalled();
    expect(brewTracking.trackBrew).not.toHaveBeenCalled();
    expect(component.data.note).toBe('Sweet');
    const { uiAlert } = component as unknown as {
      uiAlert: Record<string, jasmine.Spy>;
    };
    expect(uiAlert.hideLoadingSpinner).toHaveBeenCalledTimes(1);
    // The collection has reported the failed save itself.
    expect(uiAlert.showMessage).not.toHaveBeenCalled();

    mockUIStorage.set.and.resolveTo(true);
    await component.finish();

    const [stored] = brewStorage.getAllEntries();
    expect(brewStorage.getAllEntries().length).toBe(1);
    expect(stored.note).toBe('Sweet');
    // The same files again, none is left behind under another name.
    expect(brewing.saveFlowProfile.calls.allArgs()).toEqual([
      [stored.config.uuid],
      [stored.config.uuid],
    ]);
    expect(brewing.saveReferenceFlowProfile).toHaveBeenCalledOnceWith(
      stored.config.uuid,
    );
    expect(uiToast.showInfoToast).toHaveBeenCalledOnceWith(
      'TOAST_BREW_ADDED_SUCCESSFULLY',
    );
    expect(dismiss).toHaveBeenCalledTimes(1);
  });

  it('ends the countdown of automatic saving before it saves by hand', async () => {
    component = createComponent(false);
    brewing.endAutomaticSave.and.callFake(() =>
      expect(mockUIStorage.set.calls.count()).toBe(0),
    );

    await component.finish();

    expect(brewing.endAutomaticSave).toHaveBeenCalled();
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

  it('closes after the save whatever happens, and can be left after a failed one', async () => {
    const guarded = () => (component as unknown as { saving: boolean }).saving;
    component = createComponent(false);
    service('uiAlert').hideLoadingSpinner.and.rejectWith(new Error('gone'));
    await expectAsync(component.finish()).toBeRejectedWithError('gone');
    expect(brewStorage.getAllEntries().length).toBe(1);
    expect(dismiss).toHaveBeenCalledTimes(1);

    component = createComponent(false);
    service('uiAlert').hideLoadingSpinner.and.rejectWith(new Error('gone'));
    service('uiBrewHelper').cleanInvisibleBrewData.and.throwError('no mill');
    await expectAsync(component.finish()).toBeRejectedWithError('gone');
    expect(dismiss).not.toHaveBeenCalled();
    expect(guarded()).toBeFalse();
  });

  describe('an error before the brew is stored', () => {
    const error = new Error('the grinder has no timer');

    beforeEach(() => {
      component = createComponent(true);
      Object.assign(component, { hide_toast_message: false });
      service('uiBrewHelper').cleanInvisibleBrewData.and.throwError(error);
    });

    for (const automatic of [false, true]) {
      it(`is reported, keeps the form open and stores nothing (${automatic ? 'saved automatically' : 'saved by hand'})`, async () => {
        await component.finish(automatic);

        const { showMessageWithDetails, hideLoadingSpinner } =
          service('uiAlert');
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
        expect(uiToast.showInfoToast).not.toHaveBeenCalled();
        expect(component.data.note).toBe('Sweet');
      });
    }

    it('does not keep the brew from being stored on the next try', async () => {
      await component.finish();
      service('uiBrewHelper').cleanInvisibleBrewData.and.stub();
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
        fails: () => service('uiPreparationHelper').doMachineSpecificSyncs,
        later: true,
      },
      {
        name: 'the upload to Visualizer',
        fails: () => service('visualizerService').uploadToVisualizer,
        later: true,
      },
      {
        name: 'the caffeine for Apple Health',
        fails: () => service('uiHealthKit').trackCaffeineConsumption,
      },
      {
        name: 'the opening date of the bean',
        fails: () => service('beanCommands').setOpenDate,
        later: true,
      },
      {
        name: 'the brew of a scanned bean',
        fails: () => service('brewTracking').trackBrew,
      },
      {
        name: 'the question about the empty package',
        fails: () => service('uiBrewHelper').checkIfBeanPackageIsConsumed,
      },
      {
        name: 'the statistics of the fields used',
        fails: () => service('uiBrewHelper').logUsedBrewParameters,
      },
      {
        name: 'the statistics of the brew',
        fails: () => service('uiAnalytics').trackBulkEvents,
        later: true,
      },
    ];

    for (const { name, fails, later } of steps) {
      it(`leaves the brew saved and the form closed: ${name}`, async () => {
        spyOn(Brew.prototype, 'getBeans').and.returnValue([
          { config: { uuid: 'unopened' }, openDate: '' } as Bean,
        ]);
        component = createComponent(true);
        Object.assign(component, {
          hide_toast_message: false,
          visualizerService: spies('VisualizerService', ['uploadToVisualizer']),
          uiHealthKit: spies('UIHealthKit', ['trackCaffeineConsumption']),
          beanCommands: spies('BeanCommands', ['setOpenDate']),
        });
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
        expect(uiToast.showInfoToast).toHaveBeenCalledOnceWith(
          'TOAST_BREW_ADDED_SUCCESSFULLY',
        );
        expect(service('uiAlert').showMessage).not.toHaveBeenCalled();
        expect(
          service('uiAlert').showMessageWithDetails,
        ).not.toHaveBeenCalled();
        expect(dismiss).toHaveBeenCalledTimes(1);
        // The steps after it still run, and the log tells what failed.
        for (const step of steps) {
          expect(step.fails()).withContext(step.name).toHaveBeenCalled();
        }
        expect(service('uiLog').error).toHaveBeenCalledOnceWith(
          jasmine.any(String),
          failure,
        );
      });
    }

    it('closes the form without waiting for the upload', async () => {
      const upload = jasmine
        .createSpy('uploadToVisualizer')
        .and.returnValue(new Promise(() => undefined));
      component = createComponent(true);
      Object.assign(component, {
        visualizerService: { uploadToVisualizer: upload },
      });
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
      getByUUID: () => ({
        use_custom_parameters: true,
        manage_parameters: { set_custom_brew_time: setCustomBrewTime },
      }),
    });

    it('is stored when the preparation with its own parameters shows it, whatever the settings say', async () => {
      component = createComponent(false);
      Object.assign(component, {
        uiPreparationStorage: preparationWithOwnParameters(true),
      });

      await component.finish();

      const [stored] = brewStorage.getAllEntries();
      expect(stored.config.unix_timestamp).toBe(moment(CUSTOM_DATE).unix());
    });

    it('gives way to the save time when the preparation with its own parameters hides it', async () => {
      component = createComponent(true);
      Object.assign(component, {
        uiPreparationStorage: preparationWithOwnParameters(false),
      });
      const savedAfter = Math.floor(Date.now() / 1000);

      await component.finish();

      const [stored] = brewStorage.getAllEntries();
      expect(stored.config.unix_timestamp).toBeGreaterThanOrEqual(savedAfter);
    });

    it('keeps the time of an imported shot, also while the field is hidden', async () => {
      component = createComponent(true);
      Object.assign(component, {
        uiPreparationStorage: preparationWithOwnParameters(false),
      });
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
      setOpenDate = jasmine.createSpy('setOpenDate').and.resolveTo(true);
    });

    function withOpenDateField(shown: boolean, customDate = CUSTOM_DATE) {
      component = createComponent(false);
      brewing.customCreationDate = customDate;
      component.settings.bean_manage_parameters.openDate = shown;
      Object.assign(component, { beanCommands: { setOpenDate } });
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
      component = createComponent(false);
      component.settings.track_caffeine_consumption = active;
      trackCaffeineConsumption = jasmine.createSpy('trackCaffeineConsumption');
      Object.assign(component, { uiHealthKit: { trackCaffeineConsumption } });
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

  it('pauses a running timer before it stores the brew', async () => {
    let writesBeforePause = -1;
    const pauseTimer = jasmine
      .createSpy('pauseTimer')
      .and.callFake(
        () => (writesBeforePause = mockUIStorage.set.calls.count()),
      );
    brewing.timer = { isTimerRunning: () => true, pauseTimer };
    component = createComponent(false);

    await component.finish();

    expect(pauseTimer).toHaveBeenCalledOnceWith(STOP_TO_SAVE);
    expect(writesBeforePause).toBe(0);
    expect(mockUIStorage.set.calls.count()).toBe(1);
  });

  describe('automatic upload to Visualizer', () => {
    let uploadToVisualizer: jasmine.Spy;

    const withUpload = (): void => {
      component = createComponent(true);
      component.settings.visualizer_active = true;
      component.settings.visualizer_upload_automatic = true;
      uploadToVisualizer = jasmine.createSpy('uploadToVisualizer');
      Object.assign(component, { visualizerService: { uploadToVisualizer } });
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
      brewing.brewBrewingGraphEl.flow_profile_raw.weight = [];
      withUpload();

      await component.finish();

      expect(uploadToVisualizer).not.toHaveBeenCalled();
    });
  });
});
