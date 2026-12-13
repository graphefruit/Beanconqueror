import { Service } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { UIAlert } from '../../services/uiAlert';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIToast } from '../../services/uiToast';
import { EquipmentActionRunner, MergeResult } from '../equipment-action-runner';
import { BackupCommands } from '../settings/backup-commands';
import { SettingsCommands } from '../settings/settings-commands';

@Service()
class TestRunner extends EquipmentActionRunner {
  protected readonly commands = {
    archive: () => Promise.resolve(true),
    unarchive: () => Promise.resolve(true),
  };
  protected readonly tracking = undefined;
  protected readonly undoTexts = { archived: '', unarchived: '', deleted: '' };

  protected forget(): Promise<boolean> {
    return Promise.resolve(true);
  }

  public merge(run: () => Promise<boolean>): Promise<MergeResult> {
    return this.mergeAfterBackup(run);
  }
}

describe('EquipmentActionRunner', () => {
  let steps: string[];
  let backup: boolean;
  let runner: TestRunner;

  const run = (complete: boolean) => () => {
    steps.push('merge');
    return Promise.resolve(complete);
  };

  beforeEach(() => {
    steps = [];
    backup = true;
    TestBed.configureTestingModule({
      providers: [
        {
          provide: BackupCommands,
          useValue: {
            backupBeforeChange: () => {
              steps.push('backup');
              return Promise.resolve(backup);
            },
          },
        },
        { provide: SettingsCommands, useValue: {} },
        { provide: UIToast, useValue: {} },
        { provide: UIAlert, useValue: {} },
        { provide: UIAnalytics, useValue: {} },
      ],
    });
    runner = TestBed.inject(TestRunner);
  });

  describe('mergeAfterBackup', () => {
    it('merges after the backup', async () => {
      expect(await runner.merge(run(true))).toBe('merged');
      expect(steps).toEqual(['backup', 'merge']);
    });

    it('says failed when the merge is not complete', async () => {
      expect(await runner.merge(run(false))).toBe('failed');
      expect(steps).toEqual(['backup', 'merge']);
    });

    it('runs nothing when the backup failed', async () => {
      backup = false;
      expect(await runner.merge(run(true))).toBe('backup');
      expect(steps).toEqual(['backup']);
    });
  });
});
