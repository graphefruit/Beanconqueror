import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { Mill } from '../../../classes/mill/mill';
import { Settings } from '../../../classes/settings/settings';
import { IMill } from '../../../interfaces/mill/iMill';
import { RequiredFields } from '../../../services/a11y/required-fields.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { UIImage } from '../../../services/uiImage';
import { UIMillHelper } from '../../../services/uiMillHelper';
import { UIMillStorage } from '../../../services/uiMillStorage';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { UIToast } from '../../../services/uiToast';
import { BeanStore } from '../../../stores/beans/bean.store';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { DeleteCommands } from '../../../stores/delete-commands';
import { MillActionRunner } from '../../../stores/mills/mill-action-runner';
import { MillStore } from '../../../stores/mills/mill.store';
import { BackupCommands } from '../../../stores/settings/backup-commands';
import { SettingsCommands } from '../../../stores/settings/settings-commands';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { MemoryDatabase } from '../../../test-utils/memory-database';
import { MillAddComponent } from '../mill-add/mill-add.component';
import { MillEditComponent } from '../mill-edit/mill-edit.component';

function storedMill(uuid: string, fields: Partial<IMill> = {}): IMill {
  const mill = new Mill();
  Object.assign(mill, fields);
  mill.config.uuid = uuid;
  mill.config.unix_timestamp = 1_700_000_000;
  return JSON.parse(JSON.stringify(mill)) as IMill;
}

/**
 * The writes of the grinder forms and card, through the grinder store into
 * the real grinder storage. A failed save leaves the stored grinder and the
 * one in memory as they were, the user gets one message and no success.
 */
