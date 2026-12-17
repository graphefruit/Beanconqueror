import { TestBed } from '@angular/core/testing';

import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIToast } from '../../../services/uiToast';
import { DeleteCommands } from '../../delete-commands';
import { ChangeBackup } from '../../settings/change-backup';
import { SettingsCommands } from '../../settings/settings-commands';
import { RoastingMachineActionRunner } from '../roasting-machine-action-runner';
import { RoastingMachineCommands } from '../roasting-machine-commands';

describe('RoastingMachineActionRunner', () => {
  const GENE = { uuid: 'g1', name: 'Gene Café CBR-101' };
  let steps: string[];
  let undo: boolean;
  let backedUp: boolean;
  let runner: RoastingMachineActionRunner;
  let deletes: jasmine.SpyObj<DeleteCommands>;
  let commands: jasmine.SpyObj<RoastingMachineCommands>;

  function step<T = boolean>(name: string, result: T = true as T) {
    return () => {
      steps.push(name);
      return Promise.resolve(result);
    };
  }

  beforeEach(() => {
    steps = [];
    undo = false;
    backedUp = true;
    commands = jasmine.createSpyObj<RoastingMachineCommands>(
      'RoastingMachineCommands',
      ['archive', 'unarchive'],
    );
    commands.archive.and.callFake(step('archive'));
    commands.unarchive.and.callFake(step('unarchive'));
    deletes = jasmine.createSpyObj<DeleteCommands>('DeleteCommands', [
      'deleteRoastingMachine',
    ]);
    deletes.deleteRoastingMachine.and.callFake(
      step('delete', 'deleted' as const),
    );
    const backup = jasmine.createSpyObj<ChangeBackup>('ChangeBackup', [
      'backupBeforeChange',
    ]);
    backup.backupBeforeChange.and.callFake(() => {
      steps.push('backup');
      return Promise.resolve(backedUp);
    });
    const toast = jasmine.createSpyObj<UIToast>('UIToast', [
      'showUndoToast',
      'announceUndone',
    ]);
    toast.showUndoToast.and.callFake((key, params) => {
      steps.push(
        `undo offered ${key} ${params?.name}${params?.roasts ?? ''}, hidden ${runner.hidden().has('g1')}`,
      );
      return Promise.resolve(undo);
    });
    toast.announceUndone.and.callFake(() => steps.push('undone said'));
    const alert = jasmine.createSpyObj<UIAlert>('UIAlert', [
      'showMessage',
      'showConfirm',
      'withLoadingSpinner',
    ]);
    alert.showConfirm.and.callFake((key) => {
      steps.push(`asked ${key}`);
      return Promise.resolve('YES');
    });
    alert.showMessage.and.callFake((key) => {
      steps.push(`message ${key}`);
      return Promise.resolve();
    });
    alert.withLoadingSpinner.and.callFake(async (action) => action());
    TestBed.configureTestingModule({
      providers: [
        { provide: RoastingMachineCommands, useValue: commands },
        { provide: DeleteCommands, useValue: deletes },
        { provide: ChangeBackup, useValue: backup },
        { provide: SettingsCommands, useValue: {} },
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
    runner = TestBed.inject(RoastingMachineActionRunner);
  });

  async function settled(): Promise<void> {
    for (let i = 0; i < 10; i++) {
      await Promise.resolve();
    }
  }

  it('deletes without asking, after a backup, and names the roasts left without it', async () => {
    const gone = jasmine.createSpy('gone');

    expect(
      await runner.delete(GENE, ' · 42 roasts without a machine', gone),
    ).toBe('deleted');

    expect(steps).toEqual([
      'backup',
      'track DELETE',
      'undo offered ROASTING_MACHINE_DELETED_UNDO Gene Café CBR-101 · 42 roasts without a machine, hidden true',
      'delete',
    ]);
    expect(gone.calls.count()).toBe(1);
    expect(runner.hidden().has('g1')).toBeFalse();
  });

  it('names only the machine when it roasted nothing', async () => {
    await runner.delete(GENE, '');

    expect(steps[2]).toBe(
      'undo offered ROASTING_MACHINE_DELETED_UNDO Gene Café CBR-101, hidden true',
    );
  });

  it('keeps the machine on "Undo", before anything is written', async () => {
    undo = true;

    expect(await runner.delete(GENE, ' · 1 roast')).toBe('undone');

    expect(deletes.deleteRoastingMachine.calls.count()).toBe(0);
    expect(steps.slice(-1)).toEqual(['undone said']);
    expect(runner.hidden().has('g1')).toBeFalse();
  });

  it('deletes nothing when the backup failed', async () => {
    backedUp = false;

    expect(await runner.delete(GENE, ' · 3 roasts')).toBe('failed');

    expect(steps).toEqual(['backup', 'message DELETE_BACKUP_FAILED']);
    expect(deletes.deleteRoastingMachine.calls.count()).toBe(0);
  });

  it('archives and takes it out of the archive again on "Undo"', async () => {
    undo = true;
    expect(await runner.archive(GENE)).toBeTrue();
    await settled();

    expect(steps).toEqual([
      'track ARCHIVE',
      'archive',
      'undo offered ROASTING_MACHINE_ARCHIVED_UNDO Gene Café CBR-101, hidden false',
      'unarchive',
      'undone said',
    ]);
  });

  it('takes it out of the archive with "Undo" to archive it again', async () => {
    expect(await runner.unarchive(GENE)).toBeTrue();
    await settled();

    expect(steps).toEqual([
      'unarchive',
      'undo offered ROASTING_MACHINE_UNARCHIVED_UNDO Gene Café CBR-101, hidden false',
    ]);
  });
});
