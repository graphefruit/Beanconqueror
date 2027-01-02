import { signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { IonModalToken, ModalController, ModalOptions } from '@ionic/angular';

import { Mill } from '../../../classes/mill/mill';
import { Settings } from '../../../classes/settings/settings';
import { IGrindScale, IMill } from '../../../interfaces/mill/iMill';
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
import { MillCommands } from '../../../stores/mills/mill-commands';
import { MillDraft, withModel } from '../../../stores/mills/mill-form-rules';
import { MillStore } from '../../../stores/mills/mill.store';
import { BackupCommands } from '../../../stores/settings/backup-commands';
import { SettingsCommands } from '../../../stores/settings/settings-commands';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { AskedQuestions } from '../../../test-utils/asked-questions';
import { MemoryDatabase } from '../../../test-utils/memory-database';
import { MillFormComponent } from '../mill-form/mill-form.component';
import { ANSWERED_ROLE } from '../mill-form/mill-rebuilt-sheet.component';

/** The draft of a form; the form binds it, so tests set it directly. */
function draftOf(form: MillFormComponent): WritableSignal<MillDraft> {
  return form['draft'];
}

function save(form: MillFormComponent): Promise<void> {
  return form['save']();
}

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
  let modal: Pick<
    HTMLIonModalElement,
    'addEventListener' | 'removeEventListener'
  > & { dismiss: jasmine.Spy };
  let create: jasmine.Spy;
  let asked: AskedQuestions;
  let brews: unknown[];
  let deleteRemovedPhotos: jasmine.Spy;
  let trackEvent: jasmine.Spy;
  let saveSettings: jasmine.Spy;
  let resetFilters: jasmine.Spy;
  let showUndoToast: jasmine.Spy;

  const stored = () => db.entries<IMill>('MILL');
  /** Messages the user got: from the storage and from the caller. */
  const messages = () =>
    (UIAlert.getInstance().showMessage as jasmine.Spy).calls.count() +
    showMessage.calls.count();

  function editForm(uuid: string): MillFormComponent {
    const fixture = TestBed.createComponent(MillFormComponent);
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
    modal = {
      dismiss: jasmine.createSpy('dismiss').and.resolveTo(true),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    };
    asked = new AskedQuestions();
    create = jasmine
      .createSpy('create')
      .and.callFake((options: ModalOptions) => asked.create(options));
    brews = [];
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
        { provide: ModalController, useValue: { create } },
        { provide: IonModalToken, useValue: modal },
        {
          provide: UIImage,
          useValue: {
            deleteRemovedPhotos,
            deleteAddedPhotos: () => Promise.resolve(),
          },
        },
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
        {
          provide: BrewUsageStore,
          useValue: {
            byMill: signal(new Map()),
            storedBrewsOf: (_key: string, uuid: string) =>
              brews.filter((brew) => (brew as { mill: string }).mill === uuid),
          },
        },
        { provide: DeleteCommands, useValue: {} },
        { provide: UIMillHelper, useValue: {} },
        { provide: UIBrewHelper, useValue: {} },
      ],
    });
    // Not rendered: saving does not go through the template.
    TestBed.overrideComponent(MillFormComponent, {
      set: { template: '', templateUrl: undefined, imports: [] },
    });
    db.values.set('MILL', [
      storedMill('a', { name: 'Hand', note: 'old' }),
      storedMill('b', { name: 'Electric', finished: true }),
    ]);
    storage = TestBed.inject(UIMillStorage);
    await storage.initializeStorage();
  });

  describe('in the form for a new grinder', () => {
    function form(hideToast = false): MillFormComponent {
      const fixture = TestBed.createComponent(MillFormComponent);
      fixture.componentRef.setInput('hideToastMessage', hideToast);
      fixture.detectChanges();
      draftOf(fixture.componentInstance).update((draft) => ({
        ...draft,
        name: 'New',
      }));
      return fixture.componentInstance;
    }

    it('stores the grinder without speed and timer, tells of it and closes', async () => {
      const add = form();

      await save(add);

      expect(stored().map((mill) => mill.name)).toEqual([
        'Hand',
        'Electric',
        'New',
      ]);
      expect(stored()[2].has_timer).toBeFalse();
      expect(stored()[2].has_adjustable_speed).toBeFalse();
      expect(stored()[2].grind_scale).toBeUndefined();
      expect(showInfoToast).toHaveBeenCalledOnceWith(
        'TOAST_MILL_ADDED_SUCCESSFULLY',
      );
      expect(modal.dismiss).toHaveBeenCalledOnceWith(
        stored()[2].config.uuid,
        'saved',
      );
    });

    it('leaves telling of a grinder that can be connected to the wizard after it', async () => {
      const add = form();
      draftOf(add).update((draft) => withModel(draft, 'bookoo-motto-80'));

      await save(add);

      expect(stored()[2].has_adjustable_feed).toBeTrue();
      expect(stored()[2].has_adjustable_speed).toBeTrue();
      expect(showInfoToast).not.toHaveBeenCalled();
    });

    it('stores what the model filled in, with one write', async () => {
      const add = form();
      draftOf(add).update((draft) => withModel(draft, 'df64v'));
      const writes = db.writes('MILL');

      await save(add);

      expect(db.writes('MILL')).toBe(writes + 1);
      const mill = stored()[2];
      expect(mill.name).toBe('New');
      expect(mill.model).toBe('df64v');
      expect(mill.grind_scale).toEqual({
        kind: 'number',
        step: 1,
        min: 0,
        max: 90,
      });
      expect(mill.speed_range).toEqual({ min: 600, max: 1400, step: 50 });
    });

    it('closes without telling when the opener asked for it', async () => {
      await save(form(true));

      expect(stored().length).toBe(3);
      expect(showInfoToast).not.toHaveBeenCalled();
      expect(modal.dismiss).toHaveBeenCalledTimes(1);
    });

    it('stores nothing and asks for the name when it is missing', async () => {
      const add = form();
      draftOf(add).update((draft) => ({ ...draft, name: ' ' }));

      await save(add);

      expect(stored().length).toBe(2);
      expect(report).toHaveBeenCalledTimes(1);
      expect(modal.dismiss).not.toHaveBeenCalled();
    });

    it('stays open with one message when the grinder could not be saved', async () => {
      db.failingWrites.add('MILL');
      const add = form();

      await save(add);

      expect(stored().length).toBe(2);
      expect(storage.getAllEntries().length).toBe(2);
      expect(messages()).toBe(1);
      expect(showInfoToast).not.toHaveBeenCalled();
      expect(modal.dismiss).not.toHaveBeenCalled();
      expect(draftOf(add)().name).toBe('New');
    });

    it('closes at once without changes and asks before dropping changes', async () => {
      const add = TestBed.createComponent(MillFormComponent);
      add.detectChanges();

      await add.componentInstance.close();
      expect(asked.titles).toEqual([]);
      expect(modal.dismiss).toHaveBeenCalledOnceWith(undefined, 'closed');

      const changed = form();
      asked.atOnce = 'stay';
      await changed.close();
      expect(asked.titles).toEqual(['FORM_DISCARD_TITLE']);
      expect(modal.dismiss).toHaveBeenCalledTimes(1);
      expect(stored().length).toBe(2);
    });
  });

  describe('in the form of a grinder', () => {
    const CLICKS: IGrindScale = { kind: 'clicks', step: 1, min: 0, max: 40 };
    const RED_CLIX: IGrindScale = { ...CLICKS, max: 80, rc: true };

    function answer(data: unknown, role = ANSWERED_ROLE): void {
      create.and.resolveTo({
        present: () => Promise.resolve(),
        onDidDismiss: () => Promise.resolve({ data, role }),
      });
    }

    async function withBrews(): Promise<void> {
      db.values.set('MILL', [
        storedMill('a', { name: 'Hand', note: 'old', grind_scale: CLICKS }),
        storedMill('b', { name: 'Electric', finished: true }),
      ]);
      await storage.initializeStorage();
      brews = [
        { mill: 'a', grind_size: '24', config: { unix_timestamp: 1 } },
        { mill: 'a', grind_size: '70', config: { unix_timestamp: 2 } },
        { mill: 'b', grind_size: '3', config: { unix_timestamp: 3 } },
      ];
    }

    it('edits a copy of the grinder and stores it', async () => {
      const edit = editForm('a');
      draftOf(edit).update((draft) => ({ ...draft, name: 'Hand v2' }));

      expect(TestBed.inject(MillStore).entries()[0].name).toBe('Hand');

      await save(edit);

      expect(stored()[0].name).toBe('Hand v2');
      expect(stored()[0].note).toBe('old');
      expect(deleteRemovedPhotos).toHaveBeenCalledTimes(1);
      expect(showInfoToast).toHaveBeenCalledOnceWith(
        'TOAST_MILL_EDITED_SUCCESSFULLY',
      );
      expect(modal.dismiss).toHaveBeenCalledOnceWith(undefined, 'saved');
    });

    it('stores an older grinder as it was when nothing was changed', async () => {
      const before = structuredClone(stored()[1]);

      await save(editForm('b'));

      const { config, ...fields } = stored()[1];
      const { config: configBefore, ...fieldsBefore } = before;
      expect(fields).toEqual(fieldsBefore);
      expect(Object.keys(fields)).toEqual(Object.keys(fieldsBefore));
      expect(config.uuid).toBe(configBefore.uuid);
    });

    it('keeps the stored speeds of a Motto 80 and stores its bean feed once the model is chosen', async () => {
      const speed_range = { min: 300, max: 1500, step: 50 };
      const commands = TestBed.inject(MillCommands);
      await commands.edit('a', { model: 'bookoo-motto-80', speed_range });

      const renamed = editForm('a');
      draftOf(renamed).update((draft) => ({ ...draft, name: 'Motto' }));
      await save(renamed);

      expect(stored()[0].name).toBe('Motto');
      expect(stored()[0].speed_range).toEqual(speed_range);
      expect('has_adjustable_feed' in stored()[0]).toBeFalse();

      const chosen = editForm('a');
      draftOf(chosen).update((draft) => withModel(draft, 'bookoo-motto-80'));
      await save(chosen);

      expect(stored()[0].speed_range).toEqual({ ...speed_range, min: 500 });
      expect(stored()[0].has_adjustable_feed).toBeTrue();
    });

    it('writes only what was changed in it, so what was stored elsewhere since it opened stays', async () => {
      const edit = editForm('a');
      draftOf(edit).update((draft) => ({ ...draft, name: 'Hand v2' }));
      const commands = TestBed.inject(MillCommands);
      await commands.edit('a', { note: 'cleaned', attachments: ['new.jpg'] });
      await commands.archive('a');

      await save(edit);

      const { name, note, attachments, finished } = stored()[0];
      expect({ name, note, attachments, finished }).toEqual({
        name: 'Hand v2',
        note: 'cleaned',
        attachments: ['new.jpg'],
        finished: true,
      });
    });

    it('stores nothing when the name is missing', async () => {
      const edit = editForm('a');
      draftOf(edit).update((draft) => ({ ...draft, name: '' }));
      const writes = db.writes('MILL');

      await save(edit);

      expect(db.writes('MILL')).toBe(writes);
      expect(report).toHaveBeenCalledTimes(1);
    });

    it('asks nothing when the scale was free text', async () => {
      brews = [{ mill: 'a', grind_size: '24', config: { unix_timestamp: 1 } }];
      const edit = editForm('a');
      draftOf(edit).update((draft) => ({ ...draft, grind_scale: CLICKS }));

      await save(edit);

      expect(create).not.toHaveBeenCalled();
      expect(stored()[0].grind_scale).toEqual(CLICKS);
    });

    it('"Rebuilt" stores the new scale for the grinder and new burrs with a name only, in one write', async () => {
      await withBrews();
      const edit = editForm('a');
      draftOf(edit).update((draft) => ({ ...draft, grind_scale: RED_CLIX }));
      answer({ rebuilt: true, baseName: 'Original', name: 'Red Clix' });
      const writes = db.writes('MILL');

      await save(edit);

      expect(create).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({
          componentProps: {
            brews: 2,
            unfitting: 0,
            oldScale: 'MILL_SCALE_SUMMARY_CLICKS',
            askBaseName: true,
          },
        }),
      );
      expect(db.writes('MILL')).toBe(writes + 1);
      const mill = stored()[0];
      expect(mill.grind_scale).toEqual(RED_CLIX);
      expect(mill.burrs?.map((burr) => Object.keys(burr).sort())).toEqual([
        ['archived', 'config', 'name'],
        ['archived', 'config', 'installed_at', 'name'],
      ]);
      expect(mill.burrs?.map((burr) => burr.name)).toEqual([
        'Original',
        'Red Clix',
      ]);
      expect(mill.burrs?.[0].config.uuid).toBe('a');
    });

    it('asks once for a grinder with burrs, about the brews of all of them', async () => {
      await withBrews();
      const edit = editForm('a');
      draftOf(edit).update((draft) => ({
        ...draft,
        grind_scale: RED_CLIX,
        burrs: [
          {
            config: { uuid: 'a', unix_timestamp: 1 },
            name: 'Original',
            archived: false,
          },
          {
            config: { uuid: 'ssp', unix_timestamp: 2 },
            name: 'SSP',
            archived: false,
          },
        ],
      }));
      brews = [
        ...brews,
        {
          mill: 'a',
          mill_burr: 'ssp',
          grind_size: '90',
          config: { unix_timestamp: 4 },
        },
      ];
      answer({ rebuilt: false });

      await save(edit);

      expect(create).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({
          componentProps: jasmine.objectContaining({
            brews: 3,
            unfitting: 1,
            askBaseName: false,
          }),
        }),
      );
      expect(stored()[0].grind_scale).toEqual(RED_CLIX);
    });

    it('"No, only the scale corrected" stores the scale for all brews', async () => {
      await withBrews();
      const edit = editForm('a');
      draftOf(edit).update((draft) => ({
        ...draft,
        grind_scale: { ...CLICKS, max: 50 },
      }));
      answer({ rebuilt: false });

      await save(edit);

      expect(create).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({
          componentProps: jasmine.objectContaining({
            brews: 2,
            unfitting: 1,
            askBaseName: true,
          }),
        }),
      );
      expect(stored()[0].grind_scale?.max).toBe(50);
      expect(stored()[0].burrs).toBeUndefined();
    });

    it('cancelling "Rebuilt?" stores nothing and keeps the form open', async () => {
      await withBrews();
      const edit = editForm('a');
      draftOf(edit).update((draft) => ({ ...draft, grind_scale: RED_CLIX }));
      answer(undefined, 'cancel');
      const writes = db.writes('MILL');

      await save(edit);

      expect(db.writes('MILL')).toBe(writes);
      expect(modal.dismiss).not.toHaveBeenCalled();
      expect(draftOf(edit)().grind_scale).toEqual(RED_CLIX);
    });

    it('stays open with one message and keeps the photos when the grinder could not be saved', async () => {
      const edit = editForm('a');
      draftOf(edit).update((draft) => ({ ...draft, name: 'Lost' }));
      db.failingWrites.add('MILL');

      await save(edit);

      expect(stored()[0].name).toBe('Hand');
      expect(storage.getByUUID('a').name).toBe('Hand');
      expect(TestBed.inject(MillStore).entries()[0].name).toBe('Hand');
      expect(messages()).toBe(1);
      expect(deleteRemovedPhotos).not.toHaveBeenCalled();
      expect(showInfoToast).not.toHaveBeenCalled();
      expect(modal.dismiss).not.toHaveBeenCalled();
      expect(draftOf(edit)().name).toBe('Lost');
    });

    it('tells once when the grinder is gone meanwhile', async () => {
      const edit = editForm('a');
      db.values.set('MILL', [stored()[1]]);
      await storage.initializeStorage();

      await save(edit);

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
