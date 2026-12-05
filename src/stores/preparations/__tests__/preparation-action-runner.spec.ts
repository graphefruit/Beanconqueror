import { TestBed } from '@angular/core/testing';

import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIToast } from '../../../services/uiToast';
import { DeleteCommands } from '../../delete-commands';
import { DeleteChoice } from '../../delete-flow';
import { BackupCommands } from '../../settings/backup-commands';
import { SettingsCommands } from '../../settings/settings-commands';
import { PreparationActionRunner } from '../preparation-action-runner';
import { PreparationCommands } from '../preparation-commands';

describe('PreparationActionRunner', () => {
  const V60 = { uuid: 'p1', name: 'V60 02' };
  let steps: string[];
  let undo: boolean;
  let brews: number;
  let backedUp: boolean;
  let stored: boolean;
  let runner: PreparationActionRunner;

  function step<T>(name: string, result: () => T) {
    return () => {
      steps.push(name);
      return Promise.resolve(result());
    };
  }

  beforeEach(() => {
    steps = [];
    undo = false;
    brews = 0;
    backedUp = true;
    stored = true;
    const commands = jasmine.createSpyObj<PreparationCommands>(
      'PreparationCommands',
      ['archive', 'unarchive'],
    );
    commands.archive.and.callFake(step('archive', () => stored));
    commands.unarchive.and.callFake(step('unarchive', () => stored));
    const deletes = jasmine.createSpyObj<DeleteCommands>('DeleteCommands', [
      'brewCount',
      'deletePreparation',
    ]);
    deletes.brewCount.and.callFake(() => brews);
    deletes.deletePreparation.and.callFake(
      step('delete', () => 'deleted' as const),
    );
    const backup = jasmine.createSpyObj<BackupCommands>('BackupCommands', [
      'backupBeforeChange',
    ]);
    backup.backupBeforeChange.and.callFake(step('backup', () => backedUp));
    const settings = jasmine.createSpyObj<SettingsCommands>(
      'SettingsCommands',
      ['resetFilters'],
    );
    settings.resetFilters.and.callFake(step('filters reset', () => true));
    const toast = jasmine.createSpyObj<UIToast>('UIToast', [
      'showUndoToast',
      'announceUndone',
    ]);
    toast.showUndoToast.and.callFake((key, params) => {
      steps.push(`undo offered ${key} ${params.name}`);
      return Promise.resolve(undo);
    });
    toast.announceUndone.and.callFake(() => steps.push('undone said'));
    const alert = jasmine.createSpyObj<UIAlert>('UIAlert', [
      'showMessage',
      'withLoadingSpinner',
    ]);
    alert.showMessage.and.callFake((key) => {
      steps.push(`message ${key}`);
      return Promise.resolve();
    });
    alert.withLoadingSpinner.and.callFake(async (action) => {
      steps.push('spinner');
      return action();
    });
    TestBed.configureTestingModule({
      providers: [
        { provide: PreparationCommands, useValue: commands },
        { provide: DeleteCommands, useValue: deletes },
        { provide: BackupCommands, useValue: backup },
        { provide: SettingsCommands, useValue: settings },
        { provide: UIToast, useValue: toast },
        { provide: UIAlert, useValue: alert },
        {
          provide: UIAnalytics,
          useValue: {
            trackEvent: (title: string, action: string) =>
              steps.push(`track ${title} ${action}`),
          },
        },
      ],
    });
    runner = TestBed.inject(PreparationActionRunner);
  });

  /** Lets the toast, which the runner does not wait for, run its course. */
  async function settled(): Promise<void> {
    for (let i = 0; i < 10; i++) {
      await Promise.resolve();
    }
  }

  it('archives, resets the filters that may name the method and offers Undo', async () => {
    expect(await runner.archive(V60)).toBeTrue();
    await settled();

    expect(steps).toEqual([
      'track PREPARATION ARCHIVE',
      'archive',
      'filters reset',
      'undo offered PREPARATION_ARCHIVED_UNDO V60 02',
    ]);
  });

  it('brings an archived method back when Undo is chosen', async () => {
    undo = true;

    await runner.archive(V60);
    await settled();

    expect(steps.slice(-2)).toEqual(['unarchive', 'undone said']);
  });

  it('offers no Undo when archiving was not stored', async () => {
    stored = false;

    expect(await runner.archive(V60)).toBeFalse();
    await settled();

    expect(steps).toEqual([
      'track PREPARATION ARCHIVE',
      'archive',
      'message STORAGE_SAVE_FAILED',
    ]);
  });

  it('brings a method back, and archives it again on Undo', async () => {
    undo = true;

    expect(await runner.unarchive(V60)).toBeTrue();
    await settled();

    expect(steps).toEqual([
      'unarchive',
      'undo offered PREPARATION_UNARCHIVED_UNDO V60 02',
      'archive',
      'undone said',
    ]);
  });

  it('backs up before deleting a method without brews, then deletes after Undo is gone', async () => {
    const hidden = jasmine.createSpy('hidden');

    expect(
      await runner.delete(V60, () => Promise.resolve('delete'), hidden),
    ).toBe('deleted');

    expect(steps).toEqual([
      'spinner',
      'backup',
      'track PREPARATION DELETE',
      'undo offered PREPARATION_DELETED_UNDO V60 02',
      'delete',
      'filters reset',
    ]);
    expect(hidden).toHaveBeenCalledTimes(1);
    expect(runner.hidden().size).toBe(0);
  });

  it('keeps the method hidden only while Undo is offered', async () => {
    let hiddenWhileOffered = false;
    const toast = TestBed.inject(UIToast) as jasmine.SpyObj<UIToast>;
    toast.showUndoToast.and.callFake(() => {
      hiddenWhileOffered = runner.hidden().has('p1');
      return Promise.resolve(true);
    });

    expect(await runner.delete(V60, () => Promise.resolve('delete'))).toBe(
      'undone',
    );

    expect(hiddenWhileOffered).toBeTrue();
    expect(runner.hidden().has('p1')).toBeFalse();
    expect(steps).not.toContain('delete');
  });

  it('deletes nothing when the backup failed', async () => {
    backedUp = false;

    expect(await runner.delete(V60, () => Promise.resolve('delete'))).toBe(
      'failed',
    );

    expect(steps).toEqual([
      'spinner',
      'backup',
      'message DELETE_BACKUP_FAILED',
    ]);
  });

  it('asks first with brews and archives instead when chosen', async () => {
    brews = 412;
    const asked: number[] = [];
    const ask = (count: number): Promise<DeleteChoice> => {
      asked.push(count);
      return Promise.resolve('archive');
    };

    expect(await runner.delete(V60, ask)).toBe('archived');
    await settled();

    expect(asked).toEqual([412]);
    expect(steps).not.toContain('delete');
    expect(steps).toContain('archive');
  });

  it('backs up once before deleting a method with its brews', async () => {
    brews = 3;

    expect(await runner.delete(V60, () => Promise.resolve('delete'))).toBe(
      'deleted',
    );

    expect(steps.filter((name) => name === 'backup').length).toBe(1);
    expect(steps.indexOf('backup')).toBeLessThan(steps.indexOf('delete'));
  });
});
