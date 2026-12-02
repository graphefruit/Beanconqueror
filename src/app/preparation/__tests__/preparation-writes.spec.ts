// Loaded first: preparation.ts and this helper import each other through the
// brew detail page, which needs the finished Preparation class on load.
import '../../../services/uiPreparationHelper';

import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { Preparation } from '../../../classes/preparation/preparation';
import { Settings } from '../../../classes/settings/settings';
import { StorageClass } from '../../../classes/storageClass';
import { PreparationInformationCardComponent } from '../../../components/preparation-information-card/preparation-information-card.component';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { RequiredFields } from '../../../services/a11y/required-fields.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { UIHelper } from '../../../services/uiHelper';
import { UIImage } from '../../../services/uiImage';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { UIPreparationStorage } from '../../../services/uiPreparationStorage';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { UIToast } from '../../../services/uiToast';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { DeleteCommands } from '../../../stores/delete-commands';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { MemoryDatabase } from '../../../test-utils/memory-database';
import { PreparationAddTypeComponent } from '../preparation-add-type/preparation-add-type.component';
import { PreparationEditComponent } from '../preparation-edit/preparation-edit.component';

function storedPreparation(
  uuid: string,
  fields: Partial<IPreparation> = {},
): IPreparation {
  const preparation = new Preparation();
  Object.assign(preparation, fields);
  preparation.config.uuid = uuid;
  preparation.config.unix_timestamp = 1_700_000_000;
  return JSON.parse(JSON.stringify(preparation)) as IPreparation;
}

/**
 * The writes of the preparation forms and card, through the preparation
 * store into the real preparation storage. A failed save leaves the stored
 * method and the one in memory as they were, the user gets one message and
 * no success.
 */
