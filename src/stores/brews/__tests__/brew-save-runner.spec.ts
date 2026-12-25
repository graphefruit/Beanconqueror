import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Brew } from '../../../classes/brew/brew';
import { Preparation } from '../../../classes/preparation/preparation';
import { Settings } from '../../../classes/settings/settings';
import { StorageClass } from '../../../classes/storageClass';
import { UIAlert } from '../../../services/uiAlert';
import { UILog } from '../../../services/uiLog';
import { advance, createMockUILog, useFakeClock } from '../../../test-utils';
import { SettingsStore } from '../../settings/settings.store';
import { BrewCommands } from '../brew-commands';
import { BrewFollowUps, type SavedBrew } from '../brew-follow-ups';
import { BrewSaveRunner, type BrewFormSave } from '../brew-save-runner';
import { FlowFiles } from '../flow-files';

/** The ways of saving have specs of their own, with the real forms. */
describe('BrewSaveRunner', () => {
  let add: jasmine.Spy;
  let update: jasmine.Spy;
  let followUps: { run: BrewFollowUps['run'] };
  let brew: Brew;
  let runner: BrewSaveRunner;

  // Fails a spec that leaves a timer behind.
  useFakeClock();

  beforeEach(() => {
    // Like the storage, it hands back a copy of what it stored.
    add = jasmine
      .createSpy('add')
      .and.callFake((entry: Brew) =>
        Promise.resolve({ entry: StorageClass.cloneData(entry), saved: true }),
      );
    update = jasmine.createSpy('update').and.resolveTo(true);
    followUps = { run: () => Promise.resolve() };
    TestBed.configureTestingModule({
      providers: [
        { provide: BrewCommands, useValue: { add, update } },
        { provide: BrewFollowUps, useValue: followUps },
        {
          provide: FlowFiles,
          useValue: { delete: () => Promise.resolve() },
        },
        {
          provide: UIAlert,
          useValue: {
            hideLoadingSpinner: () => Promise.resolve(),
            showMessage: () => Promise.resolve(),
          },
        },
        { provide: UILog, useValue: createMockUILog() },
        {
          provide: SettingsStore,
          useValue: { settings: signal(new Settings()) },
        },
      ],
    });
    runner = TestBed.inject(BrewSaveRunner);
    brew = Object.assign(new Brew(), { note: 'Sweet' });
    spyOn(Brew.prototype, 'getPreparation').and.returnValue(new Preparation());
  });

  const storedNote = () => (add.calls.mostRecent().args[0] as Brew).note;

  it('puts the lines about the shot of a brew without a note into it alone', async () => {
    for (const note of ['', null]) {
      brew.note = note;
      await runner.add({ brew, uuid: 'a', machineNotes: ['0: started'] });
      expect(storedNote()).toBe('0: started');
    }
  });

  describe('storing a brew with the log of its machine', () => {
    it('has the log in the note', async () => {
      const saved = await runner.add({
        brew,
        uuid: 'a',
        readMachineLog: () => Promise.resolve(['shot']),
      });

      expect(storedNote()).toBe('Sweet\r\n["shot"]');
      expect(saved.machineLogLost).toBeFalse();
      // What follows is not for the user: Visualizer gets no log.
      expect(saved.brew.note).toBe('Sweet');
    });

    it('has the lines about the shot between the note and the log, and what follows gets them', async () => {
      const saved = await runner.add({
        brew,
        uuid: 'a',
        machineNotes: ['0: started', '30: stopped'],
        readMachineLog: () => Promise.resolve(['shot']),
      });

      expect(storedNote()).toBe(
        'Sweet\r\n0: started\r\n30: stopped\r\n["shot"]',
      );
      expect(saved.brew.note).toBe('Sweet\r\n0: started\r\n30: stopped');
    });

    it('leaves the note of the form alone, so another try adds the log once', async () => {
      add.and.resolveTo({ entry: brew, saved: false });
      const toAdd = {
        brew,
        uuid: 'a',
        machineNotes: ['0: started'],
        readMachineLog: () => Promise.resolve(['shot']),
      };

      await runner.add(toAdd);
      await runner.add(toAdd);

      expect(brew.note).toBe('Sweet');
      expect(storedNote()).toBe('Sweet\r\n0: started\r\n["shot"]');
    });

    it('keeps the note as it is for a machine that has no log', async () => {
      const saved = await runner.add({
        brew,
        uuid: 'a',
        readMachineLog: () => Promise.resolve(undefined),
      });

      expect(storedNote()).toBe('Sweet');
      expect(saved.machineLogLost).toBeFalse();
    });

    it('waits five seconds for the machine, then stores the brew without it', async () => {
      const saving = runner.add({
        brew,
        uuid: 'a',
        readMachineLog: () => new Promise(() => undefined),
      });
      await advance(4999);
      expect(add).not.toHaveBeenCalled();

      await advance(1);

      expect((await saving).machineLogLost).toBeTrue();
      expect(storedNote()).toBe('Sweet');
    });
  });

  it('hands on whose photos the form of an edited brew has changed', async () => {
    const photos = { config: { uuid: 'a' }, attachments: ['photos/new.jpg'] };

    const saved = await runner.edit({ brew, photos });

    expect(update).toHaveBeenCalledTimes(1);
    expect(saved?.photos).toBe(photos);
  });

  describe('saving the brew of a form', () => {
    const SAVED: SavedBrew = { brew: new Brew(), flowProfileLost: false };
    let order: string[];

    beforeEach(() => {
      order = [];
      followUps.run = async (_saved, way, closed) => {
        order.push(`steps after ${way}`);
        await closed;
        order.push('told');
      };
    });

    const formOf = (form: Partial<BrewFormSave> = {}): BrewFormSave => ({
      way: 'byHand',
      saving: signal(false),
      store: () => {
        order.push('stored');
        return Promise.resolve(SAVED);
      },
      close: () => order.push('closed'),
      ...form,
    });
    /** Its form takes a moment to leave. */
    const closesSlowly = async () => {
      order.push('closes');
      await new Promise((resolve) => setTimeout(resolve, 300));
      order.push('closed');
    };

    it('closes it once all that follows is done', async () => {
      await runner.saveForm(formOf());

      expect(order).toEqual(['stored', 'steps after byHand', 'told', 'closed']);
    });

    it('closes one that closes first as soon as the brew is stored, and tells the user behind it', async () => {
      const saving = runner.saveForm(
        formOf({ closesFirst: true, close: closesSlowly }),
      );
      await advance(299);
      expect(order).toEqual(['stored', 'closes', 'steps after byHand']);

      await advance(1);
      await saving;

      expect(order.slice(3)).toEqual(['closed', 'told']);
    });

    it('lets all follow also where a form that closes first does not close', async () => {
      const form = formOf({
        closesFirst: true,
        close: () => Promise.reject(new Error('overlay does not exist')),
      });

      await runner.saveForm(form);

      expect(order).toEqual(['stored', 'steps after byHand', 'told']);
      expect(form.saving()).toBeTrue();
    });

    it('stores it once, however often somebody asks for it', async () => {
      const form = formOf({ closesFirst: true });

      await Promise.all([runner.saveForm(form), runner.saveForm(form)]);
      await runner.saveForm(form);

      expect(order.filter((one) => one === 'stored').length).toBe(1);
    });

    it('leaves the form open where the brew was not stored', async () => {
      const form = formOf({
        closesFirst: true,
        store: () => Promise.resolve(undefined),
      });

      await runner.saveForm(form);

      expect(order).toEqual([]);
      expect(form.saving()).toBeFalse();
    });
  });
});
