import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { PreparationAddComponent } from '../../app/preparation/preparation-add/preparation-add.component';
import { PreparationCustomParametersComponent } from '../../app/preparation/preparation-custom-parameters/preparation-custom-parameters.component';
import { PreparationDetailPage } from '../../app/preparation/preparation-detail-page/preparation-detail.page';
import { PreparationEditToolComponent } from '../../app/preparation/preparation-edit-tool/preparation-edit-tool.component';
import { PreparationFormComponent } from '../../app/preparation/preparation-edit/preparation-form.component';
import { PreparationSortToolsComponent } from '../../app/preparation/preparation-sort-tools/preparation-sort-tools.component';
import { Brew } from '../../classes/brew/brew';
import { Preparation } from '../../classes/preparation/preparation';
import { PreparationTool } from '../../classes/preparation/preparationTool';
import { PreparationDeviceType } from '../../classes/preparationDevice';
import { BluetoothPreparationDevice } from '../../classes/preparationDevice/bluetoothPreparationDevice';
import { PreparationDevice } from '../../classes/preparationDevice/preparationDevice';
import { XeniaDevice } from '../../classes/preparationDevice/xenia/xeniaDevice';
import PREPARATION_TRACKING from '../../data/tracking/preparationTracking';
import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { DeepReadonly } from '../../stores/core/read-only';
import { UIAnalytics } from '../uiAnalytics';
import { UIPreparationHelper } from '../uiPreparationHelper';
import { UISettingsStorage } from '../uiSettingsStorage';
import { UIToast } from '../uiToast';