describe('Saving grinders', () => {
  let db: MemoryDatabase;
  let storage: UIMillStorage;
  let showInfoToast: jasmine.Spy;
  let showMessage: jasmine.Spy;
  let report: jasmine.Spy;
  let dismiss: jasmine.Spy;
  let deleteRemovedPhotos: jasmine.Spy;
  let trackEvent: jasmine.Spy;
  let saveSettings: jasmine.Spy;
  let resetFilters: jasmine.Spy;
  let showUndoToast: jasmine.Spy;

  const stored = () => db.values.get('MILL') as IMill[];
  /** Messages the user got: from the storage and from the caller. */
  const messages = () =>
    (UIAlert.getInstance().showMessage as jasmine.Spy).calls.count() +
    showMessage.calls.count();

  function editForm(uuid: string): MillEditComponent {
    const fixture = TestBed.createComponent(MillEditComponent);
    fixture.componentRef.setInput(
      'mill',
      TestBed.inject(MillStore)
        .entries()
        .find((mill) => mill.config.uuid === uuid),
    );
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  beforeEach(async () => {
    db = new MemoryDatabase();
    showInfoToast = jasmine.createSpy('showInfoToast');
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    report = jasmine.createSpy('report').and.resolveTo();
    dismiss = jasmine.createSpy('dismiss');
    deleteRemovedPhotos = jasmine
      .createSpy('deleteRemovedPhotos')
      .and.resolveTo();
    trackEvent = jasmine.createSpy('trackEvent');
    saveSettings = jasmine.createSpy('saveSettings').and.resolveTo();
    resetFilters = jasmine.createSpy('resetFilters').and.resolveTo(true);
    showUndoToast = jasmine.createSpy('showUndoToast').and.resolveTo(false);
    const settings = new Settings();
    TestBed.configureTestingModule({
      providers: [
        ...db.providers(),
        { provide: UIToast, useValue: { showInfoToast, showUndoToast } },
        { provide: SettingsCommands, useValue: { resetFilters } },
        { provide: BackupCommands, useValue: {} },
        { provide: UIAlert, useValue: { showMessage } },
        { provide: ModalController, useValue: { dismiss } },
        { provide: UIImage, useValue: { deleteRemovedPhotos } },
        {
          provide: UIAnalytics,
          useValue: { trackEvent, trackContentImpression: () => undefined },
        },
        { provide: RequiredFields, useValue: { report } },
        {
          provide: UISettingsStorage,
          useValue: { getSettings: () => settings, saveSettings },
        },
        {
          provide: SettingsStore,
          useValue: { settings: signal(new Settings()) },
        },
        { provide: BeanStore, useValue: { byUuid: signal(new Map()) } },
        { provide: BrewUsageStore, useValue: { byMill: signal(new Map()) } },
        { provide: DeleteCommands, useValue: {} },
        { provide: UIMillHelper, useValue: {} },
        { provide: UIBrewHelper, useValue: {} },
      ],
    });
    // Not rendered: saving does not go through the template.
    for (const component of [MillAddComponent, MillEditComponent]) {
      TestBed.overrideComponent(component, {
        set: { template: '', imports: [] },
      });
    }
    db.values.set('MILL', [
      storedMill('a', { name: 'Hand', note: 'old' }),
      storedMill('b', { name: 'Electric', finished: true }),
    ]);
    storage = TestBed.inject(UIMillStorage);
    await storage.initializeStorage();
  });

  describe('in the add form', () => {
    function form(hideToast = false): MillAddComponent {
      const fixture = TestBed.createComponent(MillAddComponent);
      fixture.componentRef.setInput('hide_toast_message', hideToast);
      fixture.detectChanges();
      fixture.componentInstance.data.name = 'New';
      return fixture.componentInstance;
    }

    it('stores the grinder, tells of it and closes', async () => {
      const add = form();

      await add.addMill();

      expect(stored().map((mill) => mill.name)).toEqual([
        'Hand',
        'Electric',
        'New',
      ]);
      expect(stored()[2].has_timer).toBeFalse();
      expect(stored()[2].has_adjustable_speed).toBeFalse();
      expect(showInfoToast).toHaveBeenCalledOnceWith(
        'TOAST_MILL_ADDED_SUCCESSFULLY',
      );
      expect(dismiss).toHaveBeenCalledOnceWith(
        { dismissed: true },
        undefined,
        MillAddComponent.COMPONENT_ID,
      );
    });

    it('closes without telling when the opener asked for it', async () => {
      await form(true).addMill();

      expect(stored().length).toBe(3);
      expect(showInfoToast).not.toHaveBeenCalled();
      expect(dismiss).toHaveBeenCalledTimes(1);
    });

    it('stores nothing and asks for the name when it is missing', async () => {
      const add = form();
      add.data.name = '';

      await add.addMill();

      expect(stored().length).toBe(2);
      expect(report).toHaveBeenCalledTimes(1);
      expect(dismiss).not.toHaveBeenCalled();
    });

    it('stays open with one message when the grinder could not be saved', async () => {
      db.failingWrites.add('MILL');
      const add = form();

      await add.addMill();

      expect(stored().length).toBe(2);
      expect(storage.getAllEntries().length).toBe(2);
      expect(messages()).toBe(1);
      expect(showInfoToast).not.toHaveBeenCalled();
      expect(dismiss).not.toHaveBeenCalled();
      expect(add.data.name).toBe('New');
    });
  });

  describe('in the edit form', () => {
    it('edits a copy of the grinder and stores it', async () => {
      const edit = editForm('a');
      edit.data.name = 'Hand v2';

      expect(TestBed.inject(MillStore).entries()[0].name).toBe('Hand');
      expect(edit.data).toBeInstanceOf(Mill);

      await edit.editMill({ valid: true });

      expect(stored()[0].name).toBe('Hand v2');
      expect(stored()[0].note).toBe('old');
      expect(deleteRemovedPhotos).toHaveBeenCalledOnceWith(edit.data);
      expect(showInfoToast).toHaveBeenCalledOnceWith(
        'TOAST_MILL_EDITED_SUCCESSFULLY',
      );
      expect(dismiss).toHaveBeenCalledTimes(1);
    });

    it('stores nothing when the form is not valid', async () => {
      const edit = editForm('a');
      const writes = db.writes('MILL');

      await edit.editMill({ valid: false });

      expect(db.writes('MILL')).toBe(writes);
      expect(report).toHaveBeenCalledTimes(1);
    });

    it('stays open with one message and keeps the photos when the grinder could not be saved', async () => {
      const edit = editForm('a');
      edit.data.name = 'Lost';
      db.failingWrites.add('MILL');

      await edit.editMill({ valid: true });

      expect(stored()[0].name).toBe('Hand');
      expect(storage.getByUUID('a').name).toBe('Hand');
      expect(TestBed.inject(MillStore).entries()[0].name).toBe('Hand');
      expect(messages()).toBe(1);
      expect(deleteRemovedPhotos).not.toHaveBeenCalled();
      expect(showInfoToast).not.toHaveBeenCalled();
      expect(dismiss).not.toHaveBeenCalled();
      expect(edit.data.name).toBe('Lost');
    });

    it('tells once when the grinder is gone meanwhile', async () => {
      const edit = editForm('a');
      db.values.set('MILL', [stored()[1]]);
      await storage.initializeStorage();

      await edit.editMill({ valid: true });

      expect(stored().length).toBe(1);
      expect(messages()).toBe(1);
      expect(showInfoToast).not.toHaveBeenCalled();
    });
  });

  describe('on the card', () => {
    const HAND = { uuid: 'a', name: 'Hand' };

    it('archives the grinder and offers to take it back', async () => {
      expect(await TestBed.inject(MillActionRunner).archive(HAND)).toBeTrue();

      expect(stored()[0].finished).toBeTrue();
      expect(resetFilters).toHaveBeenCalledTimes(1);
      expect(showUndoToast).toHaveBeenCalledOnceWith('MILL_ARCHIVED_UNDO', {
        name: 'Hand',
      });
    });

    it('tells of the failed save only and leaves the grinder current', async () => {
      db.failingWrites.add('MILL');

      expect(await TestBed.inject(MillActionRunner).archive(HAND)).toBeFalse();

      expect(stored()[0].finished).toBeFalse();
      expect(storage.getByUUID('a').finished).toBeFalse();
      expect(TestBed.inject(MillStore).entries()[0].finished).toBeFalse();
      expect(messages()).toBe(1);
      expect(showUndoToast).not.toHaveBeenCalled();
      expect(resetFilters).not.toHaveBeenCalled();
    });
  });
});
