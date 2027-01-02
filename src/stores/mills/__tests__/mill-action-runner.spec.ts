import { TestBed } from '@angular/core/testing';

import { TranslateService } from '@ngx-translate/core';

import { GrinderConnection } from '../../../services/coffeeBluetoothDevices/grinder-connection';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UILog } from '../../../services/uiLog';
import { UIToast } from '../../../services/uiToast';
import { DeleteCommands } from '../../delete-commands';
import { ChangeBackup } from '../../settings/change-backup';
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
  let backup: jasmine.SpyObj<ChangeBackup>;
  let toast: jasmine.SpyObj<UIToast>;
  let alert: jasmine.SpyObj<UIAlert>;
  let answer: 'YES' | 'NO';
  let log: jasmine.SpyObj<UILog>;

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
    answer = 'YES';
    commands = jasmine.createSpyObj<MillCommands>('MillCommands', [
      'archive',
      'unarchive',
      'merge',
      'split',
      'installBurr',
    ]);
    commands.installBurr.and.callFake(step('install'));
    commands.merge.and.callFake(step('merge', 'merged' as const));
    commands.split.and.callFake(step('split', { name: 'DF64 SSP' }));
    commands.archive.and.callFake(step('archive'));
    commands.unarchive.and.callFake(step('unarchive'));
    deletes = jasmine.createSpyObj<DeleteCommands>('DeleteCommands', [
      'brewCount',
      'deleteMill',
    ]);
    deletes.brewCount.and.callFake(() => brews);
    deletes.deleteMill.and.callFake(step('delete', 'deleted' as const));
    backup = jasmine.createSpyObj<ChangeBackup>('ChangeBackup', [
      'backupBeforeChange',
    ]);
    backup.backupBeforeChange.and.callFake(step('backup'));
    const settings = jasmine.createSpyObj<SettingsCommands>(
      'SettingsCommands',
      ['resetFilters', 'mergeMillFilters'],
    );
    settings.resetFilters.and.callFake(step('filters reset'));
    settings.mergeMillFilters.and.callFake(step('filters merged'));
    toast = jasmine.createSpyObj<UIToast>('UIToast', [
      'showUndoToast',
      'announceUndone',
      'showInfoToast',
    ]);
    toast.showInfoToast.and.callFake((message) => {
      steps.push(`toast ${message}`);
      return Promise.resolve();
    });
    toast.showUndoToast.and.callFake((key, params) => {
      steps.push(`undo offered ${key} ${params.name}`);
      return Promise.resolve(undo);
    });
    toast.announceUndone.and.callFake(() => steps.push('undone said'));
    alert = jasmine.createSpyObj<UIAlert>('UIAlert', [
      'showMessage',
      'showConfirm',
      'withLoadingSpinner',
    ]);
    alert.showConfirm.and.callFake((key, title, translate, params) => {
      steps.push(`asked ${key} ${params?.name as string}`);
      return Promise.resolve(answer);
    });
    alert.showMessage.and.callFake((key) => {
      steps.push(`message ${key}`);
      return Promise.resolve();
    });
    alert.withLoadingSpinner.and.callFake(async (action) => action());
    log = jasmine.createSpyObj<UILog>('UILog', ['error']);
    TestBed.configureTestingModule({
      providers: [
        { provide: MillCommands, useValue: commands },
        { provide: DeleteCommands, useValue: deletes },
        { provide: ChangeBackup, useValue: backup },
        { provide: SettingsCommands, useValue: settings },
        { provide: UIToast, useValue: toast },
        { provide: UIAlert, useValue: alert },
        { provide: UILog, useValue: log },
        {
          provide: GrinderConnection,
          useValue: {
            leaveMill: (uuid: string) => steps.push(`disconnected ${uuid}`),
          },
        },
        {
          provide: TranslateService,
          useValue: {
            instant: (key: string, params?: { name?: string }) =>
              `${key} ${params?.name ?? ''}`.trim(),
          },
        },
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

  it('deletes a grinder without brews after the plain question, hidden while "Undo" is offered', async () => {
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
      'asked DELETE_NAMED_QUESTION Niche Zero',
      'track DELETE',
      'disconnected m1',
      'undo offered MILL_DELETED_UNDO, hidden true',
      'delete',
      'filters reset',
    ]);
    expect(runner.hidden().has('m1')).toBeFalse();
  });

  it('keeps a grinder without brews when the plain question is declined', async () => {
    answer = 'NO';
    const gone = jasmine.createSpy('gone');

    expect(await runner.delete(NICHE, jasmine.createSpy('ask'), gone)).toBe(
      'cancelled',
    );

    expect(steps).toEqual(['asked DELETE_NAMED_QUESTION Niche Zero']);
    expect(gone).not.toHaveBeenCalled();
    expect(deletes.deleteMill.calls.count()).toBe(0);
  });

  it('keeps a grinder a brew was saved with while "Undo" was offered', async () => {
    toast.showUndoToast.and.callFake(() => {
      // The brew form still offered the grinder.
      brews = 1;
      return Promise.resolve(false);
    });

    expect(await runner.delete(NICHE, jasmine.createSpy('ask'))).toBe(
      'cancelled',
    );
    expect(deletes.deleteMill.calls.count()).toBe(0);
    expect(runner.hidden().size).toBe(0);
    expect(steps.at(-1)).toBe('message DELETE_NEW_BREWS_KEPT');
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
    backup.backupBeforeChange.and.callFake(step('backup', false));
    expect(
      await runner.delete(
        NICHE,
        jasmine.createSpy('ask').and.resolveTo('delete'),
      ),
    ).toBe('failed');
    expect(deletes.deleteMill.calls.count()).toBe(0);
    expect(steps.at(-1)).toBe('message DELETE_BACKUP_FAILED');
  });

  describe('merging and splitting', () => {
    const PICKS = [{ uuid: 'ssp', name: 'SSP' }];

    it('backs up before it merges, then the filters name the target', async () => {
      expect(await runner.merge('df64', PICKS, 'Original')).toBe('merged');
      expect(steps).toEqual(['backup', 'merge', 'filters merged']);
      expect(commands.merge.calls.mostRecent().args).toEqual([
        'df64',
        PICKS,
        'Original',
      ]);
    });

    it('changes nothing when the backup fails', async () => {
      backup.backupBeforeChange.and.callFake(step('backup', false));

      expect(await runner.merge('df64', PICKS, 'Original')).toBe('backup');
      expect(steps).toEqual(['backup']);
    });

    it('says when merging failed and leaves the filters', async () => {
      commands.merge.and.callFake(step('merge', 'unchanged' as const));

      expect(await runner.merge('df64', PICKS, 'Original')).toBe('failed');
      expect(steps).toEqual(['backup', 'merge']);
    });

    it('reports a write that throws as failed and logs why, without the names', async () => {
      commands.merge.and.rejectWith(new TypeError('DF64 SSP'));

      expect(await runner.merge('df64', PICKS, 'Original')).toBe('failed');
      expect(steps).toEqual(['backup']);
      expect(log.error.calls.allArgs()).toEqual([
        ['Merging grinders failed: TypeError'],
      ]);
    });

    it('still reports a done merge when only the filters could not follow, and logs why', async () => {
      const settings = TestBed.inject(
        SettingsCommands,
      ) as jasmine.SpyObj<SettingsCommands>;
      settings.mergeMillFilters.and.rejectWith(new TypeError('DF64 SSP'));

      expect(await runner.merge('df64', PICKS, 'Original')).toBe('merged');
      expect(steps).toEqual(['backup', 'merge']);
      expect(log.error.calls.allArgs()).toEqual([
        ['Moving the grinder filters failed: TypeError'],
      ]);
    });

    it('lets the filters follow brews that moved, though merging did not end', async () => {
      commands.merge.and.callFake(step('merge', 'moved' as const));

      expect(await runner.merge('df64', PICKS, 'Original')).toBe('failed');
      expect(steps).toEqual(['backup', 'merge', 'filters merged']);
    });

    it('splits after a backup and says where the brews went', async () => {
      expect(await runner.split('df64', 'ssp')).toBeTrue();
      expect(steps).toEqual([
        'backup',
        'split',
        'toast MILL_SPLIT_DONE DF64 SSP',
      ]);
    });

    it('names the burrs installed once the installed ones are split off', async () => {
      commands.split.and.resolveTo({ name: 'DF64 SSP', installed: 'Original' });

      await runner.split('df64', 'ssp');
      expect(steps).toEqual([
        'backup',
        'toast MILL_SPLIT_DONE_INSTALLED DF64 SSP',
      ]);
    });

    it('names no brews once burrs without any are split off', async () => {
      commands.split.and.resolveTo({ name: 'DF64 SSP', withoutBrews: true });
      await runner.split('df64', 'ssp');
      commands.split.and.resolveTo({
        name: 'DF64 SSP',
        withoutBrews: true,
        installed: 'Original',
      });
      await runner.split('df64', 'ssp');

      expect(steps).toEqual([
        'backup',
        'toast MILL_SPLIT_DONE_NO_BREWS DF64 SSP',
        'backup',
        'toast MILL_SPLIT_DONE_INSTALLED_NO_BREWS DF64 SSP',
      ]);
    });

    it('installs burrs and installs those before again on "Undo"', async () => {
      undo = true;
      expect(
        await runner.installBurr('df64', { uuid: 'ssp', name: 'SSP' }, 'df64'),
      ).toBeTrue();
      await settled();

      expect(commands.installBurr.calls.allArgs()).toEqual([
        ['df64', 'ssp'],
        ['df64', 'df64'],
      ]);
      expect(steps).toEqual([
        'install',
        'undo offered MILL_BURR_NOW_INSTALLED SSP',
        'install',
        'undone said',
      ]);
    });

    it('offers no "Undo" when the burrs were not stored', async () => {
      commands.installBurr.and.callFake(step('install', false));

      expect(
        await runner.installBurr('df64', { uuid: 'ssp', name: 'SSP' }, 'df64'),
      ).toBeFalse();
      await settled();
      expect(steps).toEqual(['install', 'message STORAGE_SAVE_FAILED']);
    });

    it('splits nothing when the backup fails, and says so', async () => {
      backup.backupBeforeChange.and.callFake(step('backup', false));

      expect(await runner.split('df64', 'ssp')).toBeFalse();
      expect(steps).toEqual(['backup', 'message MILL_SPLIT_BACKUP_FAILED']);
    });

    it('reports a split that changed nothing', async () => {
      commands.split.and.callFake(() => {
        steps.push('split');
        return Promise.resolve(undefined);
      });

      expect(await runner.split('df64', 'ssp')).toBeFalse();
      expect(steps).toEqual(['backup', 'split', 'message ERROR_OCCURED']);
    });
  });
});
