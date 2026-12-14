import { UIAlert } from '../../services/uiAlert';
import { UIToast } from '../../services/uiToast';
import { Deletion } from '../delete-commands';
import { confirmAndDelete, DeleteFlow } from '../delete-flow';

describe('confirmAndDelete', () => {
  let uiAlert: jasmine.SpyObj<UIAlert>;
  let uiToast: jasmine.SpyObj<UIToast>;
  let steps: string[];

  beforeEach(() => {
    steps = [];
    uiAlert = jasmine.createSpyObj<UIAlert>('UIAlert', [
      'showConfirm',
      'showConfirmOfTexts',
      'withLoadingSpinner',
      'showMessage',
    ]);
    uiAlert.showConfirm.and.resolveTo('YES');
    uiAlert.showConfirmOfTexts.and.resolveTo('YES');
    uiAlert.withLoadingSpinner.and.callFake(
      async <T>(_action: () => Promise<T> | T, _message?: string) => {
        steps.push(`spinner ${_message}`);
        try {
          return await _action();
        } finally {
          steps.push('spinner hidden');
        }
      },
    );
    uiAlert.showMessage.and.callFake(() => {
      steps.push('message');
      return Promise.resolve();
    });
    uiToast = jasmine.createSpyObj<UIToast>('UIToast', ['showInfoToast']);
    uiToast.showInfoToast.and.callFake(() => {
      steps.push('toast');
      return Promise.resolve();
    });
  });

  const flow = (
    _result: Deletion,
    _fields: Partial<DeleteFlow> = {},
  ): DeleteFlow => ({
    question: 'DELETE_WATER_QUESTION',
    track: () => steps.push('track'),
    run: () => {
      steps.push('run');
      return Promise.resolve(_result);
    },
    toast: 'TOAST_WATER_DELETED_SUCCESSFULLY',
    ..._fields,
  });

  const run = (_flow: DeleteFlow) =>
    confirmAndDelete({ alert: uiAlert, toast: uiToast }, _flow);

  it('asks a question given as a key without parameters', async () => {
    await run(flow('deleted'));

    expect(uiAlert.showConfirm.calls.allArgs()).toEqual([
      ['DELETE_WATER_QUESTION', 'SURE_QUESTION', true],
    ]);
  });

  it('deletes an entry nothing tracks', async () => {
    await run(flow('deleted', { track: undefined }));

    expect(steps).toEqual(['run', 'toast']);
  });

  it('asks a single text with its parameters', async () => {
    await run(
      flow('deleted', {
        question: [{ key: 'DELETE_MILL_QUESTION_OTHER', params: { count: 3 } }],
      }),
    );

    expect(uiAlert.showConfirm.calls.allArgs()).toEqual([
      ['DELETE_MILL_QUESTION_OTHER', 'SURE_QUESTION', true, { count: 3 }],
    ]);
    expect(uiAlert.showConfirmOfTexts.calls.count()).toBe(0);
  });

  it('asks several texts as one question', async () => {
    const texts = [
      { key: 'DELETE_BEAN_QUESTION_ONE', params: { count: 1 } },
      { key: 'DELETE_BEAN_KEEPS_BREWS_ONE', params: { count: 1 } },
    ];

    await run(flow('deleted', { question: texts }));

    expect(uiAlert.showConfirmOfTexts.calls.allArgs()).toEqual([
      [texts, 'SURE_QUESTION'],
    ]);
    expect(uiAlert.showConfirm.calls.count()).toBe(0);
  });

  it('does nothing more when the user does not confirm', async () => {
    uiAlert.showConfirm.and.resolveTo('NO');

    await run(flow('deleted', { spinner: 'PLEASE_WAIT' }));

    expect(steps).toEqual([]);
  });

  it('tracks, deletes, shows the toast and runs what follows under the spinner', async () => {
    await run(
      flow('deleted', {
        spinner: 'PLEASE_WAIT_DO_NOT_CLOSE_APP',
        afterDeleted: () => {
          steps.push('after');
          return Promise.resolve();
        },
      }),
    );

    expect(steps).toEqual([
      'spinner PLEASE_WAIT_DO_NOT_CLOSE_APP',
      'track',
      'run',
      'toast',
      'after',
      'spinner hidden',
    ]);
    expect(uiToast.showInfoToast.calls.allArgs()).toEqual([
      ['TOAST_WATER_DELETED_SUCCESSFULLY'],
    ]);
  });

  it('deletes without a spinner when none is given', async () => {
    await run(flow('deleted'));

    expect(uiAlert.withLoadingSpinner.calls.count()).toBe(0);
    expect(steps).toEqual(['track', 'run', 'toast']);
  });

  it('shows the error after the spinner when nobody reported the failure', async () => {
    const after = jasmine.createSpy('afterDeleted');

    await run(flow('failed', { spinner: 'PLEASE_WAIT', afterDeleted: after }));

    expect(steps).toEqual([
      'spinner PLEASE_WAIT',
      'track',
      'run',
      'spinner hidden',
      'message',
    ]);
    expect(uiAlert.showMessage.calls.allArgs()).toEqual([
      ['ERROR_OCCURED', 'CARE', undefined, true],
    ]);
    expect(after).not.toHaveBeenCalled();
  });

  it('backs up under the spinner before it tracks and deletes', async () => {
    await run(
      flow('deleted', {
        spinner: 'PLEASE_WAIT',
        backup: () => {
          steps.push('backup');
          return Promise.resolve(true);
        },
      }),
    );

    expect(steps).toEqual([
      'spinner PLEASE_WAIT',
      'backup',
      'track',
      'run',
      'toast',
      'spinner hidden',
    ]);
  });

  it('deletes nothing and says so when the backup failed', async () => {
    await run(
      flow('deleted', {
        spinner: 'PLEASE_WAIT',
        backup: () => {
          steps.push('backup');
          return Promise.resolve(false);
        },
      }),
    );

    expect(steps).toEqual([
      'spinner PLEASE_WAIT',
      'backup',
      'spinner hidden',
      'message',
    ]);
    expect(uiAlert.showMessage.calls.allArgs()).toEqual([
      ['DELETE_BACKUP_FAILED', 'CARE', undefined, true],
    ]);
  });

  it('shows nothing more when a collection reported the failure', async () => {
    await run(flow('reported'));

    expect(steps).toEqual(['track', 'run']);
  });
});
