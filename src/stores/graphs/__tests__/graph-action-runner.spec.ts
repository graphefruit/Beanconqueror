import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIToast } from '../../../services/uiToast';
import { BrewUsageStore, EquipmentUsage } from '../../brews/brew-usage.store';
import { FlowFiles } from '../../brews/flow-files';
import { DeleteCommands, Deletion } from '../../delete-commands';
import { ChangeBackup } from '../../settings/change-backup';
import { SettingsCommands } from '../../settings/settings-commands';
import { GraphActionRunner } from '../graph-action-runner';
import { GraphCommands } from '../graph-commands';

describe('GraphActionRunner', () => {
  const TURBO = { uuid: 'g1', name: 'Turbo shot', path: 'graphs/g1.json' };
  let steps: string[];
  let undo: boolean;
  let deletion: Deletion;
  const usage = signal<ReadonlyMap<string, Partial<EquipmentUsage>>>(new Map());
  let runner: GraphActionRunner;

  function step<T = boolean>(name: string, result: () => T) {
    return () => {
      steps.push(name);
      return Promise.resolve(result());
    };
  }

  beforeEach(() => {
    steps = [];
    undo = false;
    deletion = 'deleted';
    usage.set(new Map());
    const commands = jasmine.createSpyObj<GraphCommands>('GraphCommands', [
      'archive',
      'unarchive',
    ]);
    commands.archive.and.callFake(step('archive', () => true));
    commands.unarchive.and.callFake(step('unarchive', () => true));
    const flowFiles = jasmine.createSpyObj<FlowFiles>('FlowFiles', ['delete']);
    flowFiles.delete.and.callFake((path) =>
      step(`file ${path}`, () => undefined)(),
    );
    const deletes = jasmine.createSpyObj<DeleteCommands>('DeleteCommands', [
      'deleteGraph',
    ]);
    deletes.deleteGraph.and.callFake((uuid) =>
      step(`delete ${uuid}`, () => deletion)(),
    );
    const toast = jasmine.createSpyObj<UIToast>('UIToast', [
      'showUndoToast',
      'announceUndone',
    ]);
    toast.showUndoToast.and.callFake((key, params) => {
      steps.push(`undo offered ${key} ${params.name}`);
      return Promise.resolve(undo);
    });
    const alert = jasmine.createSpyObj<UIAlert>('UIAlert', [
      'showMessage',
      'showConfirm',
      'withLoadingSpinner',
    ]);
    alert.showConfirm.and.resolveTo('YES');
    alert.withLoadingSpinner.and.callFake(async (action) => action());
    TestBed.configureTestingModule({
      providers: [
        { provide: GraphCommands, useValue: commands },
        { provide: FlowFiles, useValue: flowFiles },
        { provide: DeleteCommands, useValue: deletes },
        { provide: BrewUsageStore, useValue: { byGraph: usage } },
        {
          provide: ChangeBackup,
          useValue: { backupBeforeChange: step('backup', () => true) },
        },
        { provide: SettingsCommands, useValue: {} },
        { provide: UIToast, useValue: toast },
        { provide: UIAlert, useValue: alert },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
      ],
    });
    runner = TestBed.inject(GraphActionRunner);
  });

  async function settled(): Promise<void> {
    for (let i = 0; i < 10; i++) {
      await Promise.resolve();
    }
  }

  it('archives and restores with Undo', async () => {
    undo = true;
    expect(await runner.archive(TURBO)).toBeTrue();
    await settled();
    expect(steps).toEqual([
      'archive',
      'undo offered GRAPH_ARCHIVED_UNDO Turbo shot',
      'unarchive',
    ]);
  });

  it('asks with the number of its brews, backs up, deletes it and its file last', async () => {
    usage.set(new Map([['g1', { brews: 12 }]]));
    const ask = jasmine.createSpy('ask').and.resolveTo('delete');

    expect(await runner.delete(TURBO, ask)).toBe('deleted');

    expect(ask).toHaveBeenCalledWith(12);
    expect(steps).toEqual([
      'backup',
      'undo offered GRAPH_DELETED_UNDO Turbo shot',
      'delete g1',
      'file graphs/g1.json',
    ]);
  });

  it('keeps the file when the curve could not be deleted', async () => {
    deletion = 'failed';

    await runner.delete(TURBO, jasmine.createSpy('ask'));

    expect(steps).not.toContain('file graphs/g1.json');
  });
});
