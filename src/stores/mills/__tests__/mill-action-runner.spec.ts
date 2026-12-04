import { TestBed } from '@angular/core/testing';

import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIToast } from '../../../services/uiToast';
import { DeleteCommands } from '../../delete-commands';
import { BackupCommands } from '../../settings/backup-commands';
import { SettingsCommands } from '../../settings/settings-commands';
import { MillActionRunner } from '../mill-action-runner';
import { MillCommands } from '../mill-commands';

describe('MillActionRunner', () => {
  const NICHE = { uuid: 'm1', name: 'Niche Zero' };
  let steps: string[];
  let undo: boolean;
  let brews: number;
  let runner: MillActionRunner;
  let commands: jasmine.SpyObj<MillCommands>;
  let deletes: jasmine.SpyObj<DeleteCommands>;
  let backup: jasmine.SpyObj<BackupCommands>;
  let toast: jasmine.SpyObj<UIToast>;
  let alert: jasmine.SpyObj<UIAlert>;

  function step<T = boolean>(name: string, result: T = true as T) {
    return () => {
      steps.push(name);
      return Promise.resolve(result);
    };
  }

  beforeEach(() => {
    steps = [];
    undo = false;
    brews = 0;
    commands = jasmine.createSpyObj<MillCommands>('MillCommands', [
      'archive',
      'unarchive',
    ]);
    commands.archive.and.callFake(step('archive'));
    commands.unarchive.and.callFake(step('unarchive'));
    deletes = jasmine.createSpyObj<DeleteCommands>('DeleteCommands', [
      'brewCount',
      'deleteMill',
    ]);
    deletes.brewCount.and.callFake(() => brews);
    deletes.deleteMill.and.callFake(step('delete', 'deleted' as const));
    backup = jasmine.createSpyObj<BackupCommands>('BackupCommands', [
      'backupBeforeDelete',
    ]);
    backup.backupBeforeDelete.and.callFake(step('backup'));
    const settings = jasmine.createSpyObj<SettingsCommands>(
      'SettingsCommands',
      ['resetFilters'],
    );
    settings.resetFilters.and.callFake(step('filters reset'));
    toast = jasmine.createSpyObj<UIToast>('UIToast', [
      'showUndoToast',
      'announceUndone',
    ]);
    toast.showUndoToast.and.callFake((key, params) => {
      steps.push(`undo offered ${key} ${params.name}`);
      return Promise.resolve(undo);
    });
    toast.announceUndone.and.callFake(() => steps.push('undone said'));
    alert = jasmine.createSpyObj<UIAlert>('UIAlert', [
      'showMessage',
      'withLoadingSpinner',
    ]);
    alert.showMessage.and.callFake((key) => {
      steps.push(`message ${key}`);
      return Promise.resolve();
    });
    alert.withLoadingSpinner.and.callFake(async (action) => action());
    TestBed.configureTestingModule({
      providers: [
        { provide: MillCommands, useValue: commands },
        { provide: DeleteCommands, useValue: deletes },
        { provide: BackupCommands, useValue: backup },
        { provide: SettingsCommands, useValue: settings },
        { provide: UIToast, useValue: toast },
        { provide: UIAlert, useValue: alert },
        {
          provide: UIAnalytics,
          useValue: {
            trackEvent: (_title: string, action: string) =>
              steps.push(`track ${action}`),
          },
        },
      ],
    });
    runner = TestBed.inject(MillActionRunner);
  });

  /** Lets the toast, which the runner does not wait for, run its course. */
  async function settled(): Promise<void> {
    for (let i = 0; i < 10; i++) {
      await Promise.resolve();
    }
  }

  it('archives once and offers to take it back', async () => {
    expect(await runner.archive(NICHE)).toBeTrue();
    await settled();
    expect(steps).toEqual([
      'track ARCHIVE',
      'archive',
      'filters reset',
      'undo offered MILL_ARCHIVED_UNDO Niche Zero',
    ]);
  });

  it('brings an archived grinder back on "Undo" and says so', async () => {
    undo = true;
    await runner.archive(NICHE);
    await settled();
    expect(steps.slice(-2)).toEqual(['unarchive', 'undone said']);
  });

  it('offers nothing when archiving was not stored', async () => {
    commands.archive.and.callFake(step('archive', false));
    expect(await runner.archive(NICHE)).toBeFalse();
    await settled();
    expect(toast.showUndoToast.calls.count()).toBe(0);
  });

  it('restores an archived grinder, and archives it again on "Undo"', async () => {
    undo = true;
    expect(await runner.unarchive(NICHE)).toBeTrue();
    await settled();
    expect(steps).toEqual([
      'unarchive',
      'undo offered MILL_UNARCHIVED_UNDO Niche Zero',
      'archive',
      'undone said',
    ]);
  });

  it('deletes a grinder without brews without asking, hidden while "Undo" is offered', async () => {
    const ask = jasmine.createSpy('ask');
    const gone = jasmine.createSpy('gone');
    toast.showUndoToast.and.callFake((key) => {
      steps.push(`undo offered ${key}, hidden ${runner.hidden().has('m1')}`);
      return Promise.resolve(false);
    });

    expect(await runner.delete(NICHE, ask, gone)).toBe('deleted');

    expect(ask).not.toHaveBeenCalled();
    expect(gone.calls.count()).toBe(1);
    expect(steps).toEqual([
      'track DELETE',
      'undo offered MILL_DELETED_UNDO, hidden true',
      'delete',
      'filters reset',
    ]);
    expect(runner.hidden().has('m1')).toBeFalse();
  });

  it('deletes nothing and shows the grinder again on "Undo"', async () => {
    undo = true;
    expect(await runner.delete(NICHE, jasmine.createSpy('ask'))).toBe('undone');
    expect(deletes.deleteMill.calls.count()).toBe(0);
    expect(runner.hidden().size).toBe(0);
    expect(steps.at(-1)).toBe('undone said');
  });

  it('asks with the brews it would take along and archives instead', async () => {
    brews = 4;
    const ask = jasmine.createSpy('ask').and.resolveTo('archive');

    expect(await runner.delete(NICHE, ask)).toBe('archived');
    await settled();

    expect(ask).toHaveBeenCalledOnceWith(4);
    expect(deletes.deleteMill.calls.count()).toBe(0);
    expect(steps).toContain('archive');
  });

  it('backs up all data before deleting a grinder with brews', async () => {
    brews = 4;
    expect(
      await runner.delete(
        NICHE,
        jasmine.createSpy('ask').and.resolveTo('delete'),
      ),
    ).toBe('deleted');
    expect(steps.indexOf('backup')).toBeLessThan(steps.indexOf('delete'));
    expect(alert.withLoadingSpinner.calls.count()).toBeGreaterThan(0);
  });

  it('deletes nothing when the backup fails', async () => {
    brews = 4;
    backup.backupBeforeDelete.and.callFake(step('backup', false));
    expect(
      await runner.delete(
        NICHE,
        jasmine.createSpy('ask').and.resolveTo('delete'),
      ),
    ).toBe('failed');
    expect(deletes.deleteMill.calls.count()).toBe(0);
    expect(steps.at(-1)).toBe('message DELETE_BACKUP_FAILED');
  });
});
