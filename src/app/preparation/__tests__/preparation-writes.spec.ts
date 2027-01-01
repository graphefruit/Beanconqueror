// Loaded first: preparation.ts and this helper import each other through the
// brew detail page, which needs the finished Preparation class on load.
import '../../../services/uiPreparationHelper';

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { IonModalToken, ModalController } from '@ionic/angular';

import { Preparation } from '../../../classes/preparation/preparation';
import { Settings } from '../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { RequiredFields } from '../../../services/a11y/required-fields.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { UIHelper } from '../../../services/uiHelper';
import { UIImage } from '../../../services/uiImage';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { UIPreparationStorage } from '../../../services/uiPreparationStorage';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { UIToast } from '../../../services/uiToast';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { DeleteCommands } from '../../../stores/delete-commands';
import { PreparationActionRunner } from '../../../stores/preparations/preparation-action-runner';
import { PreparationCommands } from '../../../stores/preparations/preparation-commands';
import { PreparationDraft } from '../../../stores/preparations/preparation-form-rules';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { MemoryDatabase } from '../../../test-utils/memory-database';
import { PreparationFormComponent } from '../preparation-edit/preparation-form.component';
import { PreparationToolsComponent } from '../preparation-tools/preparation-tools.component';

/** What the tests use of the form. */
interface Form {
  draft: {
    (): PreparationDraft;
    update(change: (d: PreparationDraft) => PreparationDraft): void;
  };
  save(): Promise<void>;
  connect(): Promise<void>;
  close(): Promise<void>;
  manageTools(): Promise<void>;
  toggleTool(name: string): void;
}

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
 * The writes of the preparation forms, through the preparation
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
  let create: jasmine.Spy;
  let dismiss: jasmine.Spy;
  let modalDismiss: jasmine.Spy;
  let deleteRemovedPhotos: jasmine.Spy;
  let connectDevice: jasmine.Spy;
  let saveSettings: jasmine.Spy;

  const stored = () => db.entries<IPreparation>('PREPARATION');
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
    create = jasmine.createSpy('create');
    dismiss = jasmine.createSpy('dismiss');
    modalDismiss = jasmine.createSpy('modalDismiss').and.resolveTo(true);
    deleteRemovedPhotos = jasmine
      .createSpy('deleteRemovedPhotos')
      .and.resolveTo();
    connectDevice = jasmine.createSpy('connectDevice').and.resolveTo();
    saveSettings = jasmine.createSpy('saveSettings').and.resolveTo();
    const settings = new Settings();
    const helper = { connectDevice, duplicatePreparation: () => undefined };
    TestBed.configureTestingModule({
      providers: [
        ...db.providers(),
        {
          provide: UIToast,
          useValue: { showInfoToast, closeToast: () => undefined },
        },
        { provide: UIAlert, useValue: { showMessage } },
        { provide: ModalController, useValue: { create, dismiss } },
        {
          provide: UIImage,
          useValue: {
            deleteRemovedPhotos,
            deleteAddedPhotos: () => Promise.resolve(),
          },
        },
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
          useValue: { byPreparation: () => new Map(), storedBrewsOf: () => [] },
        },
        { provide: DeleteCommands, useValue: {} },
        {
          provide: PreparationActionRunner,
          useValue: { hidden: signal(new Set()) },
        },
        { provide: UIBrewHelper, useValue: {} },
        { provide: UIHelper, useValue: {} },
        {
          provide: SettingsStore,
          useValue: { settings: () => settings },
        },
        {
          provide: IonModalToken,
          useValue: {
            dismiss: modalDismiss,
            addEventListener: () => undefined,
          },
        },
      ],
    });
    // Not rendered: saving does not go through the template.
    for (const component of [
      PreparationFormComponent,
      PreparationToolsComponent,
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

  /** The form of a new method of `type`, of the method `uuid` or of a copy. */
  function form(
    props: {
      type?: PREPARATION_TYPES;
      preparation?: string;
      copyOf?: string;
      hideToastMessage?: boolean;
    } = {},
  ): Form {
    const fixture = TestBed.createComponent(PreparationFormComponent);
    if (props.type) {
      fixture.componentRef.setInput('type', props.type);
    }
    if (props.preparation) {
      fixture.componentRef.setInput('preparation', entry(props.preparation));
    }
    if (props.copyOf) {
      fixture.componentRef.setInput('copyOf', entry(props.copyOf));
    }
    fixture.componentRef.setInput(
      'hideToastMessage',
      props.hideToastMessage ?? false,
    );
    fixture.detectChanges();
    return fixture.componentInstance as never;
  }

  describe('in the form of a new method', () => {
    it('stores the method of the chosen type with the fields of its preset, tells of it and closes', async () => {
      const add = form({ type: PREPARATION_TYPES.V60 });
      add.toggleTool('Kettle');

      await add.save();

      const added = stored()[2];
      expect(added.name).toBe('PREPARATION_TYPE_V60');
      expect(added.type).toBe(PREPARATION_TYPES.V60);
      expect(added.tools.map((tool) => tool.name)).toEqual(['Kettle']);
      expect(added.use_custom_parameters).toBeTrue();
      expect(added.manage_parameters.coffee_first_drip_time).toBeFalse();
      expect(added.manage_parameters.brew_temperature).toBeTrue();
      expect(showInfoToast).toHaveBeenCalledOnceWith(
        'TOAST_PREPARATION_ADDED_SUCCESSFULLY',
      );
      expect(modalDismiss).toHaveBeenCalledOnceWith(undefined, 'saved');
      expect(connectDevice).not.toHaveBeenCalled();
    });

    it('connects a machine as it was stored, without telling when the opener asked for it', async () => {
      const add = form({
        type: PREPARATION_TYPES.XENIA,
        hideToastMessage: true,
      });

      await add.save();

      const added = stored()[2];
      expect(added.style_type).toBe(PREPARATION_STYLE_TYPE.ESPRESSO);
      expect(showInfoToast).not.toHaveBeenCalled();
      expect(connectDevice).toHaveBeenCalledOnceWith(entry(added.config.uuid));
      expect(added.manage_parameters.brew_beverage_quantity).toBeTrue();
      expect(added.manage_parameters.brew_quantity).toBeFalse();
    });

    it('goes on with connecting after adding a method of a connectable machine only', async () => {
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

        await form({ type }).save();

        expect(connectDevice.calls.count())
          .withContext(type)
          .toBe(machines.includes(type) ? 1 : 0);
      }
    });

    it('names a new method after its type, a method of its own stays unnamed', () => {
      const gaggimate = form({ type: PREPARATION_TYPES.GAGGIMATE }).draft();

      expect(gaggimate.name).toBe('PREPARATION_TYPE_GAGGIMATE');
      expect(gaggimate.style_type).toBe(PREPARATION_STYLE_TYPE.ESPRESSO);
      expect(
        form({ type: PREPARATION_TYPES.CUSTOM_PREPARATION }).draft().name,
      ).toBe('');
    });

    it('stores nothing and asks for the name when it has none', async () => {
      const add = form({ type: PREPARATION_TYPES.CUSTOM_PREPARATION });

      await add.save();

      expect(stored().length).toBe(2);
      expect(report).toHaveBeenCalledTimes(1);
      expect(modalDismiss).not.toHaveBeenCalled();
    });

    it('follows the template when "As template" was chosen', async () => {
      const add = form({ type: PREPARATION_TYPES.V60 });
      add.draft.update((draft) => ({ ...draft, preset: 'template' }));

      await add.save();

      expect(stored()[2].use_custom_parameters).toBeFalse();
    });

    it('stays open with one message when the method could not be saved', async () => {
      db.failingWrites.add('PREPARATION');
      const add = form({ type: PREPARATION_TYPES.XENIA });

      await add.save();

      expect(stored().length).toBe(2);
      expect(storage.getAllEntries().length).toBe(2);
      expect(TestBed.inject(PreparationStore).entries().length).toBe(2);
      expect(messages()).toBe(1);
      expect(showInfoToast).not.toHaveBeenCalled();
      expect(modalDismiss).not.toHaveBeenCalled();
      expect(connectDevice).not.toHaveBeenCalled();
      expect(add.draft().name).toBe('PREPARATION_TYPE_XENIA');
    });
  });

  describe('in the form of a stored method', () => {
    it('stores the changed fields and keeps all others', async () => {
      const edit = form({ preparation: 'a' });
      edit.draft.update((draft) => ({ ...draft, name: 'V60 02' }));
      edit.toggleTool('Scale');

      expect(entry('a').name).toBe('V60');

      await edit.save();

      expect(stored()[0].name).toBe('V60 02');
      expect(stored()[0].note).toBe('old');
      expect(stored()[0].tools.map((tool) => tool.name)).toEqual(['Scale']);
      expect(deleteRemovedPhotos).toHaveBeenCalledTimes(1);
      expect(showInfoToast).toHaveBeenCalledOnceWith(
        'TOAST_PREPARATION_EDITED_SUCCESSFULLY',
      );
      expect(modalDismiss).toHaveBeenCalledOnceWith(undefined, 'saved');
    });

    it('writes onto the method as stored now, so the fields saved meanwhile stay', async () => {
      const edit = form({ preparation: 'a' });
      await TestBed.inject(PreparationStore).update('a', (stored) => {
        stored.use_custom_parameters = true;
      });

      await edit.save();

      expect(stored()[0].use_custom_parameters).toBeTrue();
    });

    it('stores nothing without a name', async () => {
      const edit = form({ preparation: 'a' });
      edit.draft.update((draft) => ({ ...draft, name: '  ' }));
      const writes = db.writes('PREPARATION');

      await edit.save();

      expect(db.writes('PREPARATION')).toBe(writes);
      expect(report).toHaveBeenCalledTimes(1);
    });

    it('stays open with one message and keeps the photos when the method could not be saved', async () => {
      const edit = form({ preparation: 'a' });
      edit.draft.update((draft) => ({ ...draft, name: 'Lost' }));
      db.failingWrites.add('PREPARATION');

      await edit.save();

      expect(stored()[0].name).toBe('V60');
      expect(storage.getByUUID('a').name).toBe('V60');
      expect(entry('a').name).toBe('V60');
      expect(messages()).toBe(1);
      expect(deleteRemovedPhotos).not.toHaveBeenCalled();
      expect(showInfoToast).not.toHaveBeenCalled();
      expect(modalDismiss).not.toHaveBeenCalled();
      expect(edit.draft().name).toBe('Lost');
    });

    it('tells once when the method is gone meanwhile', async () => {
      const edit = form({ preparation: 'a' });
      db.values.set('PREPARATION', [stored()[1]]);
      await storage.initializeStorage();

      await edit.save();

      expect(stored().length).toBe(1);
      expect(messages()).toBe(1);
      expect(showInfoToast).not.toHaveBeenCalled();
    });
  });

  describe('once Undo of a deleted accessory is gone', () => {
    const tool = (name: string, uuid: string) => ({
      name,
      archived: false,
      config: { uuid, unix_timestamp: 1 },
    });
    const names = (preparation: Pick<IPreparation, 'tools'>) =>
      preparation.tools.map((one) => one.name);

    /** What the deletion does then: until then the accessory is stored. */
    async function deletePaper(): Promise<void> {
      const commands = TestBed.inject(PreparationCommands);
      expect(await commands.deleteTool('a', 'paper')).toBeTrue();
    }

    beforeEach(async () => {
      await TestBed.inject(UIBrewStorage).initializeStorage();
      await TestBed.inject(PreparationStore).update('a', (stored) => {
        stored.tools = [
          tool('Paper', 'paper'),
          tool('Cloth', 'cloth'),
          tool('Kettle', 'kettle'),
        ];
      });
    });

    it('stores only the order of the others when the order was open meanwhile', async () => {
      const fixture = TestBed.createComponent(PreparationToolsComponent);
      fixture.componentRef.setInput('uuid', 'a');
      await fixture.whenStable();
      const page = fixture.componentInstance as unknown as {
        sort(): Promise<void>;
      };
      const { tools } = stored()[0];
      create.and.resolveTo({
        present: () => Promise.resolve(),
        onWillDismiss: async () => {
          await deletePaper();
          await TestBed.inject(PreparationCommands).saveConnectedDevice(
            'a',
            (device) => ({ ...device, url: 'http://xenia' }),
          );
          return { data: [...tools].reverse() };
        },
      });

      await page.sort();

      expect(names(stored()[0])).toEqual(['Kettle', 'Cloth']);
      // The method stays as it is now, not as it was when the order opened.
      expect(stored()[0].connectedPreparationDevice.url).toBe('http://xenia');
    });

    it('does not store it again when its page opens a second time', async () => {
      create.and.resolveTo({
        present: () => Promise.resolve(),
        onWillDismiss: () => Promise.resolve({}),
      });
      const edit = form({ preparation: 'a' });
      // Deleted on the page, which was left while Undo was still offered.
      await edit.manageTools();
      await deletePaper();

      await edit.manageTools();

      expect(names(stored()[0])).toEqual(['Cloth', 'Kettle']);
      expect(names(edit.draft())).toEqual(['Cloth', 'Kettle']);
      // The user changed nothing, so closing does not ask.
      await edit.close();
      expect(modalDismiss).toHaveBeenCalledOnceWith(undefined, 'closed');
    });
  });

  describe('in the form of a copy', () => {
    it('adds the copy only on "Save", without the machine of the method', async () => {
      await TestBed.inject(PreparationStore).update('a', (stored) => {
        stored.connectedPreparationDevice.type = 'XENIA' as never;
        stored.connectedPreparationDevice.url = 'http://xenia';
        stored.attachments = ['photo.jpg'];
      });
      const copy = form({ copyOf: 'a' });

      expect(stored().length).toBe(2);
      expect(copy.draft().name).toBe('PREPARATION_FORM_COPY_NAME');

      await copy.save();

      const added = stored()[2];
      expect(added.config.uuid).not.toBe('a');
      expect(added.note).toBe('old');
      expect(added.connectedPreparationDevice.type).toBe('NONE' as never);
      expect(added.attachments).toEqual([]);
      expect(stored()[0].connectedPreparationDevice.url).toBe('http://xenia');
      expect(showInfoToast).toHaveBeenCalledOnceWith(
        'TOAST_PREPARATION_METHOD_REPEATED_SUCCESSFULLY',
      );
      expect(connectDevice).not.toHaveBeenCalled();
    });

    it('"Connect machine" adds the copy and connects it', async () => {
      await form({ copyOf: 'a' }).connect();

      expect(connectDevice).toHaveBeenCalledOnceWith(
        entry(stored()[2].config.uuid),
      );
    });

    it('tells of the failed copy only', async () => {
      db.failingWrites.add('PREPARATION');

      await form({ copyOf: 'a' }).save();

      expect(stored().length).toBe(2);
      expect(messages()).toBe(1);
      expect(showInfoToast).not.toHaveBeenCalled();
    });
  });
});
