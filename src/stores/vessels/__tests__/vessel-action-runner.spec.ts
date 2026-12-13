import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UILog } from '../../../services/uiLog';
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
  let alert: jasmine.SpyObj<UIAlert>;
  let log: jasmine.SpyObj<UILog>;
  let commands: jasmine.SpyObj<VesselCommands>;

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
    commands = jasmine.createSpyObj<VesselCommands>('VesselCommands', [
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
    alert = jasmine.createSpyObj<UIAlert>('UIAlert', [
      'showMessage',
      'showConfirm',
      'withLoadingSpinner',
    ]);
    alert.withLoadingSpinner.and.callFake(async (action) => action());
    alert.showConfirm.and.callFake((key, title, translate, params) => {
      steps.push(`asked ${key} ${title} ${params?.name as string}`);
      return Promise.resolve('YES');
    });
    analytics = jasmine.createSpyObj<UIAnalytics>('UIAnalytics', [
      'trackEvent',
    ]);
    log = jasmine.createSpyObj<UILog>('UILog', ['error']);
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
        { provide: UILog, useValue: log },
      ],
    });
    runner = TestBed.inject(VesselActionRunner);
  });

  it('deletes a vessel without brews after the plain question, once Undo is gone, untracked', async () => {
    const ask = jasmine.createSpy('ask');

    expect(await runner.delete(CARAFE, ask)).toBe('deleted');

    expect(ask).not.toHaveBeenCalled();
    expect(steps).toEqual([
      'asked DELETE_NAMED_QUESTION SURE_QUESTION Carafe',
      'undo offered VESSEL.DELETED_UNDO Carafe',
      'delete',
    ]);
    expect(analytics.trackEvent.calls.count()).toBe(0);
  });

  it('keeps a vessel without brews when the question is declined', async () => {
    alert.showConfirm.and.resolveTo('NO');
    const hidden = jasmine.createSpy('hidden');

    expect(await runner.delete(CARAFE, jasmine.createSpy('ask'), hidden)).toBe(
      'cancelled',
    );

    expect(steps).toEqual([]);
    expect(hidden).not.toHaveBeenCalled();
    expect(runner.hidden().size).toBe(0);
  });

  it('asks with the number of its brews and backs up before deleting', async () => {
    usage.set(new Map([['v1', { brews: 312 }]]));
    const ask = jasmine
      .createSpy('ask')
      .and.returnValue(Promise.resolve('delete'));

    expect(await runner.delete(CARAFE, ask)).toBe('deleted');

    expect(ask).toHaveBeenCalledWith(312);
    expect(alert.showConfirm.calls.count()).toBe(0);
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

  it('reports a write that throws as failed and logs why', async () => {
    commands.merge.and.rejectWith(new TypeError('Carafe'));

    expect(await runner.merge('v1', ['v2'])).toBe('failed');
    expect(log.error.calls.allArgs()).toEqual([
      ['Merging vessels failed: TypeError'],
    ]);
  });
});
