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
import { BrewFollowUps } from '../brew-follow-ups';
import { BrewSaveRunner } from '../brew-save-runner';
import { FlowFiles } from '../flow-files';

/** The ways of saving have specs of their own, with the real forms. */
describe('BrewSaveRunner', () => {
  let add: jasmine.Spy;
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
    TestBed.configureTestingModule({
      providers: [
        { provide: BrewCommands, useValue: { add } },
        { provide: BrewFollowUps, useValue: {} },
        { provide: FlowFiles, useValue: {} },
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
});
