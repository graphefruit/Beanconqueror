import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIToast } from '../../../services/uiToast';
import { BrewUsageStore, EquipmentUsage } from '../../brews/brew-usage.store';
import { DeleteCommands } from '../../delete-commands';
import { BackupCommands } from '../../settings/backup-commands';
import { SettingsCommands } from '../../settings/settings-commands';
import { WaterActionRunner } from '../water-action-runner';
import { WaterCommands } from '../water-commands';

describe('WaterActionRunner', () => {
  const TAP = { uuid: 'w1', name: 'Tap water' };
  let steps: string[];
  let undo: boolean;
  let answer: 'YES' | 'NO';
  const usage = signal<ReadonlyMap<string, Partial<EquipmentUsage>>>(new Map());
  let runner: WaterActionRunner;
  let deletes: jasmine.SpyObj<DeleteCommands>;

  function step<T = boolean>(name: string, result: T = true as T) {
    return () => {
      steps.push(name);
      return Promise.resolve(result);
    };
  }

  beforeEach(() => {
    steps = [];
    undo = false;
    answer = 'YES';
    usage.set(new Map());
    const commands = jasmine.createSpyObj<WaterCommands>('WaterCommands', [
      'archive',
      'unarchive',
    ]);
    commands.archive.and.callFake(step('archive'));
    commands.unarchive.and.callFake(step('unarchive'));
    deletes = jasmine.createSpyObj<DeleteCommands>('DeleteCommands', [
      'deleteWater',
    ]);
    deletes.deleteWater.and.callFake(step('delete', 'deleted' as const));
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
    TestBed.configureTestingModule({
      providers: [
        { provide: WaterCommands, useValue: commands },
        { provide: DeleteCommands, useValue: deletes },
        { provide: BrewUsageStore, useValue: { byWater: usage } },
        {
          provide: BackupCommands,
          useValue: { backupBeforeChange: step('backup') },
        },
        {
          provide: SettingsCommands,
          useValue: {
            forgetWater: (uuid: string) => step(`filters forget ${uuid}`)(),
          },
        },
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
    runner = TestBed.inject(WaterActionRunner);
  });

  async function settled(): Promise<void> {
    for (let i = 0; i < 10; i++) {
      await Promise.resolve();
    }
  }

  it('archives once, takes it out of the brew filters only and offers to take it back', async () => {
    undo = true;
    expect(await runner.archive(TAP)).toBeTrue();
    await settled();
    expect(steps).toEqual([
      'track ARCHIVE',
      'archive',
      'filters forget w1',
      'undo offered WATER_ARCHIVED_UNDO Tap water',
      'unarchive',
      'undone said',
    ]);
  });

  it('restores an archived water with Undo', async () => {
    expect(await runner.unarchive(TAP)).toBeTrue();
    await settled();
    expect(steps).toEqual([
      'unarchive',
      'undo offered WATER_UNARCHIVED_UNDO Tap water',
    ]);
  });

  it('deletes a water without brews after the plain question, without a backup, once Undo is gone', async () => {
    const ask = jasmine.createSpy('ask');
    const gone = jasmine.createSpy('gone');

    expect(await runner.delete(TAP, ask, gone)).toBe('deleted');

    expect(ask).not.toHaveBeenCalled();
    expect(gone).toHaveBeenCalledTimes(1);
    expect(steps).toEqual([
      'asked DELETE_NAMED_QUESTION Tap water',
      'track DELETE',
      'undo offered WATER_DELETED_UNDO Tap water',
      'delete',
      'filters forget w1',
    ]);
  });

  it('keeps a water without brews when the plain question is declined', async () => {
    answer = 'NO';

    expect(await runner.delete(TAP, jasmine.createSpy('ask'))).toBe(
      'cancelled',
    );

    expect(steps).toEqual(['asked DELETE_NAMED_QUESTION Tap water']);
    expect(deletes.deleteWater.calls.count()).toBe(0);
  });

  it('asks with the number of its brews, backs up first and keeps the brews', async () => {
    usage.set(new Map([['w1', { brews: 13 }]]));
    const ask = jasmine
      .createSpy('ask')
      .and.returnValue(Promise.resolve('delete'));

    expect(await runner.delete(TAP, ask)).toBe('deleted');

    expect(ask).toHaveBeenCalledWith(13);
    expect(steps).not.toContain('asked DELETE_NAMED_QUESTION Tap water');
    expect(steps.slice(0, 3)).toEqual([
      'backup',
      'track DELETE',
      'undo offered WATER_DELETED_UNDO Tap water',
    ]);
    expect(deletes.deleteWater.calls.allArgs()).toEqual([['w1']]);
  });

  it('archives instead when asked to, and deletes nothing', async () => {
    usage.set(new Map([['w1', { brews: 2 }]]));
    const ask = jasmine
      .createSpy('ask')
      .and.returnValue(Promise.resolve('archive'));

    expect(await runner.delete(TAP, ask)).toBe('archived');

    expect(deletes.deleteWater.calls.count()).toBe(0);
    expect(steps.slice(0, 2)).toEqual(['track ARCHIVE', 'archive']);
  });
});
