import { Subject } from 'rxjs';

import type { BrewEvent, Shot } from '../../../../brew-session/brew-session';
import { AutomaticSave } from '../automatic-save';

const STOPPED: BrewEvent = { kind: 'stopped', shot: {} as Shot };

describe('AutomaticSave', () => {
  let events$: Subject<BrewEvent>;
  let countDown: jasmine.Spy;
  let save: jasmine.Spy;
  let putOff: jasmine.Spy;
  let delay: number | undefined;
  let isSaving: boolean;
  let automatic: AutomaticSave;
  /** How the countdown closes. */
  let close: (hasRunOut: boolean) => void;

  const counts = (_seconds: number, end: AbortSignal) =>
    new Promise<boolean>((resolve) => {
      close = resolve;
      end.addEventListener('abort', () => resolve(false));
    });

  beforeEach(() => {
    delay = 4;
    isSaving = false;
    events$ = new Subject();
    countDown = jasmine.createSpy('countDown').and.callFake(counts);
    save = jasmine.createSpy('save');
    putOff = jasmine.createSpy('putOff');
    automatic = new AutomaticSave({
      delay: () => delay,
      isSaving: () => isSaving,
      countDown,
      save,
      putOff,
    });
    automatic.follow({ events$ });
  });

  const settle = async () => {
    for (let i = 0; i < 5; i++) {
      await Promise.resolve();
    }
  };
  const runOut = async () => {
    close(true);
    await settle();
  };

  it('saves the brew that has stopped once the seconds of the settings are over', async () => {
    events$.next(STOPPED);
    expect(countDown).toHaveBeenCalledOnceWith(4, jasmine.any(AbortSignal));
    await settle();
    expect(save).not.toHaveBeenCalled();

    await runOut();
    expect(save).toHaveBeenCalledTimes(1);
    expect(putOff).not.toHaveBeenCalled();
  });

  it('leaves the brew in the form where somebody puts it off', async () => {
    events$.next(STOPPED);
    close(false);
    await settle();
    expect(save).not.toHaveBeenCalled();
    expect(putOff).toHaveBeenCalledTimes(1);
  });

  it('counts nothing down where it is off, nor while the brew is saved by hand', () => {
    delay = undefined;
    events$.next(STOPPED);
    delay = 4;
    isSaving = true;
    events$.next(STOPPED);
    isSaving = false;
    events$.next({ kind: 'stopped', shot: { stoppedBy: 'saving' } as Shot });
    expect(countDown).not.toHaveBeenCalled();
  });

  it('keeps one countdown when the end of the brew is told several times', async () => {
    events$.next(STOPPED);
    events$.next(STOPPED);
    events$.next(STOPPED);
    expect(countDown).toHaveBeenCalledTimes(1);

    await runOut();
    expect(save).toHaveBeenCalledTimes(1);
  });

  const ends: Record<string, () => void> = {
    'the brew goes on': () => events$.next({ kind: 'resumed' }),
    'the brew is reset': () => events$.next({ kind: 'reset' }),
    'the form is saved or closed, or another shot comes into it': () =>
      automatic.stop(),
  };
  for (const [when, end] of Object.entries(ends)) {
    it(`ends at once when ${when}, and the next stop counts anew`, async () => {
      events$.next(STOPPED);
      end();
      const [, signal] = countDown.calls.mostRecent().args as [
        number,
        AbortSignal,
      ];
      expect(signal.aborted).toBeTrue();
      await runOut();
      expect(save).not.toHaveBeenCalled();
      expect(putOff).not.toHaveBeenCalled();

      events$.next(STOPPED);
      await runOut();
      expect(countDown).toHaveBeenCalledTimes(2);
      expect(save).toHaveBeenCalledTimes(1);
    });
  }

  it('counts anew for a stop that comes in the same turn in which the last countdown ends', () => {
    events$.next(STOPPED);
    events$.next({ kind: 'resumed' });
    events$.next(STOPPED);
    expect(countDown).toHaveBeenCalledTimes(2);
  });

  it('does not save a brew that goes on in the moment in which the time runs out', async () => {
    events$.next(STOPPED);
    close(true);
    events$.next({ kind: 'resumed' });
    await settle();
    expect(save).not.toHaveBeenCalled();
  });

  it('counts down again after a countdown that could not be shown', async () => {
    countDown.and.rejectWith(new Error('no toast'));
    await jasmine.spyOnGlobalErrorsAsync(async (reported) => {
      events$.next(STOPPED);
      // The browser reports a rejection nobody caught with the next task.
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(reported).toHaveBeenCalledTimes(1);
    });

    countDown.and.callFake(counts);
    events$.next(STOPPED);
    await runOut();
    expect(save).toHaveBeenCalledTimes(1);
  });
});
