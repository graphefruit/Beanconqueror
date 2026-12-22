import { Service } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { UIAlert } from '../../services/uiAlert';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIToast } from '../../services/uiToast';
import { UndoableDeletion } from '../delete-flow';
import { EquipmentActionRunner, MergeResult } from '../equipment-action-runner';
import { ChangeBackup } from '../settings/change-backup';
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

  public drop(
    backupAlways?: boolean,
    extra: { unasked?: boolean; undoParams?: Record<string, string> } = {},
  ): Promise<UndoableDeletion> {
    return this.remove(
      { uuid: 'e1', name: 'Entry' },
      {
        brews: () => 0,
        ask: () => Promise.resolve('delete'),
        run: () => {
          steps.push('delete');
          return Promise.resolve('deleted');
        },
        hidden: () => undefined,
        backupAlways,
        ...extra,
      },
    );
  }
}

let steps: string[];

describe('EquipmentActionRunner', () => {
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
          provide: ChangeBackup,
          useValue: {
            backupBeforeChange: () => {
              steps.push('backup');
              return Promise.resolve(backup);
            },
          },
        },
        { provide: SettingsCommands, useValue: {} },
        {
          provide: UIToast,
          useValue: {
            showUndoToast: (key: string, params: Record<string, string>) => {
              steps.push(`undo ${key} ${JSON.stringify(params)}`);
              return Promise.resolve(false);
            },
          },
        },
        {
          provide: UIAlert,
          useValue: {
            showConfirm: () => {
              steps.push('ask');
              return Promise.resolve('YES');
            },
            withLoadingSpinner: (action: () => Promise<unknown>) => action(),
          },
        },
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

  describe('deleting an entry without brews', () => {
    it('backs it up first with backupAlways', async () => {
      expect(await runner.drop(true)).toBe('deleted');
      expect(steps).toEqual([
        'ask',
        'backup',
        'undo  {"name":"Entry"}',
        'delete',
      ]);
    });

    it('deletes it without a backup otherwise', async () => {
      expect(await runner.drop()).toBe('deleted');
      expect(steps).toEqual(['ask', 'undo  {"name":"Entry"}', 'delete']);
    });

    it('deletes it unasked, naming more in the message with Undo', async () => {
      expect(
        await runner.drop(true, { unasked: true, undoParams: { along: ' +' } }),
      ).toBe('deleted');
      expect(steps).toEqual([
        'backup',
        'undo  {"along":" +","name":"Entry"}',
        'delete',
      ]);
    });
  });
});