describe('UIPreparationHelper', () => {
  let create: jasmine.Spy;
  let dismissRole: string | undefined;
  let trackEvent: jasmine.Spy;
  let showInfoToast: jasmine.Spy;
  let helper: UIPreparationHelper;

  function method(
    type = PreparationDeviceType.NONE,
    device: { url?: string; bluetoothId?: string } = {},
  ): Preparation {
    const preparation = new Preparation();
    preparation.config.uuid = 'espresso';
    preparation.connectedPreparationDevice.type = type;
    Object.assign(preparation.connectedPreparationDevice, device);
    return preparation;
  }

  function stored(): DeepReadonly<IPreparation> {
    return JSON.parse(JSON.stringify(method())) as IPreparation;
  }

  beforeEach(() => {
    dismissRole = undefined;
    create = jasmine.createSpy('create').and.callFake(() =>
      Promise.resolve({
        present: () => Promise.resolve(),
        onWillDismiss: () => Promise.resolve({ role: dismissRole }),
      }),
    );
    trackEvent = jasmine.createSpy('trackEvent');
    showInfoToast = jasmine.createSpy('showInfoToast').and.resolveTo();
    TestBed.configureTestingModule({
      providers: [
        { provide: ModalController, useValue: { create } },
        { provide: HttpClient, useValue: {} },
        { provide: UIAnalytics, useValue: { trackEvent } },
        { provide: UIToast, useValue: { showInfoToast } },
        {
          provide: UISettingsStorage,
          useValue: { getSettings: () => ({ language: 'en' }) },
        },
      ],
    });
    helper = TestBed.inject(UIPreparationHelper);
  });

  it('is the instance the old code reaches statically', () => {
    expect(UIPreparationHelper.getInstance()).toBeInstanceOf(
      UIPreparationHelper,
    );
  });

  it('opens the dialog to add a method, telling it whether to toast', async () => {
    await helper.addPreparation(true);

    expect(create).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({
        component: PreparationAddComponent,
        id: PreparationAddComponent.COMPONENT_ID,
        componentProps: { hide_toast_message: true },
      }),
    );
  });

  it('opens the form for a method and for its copy', async () => {
    const open = spyOn(PreparationFormComponent, 'open').and.resolveTo();
    const entry = stored();

    await helper.editPreparation(entry);
    await helper.duplicatePreparation(entry);

    expect(open.calls.allArgs()).toEqual([
      [jasmine.anything(), { preparation: entry }],
      [jasmine.anything(), { copyOf: entry }],
    ]);
  });

  it('resolves whether the tool dialog stored the method', async () => {
    const preparation = method();
    const tool = new PreparationTool();

    expect(await helper.editPreparationTool(preparation, tool)).toBeFalse();
    dismissRole = 'saved';
    expect(await helper.editPreparationTool(preparation, tool)).toBeTrue();
    expect(create).toHaveBeenCalledWith(
      jasmine.objectContaining({
        component: PreparationEditToolComponent,
        componentProps: { preparation, preparationTool: tool },
      }),
    );
  });

  it('opens the sorting of the tools of a method', async () => {
    const preparation = method();

    await helper.sortPreparationTools(preparation);

    expect(create).toHaveBeenCalledOnceWith({
      component: PreparationSortToolsComponent,
      id: PreparationSortToolsComponent.COMPONENT_ID,
      componentProps: { preparation },
    });
  });

  it('loads the fields dialog of a method and hands it the method being added', async () => {
    const entry = stored();
    const adding = method();

    await helper.editCustomParameters(entry, adding);

    expect(trackEvent).toHaveBeenCalledOnceWith(
      PREPARATION_TRACKING.TITLE,
      PREPARATION_TRACKING.ACTIONS.CUSTOM_PARAMETERS,
    );
    expect(create).toHaveBeenCalledOnceWith({
      component: PreparationCustomParametersComponent,
      componentProps: { preparation: entry, adding, tab: 'form' },
      id: PreparationCustomParametersComponent.COMPONENT_ID,
    });
  });

  it('opens the fields dialog of a method at the tab of the card', async () => {
    const entry = stored();

    await helper.editCustomParameters(entry, undefined, 'card');

    expect(create).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({
        componentProps: { preparation: entry, adding: undefined, tab: 'card' },
      }),
    );
  });

  it('loads the detail of a method by its id', async () => {
    await helper.detailPreparation(stored());

    expect(create).toHaveBeenCalledOnceWith({
      component: PreparationDetailPage,
      id: PreparationDetailPage.COMPONENT_ID,
      componentProps: { uuid: 'espresso' },
    });
  });

  describe('the connected machine', () => {
    it('is none for a method without one', () => {
      expect(helper.getConnectedDevice(method())).toBeNull();
    });

    it('is a machine over the network only with its address', () => {
      expect(
        helper.getConnectedDevice(method(PreparationDeviceType.XENIA)),
      ).toBeNull();
      expect(
        helper.getConnectedDevice(
          method(PreparationDeviceType.XENIA, { url: 'http://xenia.local' }),
        ),
      ).toBeInstanceOf(XeniaDevice);
    });

    it('is a Bluetooth machine only with its id', () => {
      expect(
        helper.getConnectedDevice(method(PreparationDeviceType.MOVE2)),
      ).toBeNull();
      expect(
        helper.getConnectedDevice(
          method(PreparationDeviceType.MOVE2, { bluetoothId: 'AA:BB' }),
        ),
      ).toBeInstanceOf(BluetoothPreparationDevice);
    });

    it('is none for a type this version does not know', () => {
      expect(
        helper.getConnectedDevice(
          method('unknown' as PreparationDeviceType, { url: 'http://x' }),
        ),
      ).toBeNull();
    });
  });

  describe('the sync of a saved brew to the machine', () => {
    function brew(preparation: Preparation | undefined): Brew {
      return { getPreparation: () => preparation } as unknown as Brew;
    }

    function connected(sync: jasmine.Spy): void {
      spyOn(helper, 'getConnectedDevice').and.returnValue({
        syncBrew: sync,
      } as unknown as PreparationDevice);
    }

    it('tells the message of the machine', async () => {
      const sync = jasmine.createSpy('syncBrew').and.resolveTo('SYNCED');
      connected(sync);
      const saved = brew(method());

      await helper.doMachineSpecificSyncs(saved);

      expect(sync).toHaveBeenCalledOnceWith(saved, { language: 'en' });
      expect(showInfoToast).toHaveBeenCalledOnceWith('SYNCED');
    });

    it('stays quiet when the machine has nothing to tell', async () => {
      connected(jasmine.createSpy('syncBrew').and.resolveTo(undefined));

      await helper.doMachineSpecificSyncs(brew(method()));

      expect(showInfoToast).not.toHaveBeenCalled();
    });

    it('does nothing without a method or a ready machine', async () => {
      await helper.doMachineSpecificSyncs(brew(undefined));
      await helper.doMachineSpecificSyncs(brew(method()));
      await helper.doMachineSpecificSyncs(undefined);

      expect(showInfoToast).not.toHaveBeenCalled();
    });

    it('never fails the saved brew when the machine fails', async () => {
      connected(
        jasmine.createSpy('syncBrew').and.rejectWith(new Error('switched off')),
      );

      await expectAsync(
        helper.doMachineSpecificSyncs(brew(method())),
      ).toBeResolved();
      expect(showInfoToast).not.toHaveBeenCalled();
    });
  });
});
