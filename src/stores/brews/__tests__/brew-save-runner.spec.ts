import { afterSaving } from '../brew-save-runner';

describe('afterSaving', () => {
  const failure = new Error('no connection');
  let log: { error: jasmine.Spy };

  beforeEach(() => (log = { error: jasmine.createSpy('error') }));

  it('waits for the step and says nothing when it worked', async () => {
    const done: string[] = [];

    await afterSaving(log, 'the upload', async () => {
      await Promise.resolve();
      done.push('uploaded');
    });

    expect(done).toEqual(['uploaded']);
    expect(log.error).not.toHaveBeenCalled();
  });

  it('starts the step at once, so one nobody waits for is under way', () => {
    const run = jasmine.createSpy('run').and.resolveTo();

    void afterSaving(log, 'the upload', run);

    expect(run).toHaveBeenCalledTimes(1);
  });

  for (const [name, run] of Object.entries({
    'at once': () => {
      throw failure;
    },
    later: () => Promise.reject(failure),
  })) {
    it(`only logs a step that fails ${name}`, async () => {
      await expectAsync(afterSaving(log, 'the upload', run)).toBeResolved();

      expect(log.error).toHaveBeenCalledOnceWith(
        'Brew saved, but the upload failed',
        failure,
      );
    });
  }
});
