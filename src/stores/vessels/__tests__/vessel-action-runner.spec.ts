import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIToast } from '../../../services/uiToast';
import { BrewUsageStore, EquipmentUsage } from '../../brews/brew-usage.store';
import { DeleteCommands } from '../../delete-commands';
import { BackupCommands } from '../../settings/backup-commands';
import { SettingsCommands } from '../../settings/settings-commands';
import { VesselActionRunner } from '../vessel-action-runner';
import { VesselCommands } from '../vessel-commands';

describe('VesselActionRunner', () => {
  const CARAFE = { uuid: 'v1', name: 'Carafe' };
  let steps: string[];
  let backup: boolean;
  let merged: 'merged' | 'moved' | 'unchanged';
  const usage = signal<ReadonlyMap<string, Partial<EquipmentUsage>>>(new Map());
  let runner: VesselActionRunner;
  let deletes: jasmine.SpyObj<DeleteCommands>;
  let analytics: jasmine.SpyObj<UIAnalytics>;

  function step<T = boolean>(name: string, result: T = true as T) {
    return () => {
      steps.push(name);
      return Promise.resolve(result);
    };
  }

  beforeEach(() => {
    steps = [];
    backup = true;
    merged = 'merged';
    usage.set(new Map());
    const commands = jasmine.createSpyObj<VesselCommands>('VesselCommands', [
      'archive',
      'unarchive',
      'merge',
    ]);
    commands.archive.and.callFake(step('archive'));
    commands.unarchive.and.callFake(step('unarchive'));
    commands.merge.and.callFake((target, sources) => {
      steps.push(`merge ${sources.join(',')} into ${target}`);
      return Promise.resolve(merged);
    });
    deletes = jasmine.createSpyObj<DeleteCommands>('DeleteCommands', [
      'deleteVessel',
    ]);
    deletes.deleteVessel.and.callFake(step('delete', 'deleted' as const));
    const toast = jasmine.createSpyObj<UIToast>('UIToast', [
      'showUndoToast',
      'announceUndone',
    ]);
    toast.showUndoToast.and.callFake((key, params) => {
      steps.push(`undo offered ${key} ${params.name}`);
      return Promise.resolve(false);
    });
    const alert = jasmine.createSpyObj<UIAlert>('UIAlert', [
      'showMessage',
      'withLoadingSpinner',
    ]);
    alert.withLoadingSpinner.and.callFake(async (action) => action());
    analytics = jasmine.createSpyObj<UIAnalytics>('UIAnalytics', [
      'trackEvent',
    ]);
    TestBed.configureTestingModule({
      providers: [
        { provide: VesselCommands, useValue: commands },
        { provide: DeleteCommands, useValue: deletes },
        { provide: BrewUsageStore, useValue: { byVessel: usage } },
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
        { provide: UIToast, useValue: toast },
        { provide: UIAlert, useValue: alert },
        { provide: UIAnalytics, useValue: analytics },
      ],
    });
    runner = TestBed.inject(VesselActionRunner);
  });

  it('deletes a vessel without brews once Undo is gone, unasked and untracked', async () => {
    const ask = jasmine.createSpy('ask');

    expect(await runner.delete(CARAFE, ask)).toBe('deleted');

    expect(ask).not.toHaveBeenCalled();
    expect(steps).toEqual([
      'undo offered VESSEL.DELETED_UNDO Carafe',
      'delete',
    ]);
    expect(analytics.trackEvent.calls.count()).toBe(0);
  });

  it('asks with the number of its brews and backs up before deleting', async () => {
    usage.set(new Map([['v1', { brews: 312 }]]));
    const ask = jasmine
      .createSpy('ask')
      .and.returnValue(Promise.resolve('delete'));

    expect(await runner.delete(CARAFE, ask)).toBe('deleted');

    expect(ask).toHaveBeenCalledWith(312);
    expect(steps).toEqual([
      'backup',
      'undo offered VESSEL.DELETED_UNDO Carafe',
      'delete',
    ]);
  });

  it('archives instead, or leaves it all when the question is cancelled', async () => {
    usage.set(new Map([['v1', { brews: 2 }]]));

    expect(await runner.delete(CARAFE, () => Promise.resolve('archive'))).toBe(
      'archived',
    );
    expect(await runner.delete(CARAFE, () => Promise.resolve(undefined))).toBe(
      'cancelled',
    );

    expect(deletes.deleteVessel.calls.count()).toBe(0);
    expect(steps[0]).toBe('archive');
  });

  it('merges only after a backup', async () => {
    expect(await runner.merge('v1', ['v2', 'v3'])).toBe('merged');
    expect(steps).toEqual(['backup', 'merge v2,v3 into v1']);
  });

  it('writes nothing when the backup fails, and says when merging did not end', async () => {
    backup = false;
    expect(await runner.merge('v1', ['v2'])).toBe('backup');
    expect(steps).toEqual(['backup']);

    backup = true;
    merged = 'moved';
    expect(await runner.merge('v1', ['v2'])).toBe('failed');
  });
});
