import { ProviderToken, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { Brew } from '../../../../classes/brew/brew';
import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { Settings } from '../../../../classes/settings/settings';
import { BrewBrewingComponent } from '../../../../components/brews/brew-brewing/brew-brewing.component';
import { BrewTrackingService } from '../../../../services/brewTracking/brew-tracking.service';
import { CoffeeBluetoothDevicesService } from '../../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBrewHelper } from '../../../../services/uiBrewHelper';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { UIImage } from '../../../../services/uiImage';
import { UILog } from '../../../../services/uiLog';
import { UIPreparationHelper } from '../../../../services/uiPreparationHelper';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { UIToast } from '../../../../services/uiToast';
import { VisualizerService } from '../../../../services/visualizerService/visualizer-service.service';
import { BrewCommands } from '../../../../stores/brews/brew-commands';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { stub } from '../../brew-add/__tests__/brew-add-stubs';
import { BrewEditComponent } from '../brew-edit.component';
import { brewEditStubs } from './brew-edit-stubs';

describe('BrewEditComponent flow profile file', () => {
  const STORED_PATH = 'brews/brew-1_flow_profile.json';
  let component: BrewEditComponent;
  let uiFileHelper: jasmine.SpyObj<any>;
  let uiImage: jasmine.SpyObj<any>;
  let brewCommands: jasmine.SpyObj<any>;
  let brewBrewing: jasmine.SpyObj<any>;
  let modalController: jasmine.SpyObj<any>;
  let uiAlert: jasmine.SpyObj<
    Pick<UIAlert, 'showMessage' | 'showMessageWithDetails'>
  >;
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
      return Promise.resolve('brews/' + _uuid + '_flow_profile.new.json');
    });
    component = TestBed.runInInjectionContext(() => new BrewEditComponent());
    component.brew = stored;
    component.brewBrewing = brewBrewing;
    component.ngOnInit();
    spyOn(component.data, 'getPreparation').and.returnValue({} as any);
  }

  /** A service of the form that a test reads. */
  function service(token: ProviderToken<unknown>): Record<string, jasmine.Spy> {
    return TestBed.inject(token) as Record<string, jasmine.Spy>;
  }

  beforeEach(() => {
    calls = [];
    storedFlowProfile = undefined;
    uiFileHelper = jasmine.createSpyObj('UIFileHelper', [
      'deleteInternalFile',
      'renameInternalFile',
      'replaceInternalFileFromText',
    ]);
    uiFileHelper.deleteInternalFile.and.callFake((_path: string) => {
      calls.push('delete ' + _path);
      return Promise.resolve();
    });
    uiFileHelper.renameInternalFile.and.callFake(
      (_from: string, _to: string) => {
        calls.push(`move ${_from} to ${_to}`);
        return Promise.resolve();
      },
    );
    uiImage = jasmine.createSpyObj('UIImage', {
      deleteRemovedPhotos: Promise.resolve(),
    });
    brewCommands = jasmine.createSpyObj('BrewCommands', ['update']);
    brewCommands.update.and.callFake((_brew: Brew) => {
      calls.push('store');
      storedFlowProfile = _brew.flow_profile;
      return Promise.resolve(true);
    });
    modalController = jasmine.createSpyObj('ModalController', ['dismiss']);
    uiAlert = jasmine.createSpyObj('UIAlert', {
      showMessage: Promise.resolve(),
      showMessageWithDetails: Promise.resolve(),
      hideLoadingSpinner: Promise.resolve(),
      isLoadingSpinnerShown: false,
    });
    const settings = new Settings();
    const spies = (token: { name: string }, ...methods: string[]) =>
      stub(token, jasmine.createSpyObj(token.name, methods));
    TestBed.configureTestingModule({
      providers: [
        ...brewEditStubs(),
        stub(UISettingsStorage, { getSettings: () => settings }),
        stub(SettingsStore, { settings: () => settings }),
        stub(UIFileHelper, uiFileHelper),
        stub(UIImage, uiImage),
        stub(BrewCommands, brewCommands),
        stub(ModalController, modalController),
        stub(UIAlert, uiAlert),
        stub(CoffeeBluetoothDevicesService, { getScale: (): null => null }),
        spies(UILog, 'error'),
        spies(UIBrewHelper, 'cleanInvisibleBrewData'),
        spies(UIPreparationHelper, 'doMachineSpecificSyncs'),
        spies(BrewTrackingService, 'trackBrew'),
        spies(UIToast, 'showInfoToast'),
        spies(UIAnalytics, 'trackEvent'),
        spies(VisualizerService, 'uploadToVisualizer'),
      ],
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

    expect(brewBrewing.saveFlowProfile).toHaveBeenCalledOnceWith(
      'brew-1',
      true,
    );
    expect(storedFlowProfile).toBe(STORED_PATH);
    expect(calls).toEqual([
      'write',
      'store',
      `move brews/brew-1_flow_profile.new.json to ${STORED_PATH}`,
    ]);
  });

  it('removes the file when the new graph could not be written, and says so', async () => {
    resetGraph();
    graph.flow_profile_raw = recordedFlow();
    brewBrewing.saveFlowProfile.and.rejectWith(new Error('disk full'));

    await component.updateBrew();

    expect(storedFlowProfile).toBe('');
    expect(calls).toEqual(['store', 'delete ' + STORED_PATH]);
    expect(uiAlert.showMessage).toHaveBeenCalledOnceWith(
      'BREW_GRAPH_NOT_SAVED',
      'CARE',
      undefined,
      true,
    );
    expect(uiAlert.showMessage).toHaveBeenCalledBefore(modalController.dismiss);
    expect(modalController.dismiss).toHaveBeenCalledTimes(1);
  });

  it('keeps the stored graph when the one of the form could not be written, and says so', async () => {
    brewBrewing.saveFlowProfile.and.rejectWith(new Error('disk full'));

    await component.updateBrew();

    expect(storedFlowProfile).toBe(STORED_PATH);
    expect(calls).toEqual(['store']);
    expect(uiAlert.showMessage).toHaveBeenCalledOnceWith(
      'BREW_GRAPH_NOT_SAVED',
      'CARE',
      undefined,
      true,
    );
    expect(modalController.dismiss).toHaveBeenCalledTimes(1);
  });

  it('writes nothing and says nothing in the browser, which has no files', async () => {
    brewBrewing.saveFlowProfile.and.resolveTo('');

    await component.updateBrew();

    expect(storedFlowProfile).toBe(STORED_PATH);
    expect(calls).toEqual(['store']);
    expect(uiAlert.showMessage).not.toHaveBeenCalled();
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

  describe('on the disk', () => {
    let files: Map<string, string>;
    const newGraph = () => JSON.stringify(graph.flow_profile_raw);

    beforeEach(() => {
      files = new Map([[STORED_PATH, 'stored graph']]);
      uiFileHelper.replaceInternalFileFromText.and.callFake(
        (_text: string, _path: string) => {
          files.set(_path, _text);
          return Promise.resolve();
        },
      );
      uiFileHelper.renameInternalFile.and.callFake(
        (_from: string, _to: string) => {
          if (!files.has(_from)) {
            return Promise.reject(new Error('no such file'));
          }
          files.set(_to, files.get(_from));
          files.delete(_from);
          return Promise.resolve();
        },
      );
      uiFileHelper.deleteInternalFile.and.callFake((_path: string) => {
        files.delete(_path);
        return Promise.resolve();
      });
      onDisk(STORED_PATH);
    });

    /** The edit form with the graph files of the real brew form. */
    function onDisk(_storedPath: string): void {
      createComponent(_storedPath);
      component.brewBrewing = Object.assign(
        Object.create(BrewBrewingComponent.prototype),
        {
          platform: { is: () => true },
          uiFileHelper,
          brewBrewingGraphEl: graph,
          creationDate: signal(brewBrewing.customCreationDate),
        },
      ) as BrewBrewingComponent;
    }

    const failures: Record<string, () => Promise<boolean>> = {
      'could not be stored': () => Promise.resolve(false),
      'could not be stored for an error': () =>
        Promise.reject(new Error('storage closed')),
    };
    for (const [name, update] of Object.entries(failures)) {
      it(`keeps brew and graph as they were when the brew ${name}`, async () => {
        resetGraph();
        graph.flow_profile_raw = recordedFlow();
        brewCommands.update.and.callFake(update);

        await component.updateBrew();

        expect([...files]).toEqual([[STORED_PATH, 'stored graph']]);
        expect(component.data.flow_profile).toBe('');
      });

      it(`leaves no first graph behind when the brew ${name}`, async () => {
        files.clear();
        onDisk('');
        graph.flow_profile_raw = recordedFlow();
        brewCommands.update.and.callFake(update);

        await component.updateBrew();

        expect([...files]).toEqual([]);
        expect(component.data.flow_profile).toBe('');
      });
    }

    it('replaces the stored graph only once the brew is stored', async () => {
      let whileStoring: string | undefined;
      brewCommands.update.and.callFake((_brew: Brew) => {
        whileStoring = files.get(STORED_PATH);
        storedFlowProfile = _brew.flow_profile;
        return Promise.resolve(true);
      });

      await component.updateBrew();

      expect(whileStoring).toBe('stored graph');
      expect(storedFlowProfile).toBe(STORED_PATH);
      expect([...files]).toEqual([[STORED_PATH, newGraph()]]);
      expect(uiAlert.showMessage).not.toHaveBeenCalled();
    });

    it('saves once when save is tapped again meanwhile, and misses no graph', async () => {
      await Promise.all([component.updateBrew(), component.updateBrew()]);

      expect(brewCommands.update).toHaveBeenCalledTimes(1);
      expect(uiAlert.showMessage).not.toHaveBeenCalled();
      expect([...files]).toEqual([[STORED_PATH, newGraph()]]);
      expect(modalController.dismiss).toHaveBeenCalledTimes(1);
    });

    it('stores the first graph of a brew under its name', async () => {
      files.clear();
      onDisk('');
      graph.flow_profile_raw = recordedFlow();

      await component.updateBrew();

      expect(storedFlowProfile).toBe(STORED_PATH);
      expect([...files]).toEqual([[STORED_PATH, newGraph()]]);
    });

    // A brew that is stored must never name a graph that is not there.
    it('needs no move for the first graph of a brew, so it is not lost where none succeeds', async () => {
      files.clear();
      onDisk('');
      graph.flow_profile_raw = recordedFlow();
      uiFileHelper.renameInternalFile.and.rejectWith(new Error('no access'));

      await component.updateBrew();

      expect(storedFlowProfile).toBe(STORED_PATH);
      expect([...files]).toEqual([[STORED_PATH, newGraph()]]);
      expect(uiAlert.showMessage).not.toHaveBeenCalled();
    });

    it('refers to no first graph when the save after a failed one has none', async () => {
      files.clear();
      onDisk('');
      graph.flow_profile_raw = recordedFlow();
      brewCommands.update.and.resolveTo(false);
      await component.updateBrew();
      graph.flow_profile_raw = new BrewFlow();
      brewCommands.update.and.callFake((_brew: Brew) => {
        storedFlowProfile = _brew.flow_profile;
        return Promise.resolve(true);
      });

      await component.updateBrew();

      expect(storedFlowProfile).toBe('');
      expect([...files]).toEqual([]);
    });

    it('says so when the new graph cannot take the place of the stored one, and uploads no other', async () => {
      uiFileHelper.renameInternalFile.and.rejectWith(new Error('disk full'));
      component.settings.visualizer_active = true;
      component.settings.visualizer_upload_automatic = true;

      await component.updateBrew();

      expect(
        service(VisualizerService).uploadToVisualizer,
      ).not.toHaveBeenCalled();
      expect(uiAlert.showMessage).toHaveBeenCalledOnceWith(
        'BREW_GRAPH_NOT_SAVED',
        'CARE',
        undefined,
        true,
      );
      expect(modalController.dismiss).toHaveBeenCalledTimes(1);
    });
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
    brewCommands.update.and.resolveTo(false);

    await component.updateBrew();

    expect(uiFileHelper.deleteInternalFile).not.toHaveBeenCalled();
  });

  it('deletes the photos removed in the form after the brew was stored', async () => {
    await component.updateBrew();

    expect(uiImage.deleteRemovedPhotos).toHaveBeenCalledOnceWith(
      component.data,
    );
    expect(brewCommands.update).toHaveBeenCalledBefore(
      uiImage.deleteRemovedPhotos,
    );
  });

  it('keeps the photos removed in the form when the brew could not be stored', async () => {
    brewCommands.update.and.resolveTo(false);

    await component.updateBrew();

    expect(uiImage.deleteRemovedPhotos).not.toHaveBeenCalled();
  });

  it('tells of success, tracks and closes when the brew was stored', async () => {
    await component.updateBrew();

    expect(service(UIToast).showInfoToast).toHaveBeenCalledOnceWith(
      'TOAST_BREW_EDITED_SUCCESSFULLY',
    );
    expect(service(BrewTrackingService).trackBrew).toHaveBeenCalledTimes(1);
    expect(service(UIAnalytics).trackEvent).toHaveBeenCalled();
    expect(modalController.dismiss).toHaveBeenCalledTimes(1);
    expect(uiAlert.showMessage).not.toHaveBeenCalled();
  });

  it('stays open with one message and tells, tracks and uploads nothing when the brew could not be stored', async () => {
    component.settings.visualizer_active = true;
    component.settings.visualizer_upload_automatic = true;
    service(UIAnalytics).trackEvent.calls.reset();
    brewCommands.update.and.resolveTo(false);

    await component.updateBrew();

    expect(uiAlert.showMessage).toHaveBeenCalledOnceWith(
      'STORAGE_SAVE_FAILED',
      undefined,
      undefined,
      true,
    );
    expect(service(UIToast).showInfoToast).not.toHaveBeenCalled();
    expect(service(BrewTrackingService).trackBrew).not.toHaveBeenCalled();
    expect(service(UIAnalytics).trackEvent).not.toHaveBeenCalled();
    expect(
      service(UIPreparationHelper).doMachineSpecificSyncs,
    ).not.toHaveBeenCalled();
    expect(
      service(VisualizerService).uploadToVisualizer,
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
    expect(brewCommands.update).not.toHaveBeenCalled();
    expect(uiFileHelper.deleteInternalFile).not.toHaveBeenCalled();
    expect(component.brew.flow_profile).toBe(STORED_PATH);
  });

  // Fields switched off since keep their values: editing empties nothing.
  it('keeps every value of the edited brew when saving', async () => {
    component.data.note = 'Sweet';
    component.data.rating = 4;

    await component.updateBrew();

    expect(service(UIBrewHelper).cleanInvisibleBrewData).not.toHaveBeenCalled();
    expect(brewCommands.update).toHaveBeenCalledWith(
      jasmine.objectContaining({ note: 'Sweet', rating: 4 }),
    );
  });
});