describe('Saving preparation methods', () => {
  let db: MemoryDatabase;
  let storage: UIPreparationStorage;
  let showInfoToast: jasmine.Spy;
  let showMessage: jasmine.Spy;
  let report: jasmine.Spy;
  let dismiss: jasmine.Spy;
  let deleteRemovedPhotos: jasmine.Spy;
  let connectDevice: jasmine.Spy;
  let saveSettings: jasmine.Spy;

  const stored = () => db.values.get('PREPARATION') as IPreparation[];
  const entry = (uuid: string) =>
    TestBed.inject(PreparationStore)
      .entries()
      .find((preparation) => preparation.config.uuid === uuid);
  /** Messages the user got: from the storage and from the caller. */
  const messages = () =>
    (UIAlert.getInstance().showMessage as jasmine.Spy).calls.count() +
    showMessage.calls.count();

  beforeEach(async () => {
    db = new MemoryDatabase();
    showInfoToast = jasmine.createSpy('showInfoToast');
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    report = jasmine.createSpy('report').and.resolveTo();
    dismiss = jasmine.createSpy('dismiss');
    deleteRemovedPhotos = jasmine
      .createSpy('deleteRemovedPhotos')
      .and.resolveTo();
    connectDevice = jasmine.createSpy('connectDevice').and.resolveTo();
    saveSettings = jasmine.createSpy('saveSettings').and.resolveTo();
    const settings = new Settings();
    // The real copy, without what the helper needs for its dialogs.
    const helper = Object.assign(
      Object.create(UIPreparationHelper.prototype) as UIPreparationHelper,
      {
        uiHelper: {
          cloneData: (value: unknown) => StorageClass.cloneData(value),
        },
        translate: { instant: (key: string) => key },
        connectDevice,
      },
    );
    TestBed.configureTestingModule({
      providers: [
        ...db.providers(),
        { provide: UIToast, useValue: { showInfoToast } },
        { provide: UIAlert, useValue: { showMessage } },
        { provide: ModalController, useValue: { dismiss } },
        { provide: UIImage, useValue: { deleteRemovedPhotos } },
        {
          provide: UIAnalytics,
          useValue: {
            trackEvent: () => undefined,
            trackContentImpression: () => undefined,
          },
        },
        { provide: RequiredFields, useValue: { report } },
        {
          provide: UISettingsStorage,
          useValue: { getSettings: () => settings, saveSettings },
        },
        { provide: UIPreparationHelper, useValue: helper },
        {
          provide: BrewUsageStore,
          useValue: { byPreparation: () => new Map() },
        },
        { provide: DeleteCommands, useValue: {} },
        { provide: UIBrewHelper, useValue: {} },
        { provide: UIHelper, useValue: {} },
      ],
    });
    // Not rendered: saving does not go through the template.
    for (const component of [
      PreparationAddTypeComponent,
      PreparationEditComponent,
      PreparationInformationCardComponent,
    ]) {
      TestBed.overrideComponent(component, {
        set: { template: '', imports: [] },
      });
    }
    db.values.set('PREPARATION', [
      storedPreparation('a', {
        name: 'V60',
        note: 'old',
        type: PREPARATION_TYPES.V60,
      }),
      storedPreparation('b', { name: 'Jebena', finished: true }),
    ]);
    storage = TestBed.inject(UIPreparationStorage);
    await storage.initializeStorage();
  });

  describe('in the add form', () => {
    function form(
      type: PREPARATION_TYPES,
      hideToast = false,
    ): PreparationAddTypeComponent {
      const fixture = TestBed.createComponent(PreparationAddTypeComponent);
      fixture.componentRef.setInput('type', type);
      fixture.componentRef.setInput('hide_toast_message', hideToast);
      fixture.detectChanges();
      fixture.componentInstance.preparationForm = { valid: true } as never;
      return fixture.componentInstance;
    }

    it('stores the method of the chosen type, tells of it and closes', async () => {
      const add = form(PREPARATION_TYPES.V60);
      add.nextToolName = 'Kettle';
      add.addTool();

      await add.addPreparation();

      const added = stored()[2];
      expect(added.name).toBe('PREPARATION_TYPE_V60');
      expect(added.type).toBe(PREPARATION_TYPES.V60);
      expect(added.tools.map((tool) => tool.name)).toEqual(['Kettle']);
      expect(added.manage_parameters.coffee_first_drip_time).toBeFalse();
      expect(showInfoToast).toHaveBeenCalledOnceWith(
        'TOAST_PREPARATION_ADDED_SUCCESSFULLY',
      );
      expect(dismiss).toHaveBeenCalledOnceWith(
        { dismissed: true, added: true },
        undefined,
        PreparationAddTypeComponent.COMPONENT_ID,
      );
      expect(connectDevice).not.toHaveBeenCalled();
    });

    it('connects a machine as it was stored, without telling when the opener asked for it', async () => {
      const add = form(PREPARATION_TYPES.XENIA, true);

      await add.addPreparation();

      const added = stored()[2];
      expect(added.style_type).toBe(PREPARATION_STYLE_TYPE.ESPRESSO);
      expect(showInfoToast).not.toHaveBeenCalled();
      // The dialog gets the stored entry.
      expect(connectDevice).toHaveBeenCalledOnceWith(
        TestBed.inject(PreparationStore)
          .entries()
          .find((entry) => entry.config.uuid === added.config.uuid),
      );
      expect(added.manage_parameters.brew_beverage_quantity).toBeTrue();
    });

    it('opens the connection right after adding a method of a connectable machine only', async () => {
      const machines = [
        PREPARATION_TYPES.METICULOUS,
        PREPARATION_TYPES.XENIA,
        PREPARATION_TYPES.SANREMO_YOU,
        PREPARATION_TYPES.GAGGIUINO,
        PREPARATION_TYPES.MOVE2,
        PREPARATION_TYPES.GAGGIMATE,
      ];
      for (const type of Object.values(PREPARATION_TYPES)) {
        connectDevice.calls.reset();

        await form(type).addPreparation();

        expect(connectDevice.calls.count())
          .withContext(type)
          .toBe(machines.includes(type) ? 1 : 0);
      }
    });

    it('names a new method after its type, a method of its own stays unnamed', () => {
      expect(form(PREPARATION_TYPES.GAGGIMATE).data.name).toBe(
        'PREPARATION_TYPE_GAGGIMATE',
      );
      expect(form(PREPARATION_TYPES.GAGGIMATE).data.style_type).toBe(
        PREPARATION_STYLE_TYPE.ESPRESSO,
      );
      expect(form(PREPARATION_TYPES.CUSTOM_PREPARATION).data.name).toBe('');
    });

    it('stores nothing and asks for the name when the form is not valid', async () => {
      const add = form(PREPARATION_TYPES.CUSTOM_PREPARATION);
      add.preparationForm = { valid: false } as never;

      await add.addPreparation();

      expect(stored().length).toBe(2);
      expect(report).toHaveBeenCalledTimes(1);
      expect(dismiss).not.toHaveBeenCalled();
    });

    it('stays open with one message when the method could not be saved', async () => {
      db.failingWrites.add('PREPARATION');
      const add = form(PREPARATION_TYPES.XENIA);

      await add.addPreparation();

      expect(stored().length).toBe(2);
      expect(storage.getAllEntries().length).toBe(2);
      expect(TestBed.inject(PreparationStore).entries().length).toBe(2);
      expect(messages()).toBe(1);
      expect(showInfoToast).not.toHaveBeenCalled();
      expect(dismiss).not.toHaveBeenCalled();
      expect(connectDevice).not.toHaveBeenCalled();
      expect(add.data.name).toBe('PREPARATION_TYPE_XENIA');
    });
  });

  describe('in the edit form', () => {
    function editForm(uuid: string): PreparationEditComponent {
      const fixture = TestBed.createComponent(PreparationEditComponent);
      fixture.componentRef.setInput('preparation', entry(uuid));
      fixture.detectChanges();
      return fixture.componentInstance;
    }

    it('edits a copy of the method and stores it', async () => {
      const edit = editForm('a');
      edit.data().name = 'V60 02';
      edit.nextToolName = 'Scale';

      expect(entry('a').name).toBe('V60');
      expect(edit.data()).toBeInstanceOf(Preparation);

      await edit.edit({ valid: true });

      expect(stored()[0].name).toBe('V60 02');
      expect(stored()[0].note).toBe('old');
      expect(stored()[0].tools.map((tool) => tool.name)).toEqual(['Scale']);
      expect(deleteRemovedPhotos).toHaveBeenCalledOnceWith(edit.data());
      expect(showInfoToast).toHaveBeenCalledOnceWith(
        'TOAST_PREPARATION_EDITED_SUCCESSFULLY',
      );
      expect(dismiss).toHaveBeenCalledTimes(1);
    });

    it('stores nothing when the form is not valid', async () => {
      const edit = editForm('a');
      const writes = db.writes('PREPARATION');

      await edit.edit({ valid: false });

      expect(db.writes('PREPARATION')).toBe(writes);
      expect(report).toHaveBeenCalledTimes(1);
    });

    it('stays open with one message and keeps the photos when the method could not be saved', async () => {
      const edit = editForm('a');
      edit.data().name = 'Lost';
      db.failingWrites.add('PREPARATION');

      await edit.edit({ valid: true });

      expect(stored()[0].name).toBe('V60');
      expect(storage.getByUUID('a').name).toBe('V60');
      expect(entry('a').name).toBe('V60');
      expect(messages()).toBe(1);
      expect(deleteRemovedPhotos).not.toHaveBeenCalled();
      expect(showInfoToast).not.toHaveBeenCalled();
      expect(dismiss).not.toHaveBeenCalled();
      expect(edit.data().name).toBe('Lost');
    });

    it('stores an espresso method with the beverage quantity instead of the brew quantity', async () => {
      const edit = editForm('a');
      edit.data().type = PREPARATION_TYPES.PORTAFILTER;
      edit.typeChanged();

      await edit.edit({ valid: true });

      const [preparation] = stored();
      expect(preparation.style_type).toBe(PREPARATION_STYLE_TYPE.ESPRESSO);
      expect(preparation.manage_parameters.brew_beverage_quantity).toBeTrue();
      expect(preparation.manage_parameters.brew_quantity).toBeFalse();
    });

    it('splits the tools into current and archived ones', () => {
      const edit = editForm('a');
      edit.nextToolName = 'Kettle';
      edit.addTool();
      edit.nextToolName = 'Old filter';
      edit.addTool();
      edit.data().tools[1].archived = true;

      expect(edit.activeTools().map((tool) => tool.name)).toEqual(['Kettle']);
      expect(edit.archivedTools().map((tool) => tool.name)).toEqual([
        'Old filter',
      ]);
      expect(entry('a').tools).toEqual([]);
    });

    it('tells once when the method is gone meanwhile', async () => {
      const edit = editForm('a');
      db.values.set('PREPARATION', [stored()[1]]);
      await storage.initializeStorage();

      await edit.edit({ valid: true });

      expect(stored().length).toBe(1);
      expect(messages()).toBe(1);
      expect(showInfoToast).not.toHaveBeenCalled();
    });
  });

  describe('on the card', () => {
    function card(uuid: string): PreparationInformationCardComponent {
      const fixture = TestBed.createComponent(
        PreparationInformationCardComponent,
      );
      fixture.componentRef.setInput('preparation', entry(uuid));
      return fixture.componentInstance;
    }

    it('archives the method and tells of it', async () => {
      await card('a').archive();

      expect(stored()[0].finished).toBeTrue();
      expect(showInfoToast).toHaveBeenCalledOnceWith(
        'TOAST_PREPARATION_ARCHIVED_SUCCESSFULLY',
      );
      expect(saveSettings).toHaveBeenCalledTimes(1);
    });

    it('tells of the failed archiving only and leaves the method current', async () => {
      db.failingWrites.add('PREPARATION');
      const archived = card('a');

      await archived.archive();

      expect(stored()[0].finished).toBeFalse();
      expect(storage.getByUUID('a').finished).toBeFalse();
      expect(archived.preparation().finished).toBeFalse();
      expect(entry('a').finished).toBeFalse();
      expect(messages()).toBe(1);
      expect(showInfoToast).not.toHaveBeenCalled();
      expect(saveSettings).not.toHaveBeenCalled();
    });

    it('adds a copy of the method and tells of it', async () => {
      await card('a').repeatPreparation();

      const copy = stored()[2];
      expect(copy.name).toBe('COPY V60');
      expect(copy.config.uuid).not.toBe('a');
      expect(stored()[0].name).toBe('V60');
      expect(showInfoToast).toHaveBeenCalledOnceWith(
        'TOAST_PREPARATION_METHOD_REPEATED_SUCCESSFULLY',
      );
    });

    it('tells of the failed copy only', async () => {
      db.failingWrites.add('PREPARATION');

      await card('a').repeatPreparation();

      expect(stored().length).toBe(2);
      expect(storage.getAllEntries().length).toBe(2);
      expect(messages()).toBe(1);
      expect(showInfoToast).not.toHaveBeenCalled();
    });
  });
});
