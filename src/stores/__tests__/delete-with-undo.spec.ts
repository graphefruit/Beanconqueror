import { Deletion } from '../delete-commands';
import {
  deleteWithUndo,
  DeleteWithUndoUi,
  UndoableDeleteFlow,
} from '../delete-flow';

describe('deleteWithUndo', () => {
  let steps: string[];
  let ui: DeleteWithUndoUi;
  let undo: boolean;
  let deletion: Deletion;
  let answer: 'YES' | 'NO';

  function flow(values: Partial<UndoableDeleteFlow> = {}): UndoableDeleteFlow {
    return {
      dependents: 0,
      ask: () => {
        steps.push('ask');
        return Promise.resolve('delete');
      },
      archiveInstead: () => {
        steps.push('archive');
        return Promise.resolve();
      },
      backup: () => {
        steps.push('backup');
        return Promise.resolve(true);
      },
      hide: (hidden) => steps.push(hidden ? 'hide' : 'show'),
      offerUndo: () => {
        steps.push('undo offered');
        return Promise.resolve(undo);
      },
      run: () => {
        steps.push('delete');
        return Promise.resolve(deletion);
      },
      track: () => steps.push('track'),
      afterDeleted: () => {
        steps.push('after');
        return Promise.resolve();
      },
      ...values,
    };
  }

  beforeEach(() => {
    steps = [];
    undo = false;
    deletion = 'deleted';
    answer = 'YES';
    ui = {
      showConfirm: (key, title, translate, params) => {
        steps.push(`confirm ${key} ${title} ${params.name as string}`);
        return Promise.resolve(answer);
      },
      showMessage: (key) => {
        steps.push(`message ${key}`);
        return Promise.resolve();
      },
      withLoadingSpinner: async (action, message) => {
        steps.push(`spinner ${message}`);
        return action();
      },
      announceUndone: () => steps.push('undone said'),
    };
  });

  it('deletes an entry without dependents without a question, once Undo is gone', async () => {
    expect(await deleteWithUndo(ui, flow())).toBe('deleted');
    expect(steps).toEqual([
      'track',
      'hide',
      'undo offered',
      'delete',
      'after',
      'show',
    ]);
  });

  it('asks the plain question with the name first, without dependents', async () => {
    expect(await deleteWithUndo(ui, flow({ name: 'Ode' }))).toBe('deleted');
    expect(steps).toEqual([
      'confirm DELETE_NAMED_QUESTION SURE_QUESTION Ode',
      'track',
      'hide',
      'undo offered',
      'delete',
      'after',
      'show',
    ]);
  });

  it('keeps the entry when the plain question is declined', async () => {
    answer = 'NO';
    expect(await deleteWithUndo(ui, flow({ name: 'Ode' }))).toBe('cancelled');
    expect(steps).toEqual(['confirm DELETE_NAMED_QUESTION SURE_QUESTION Ode']);
  });

  it('asks only the sheet, not the plain question, with dependents', async () => {
    expect(await deleteWithUndo(ui, flow({ name: 'Ode', dependents: 2 }))).toBe(
      'deleted',
    );
    expect(steps[0]).toBe('ask');
    expect(steps).not.toContain(
      'confirm DELETE_NAMED_QUESTION SURE_QUESTION Ode',
    );
  });

  it('asks the sheet without dependents when it always asks, and can archive instead', async () => {
    const always = { name: 'Ode', asksAlways: true };

    expect(await deleteWithUndo(ui, flow(always))).toBe('deleted');
    expect(steps[0]).toBe('ask');
    expect(steps.join()).not.toContain('confirm');

    steps = [];
    expect(
      await deleteWithUndo(
        ui,
        flow({ ...always, ask: () => Promise.resolve('archive') }),
      ),
    ).toBe('archived');
    expect(steps).toEqual(['archive']);
  });

  it('backs up without dependents only once the question is answered, when it always backs up', async () => {
    expect(
      await deleteWithUndo(
        ui,
        flow({ name: 'Ode', backupAlways: true, spinner: 'WAIT' }),
      ),
    ).toBe('deleted');
    expect(steps).toEqual([
      'confirm DELETE_NAMED_QUESTION SURE_QUESTION Ode',
      'spinner WAIT',
      'backup',
      'track',
      'hide',
      'undo offered',
      'spinner WAIT',
      'delete',
      'after',
      'show',
    ]);
  });

  it('stops before hiding when the backup without dependents fails', async () => {
    expect(
      await deleteWithUndo(
        ui,
        flow({ backupAlways: true, backup: () => Promise.resolve(false) }),
      ),
    ).toBe('failed');
    expect(steps).toEqual(['message DELETE_BACKUP_FAILED']);
  });

  it('deletes nothing while Undo is offered, so an end of the app in that time keeps the entry', async () => {
    let offered!: (undone: boolean) => void;
    const running = deleteWithUndo(
      ui,
      flow({
        offerUndo: () =>
          new Promise<boolean>((resolve) => {
            steps.push('undo offered');
            offered = resolve;
          }),
      }),
    );
    await Promise.resolve();
    await Promise.resolve();
    expect(steps).toEqual(['track', 'hide', 'undo offered']);
    offered(true);
    expect(await running).toBe('undone');
    expect(steps).toEqual([
      'track',
      'hide',
      'undo offered',
      'show',
      'undone said',
    ]);
  });

  it('keeps the entry when a brew was saved with it while Undo was offered', async () => {
    let now = 0;
    const offered = flow({
      dependentsNow: () => now,
      offerUndo: () => {
        steps.push('undo offered');
        // A brew form that still offered the entry saves a brew with it.
        now = 1;
        return Promise.resolve(false);
      },
    });

    expect(await deleteWithUndo(ui, offered)).toBe('cancelled');
    expect(steps).toEqual([
      'track',
      'hide',
      'undo offered',
      'show',
      'message DELETE_NEW_BREWS_KEPT',
    ]);
  });

  it('deletes as asked when no brew came along', async () => {
    expect(
      await deleteWithUndo(ui, flow({ dependents: 2, dependentsNow: () => 2 })),
    ).toBe('deleted');
  });

  it('asks first when brews depend on the entry, and can archive instead', async () => {
    expect(
      await deleteWithUndo(
        ui,
        flow({
          dependents: 3,
          ask: () => {
            steps.push('ask');
            return Promise.resolve('archive');
          },
        }),
      ),
    ).toBe('archived');
    expect(steps).toEqual(['ask', 'archive']);
  });

  it('does nothing when the question is closed', async () => {
    expect(
      await deleteWithUndo(
        ui,
        flow({ dependents: 3, ask: () => Promise.resolve(undefined) }),
      ),
    ).toBe('cancelled');
    expect(steps).toEqual([]);
  });

  it('backs up before the first write of a deletion with brews, under a spinner', async () => {
    expect(
      await deleteWithUndo(ui, flow({ dependents: 3, spinner: 'WAIT' })),
    ).toBe('deleted');
    expect(steps).toEqual([
      'ask',
      'spinner WAIT',
      'backup',
      'track',
      'hide',
      'undo offered',
      'spinner WAIT',
      'delete',
      'after',
      'show',
    ]);
  });

  it('stops and tells the user when the backup fails', async () => {
    expect(
      await deleteWithUndo(
        ui,
        flow({ dependents: 3, backup: () => Promise.resolve(false) }),
      ),
    ).toBe('failed');
    expect(steps).toEqual(['ask', 'message DELETE_BACKUP_FAILED']);
  });

  it('shows the entry again and reports a failed deletion', async () => {
    deletion = 'failed';
    expect(await deleteWithUndo(ui, flow())).toBe('failed');
    expect(steps.slice(-2)).toEqual(['show', 'message ERROR_OCCURED']);
  });

  it('leaves the message to the collection that reported the failure', async () => {
    deletion = 'reported';
    expect(await deleteWithUndo(ui, flow())).toBe('failed');
    expect(steps).not.toContain('message ERROR_OCCURED');
    expect(steps.at(-1)).toBe('show');
  });
});
