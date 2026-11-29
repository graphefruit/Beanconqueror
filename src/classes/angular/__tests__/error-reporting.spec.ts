import {
  ApplicationRef,
  ErrorHandler,
  NgZone,
  provideZoneChangeDetection,
  provideZonelessChangeDetection,
  runInInjectionContext,
} from '@angular/core';
import { createApplication } from '@angular/platform-browser';

import { UILog } from '../../../services/uiLog';
import { provideErrorReporting } from '../error-reporting';

/** Starts the app's error reporting as main.ts does, without a component. */
describe('provideErrorReporting', () => {
  let app: ApplicationRef;
  let handleError: jasmine.Spy;
  let log: UILog;

  function unhandledEntries(): number {
    return log
      .getLogs()
      .filter((entry) => entry.message === 'Unhandled error caught').length;
  }

  async function start(zoneless: boolean): Promise<void> {
    app = await createApplication({
      providers: [
        provideErrorReporting(),
        zoneless
          ? provideZonelessChangeDetection()
          : provideZoneChangeDetection(),
      ],
    });
    log = runInInjectionContext(app.injector, () => new UILog());
    spyOn(UILog, 'getInstance').and.returnValue(log);
    spyOn(console, 'error');
    handleError = spyOn(
      app.injector.get(ErrorHandler),
      'handleError',
    ).and.callThrough();
  }

  afterEach(() => {
    if (!app.destroyed) {
      app.destroy();
    }
  });

  /** Dispatches as the browser does; Jasmine would count it as a failure. */
  function dispatch(event: Event): Promise<void> {
    return jasmine.spyOnGlobalErrorsAsync(() => {
      window.dispatchEvent(event);
      return Promise.resolve();
    });
  }

  /** Lets zone.js report the rejections of the last microtasks. */
  function nextTask(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve));
  }

  describe('with zone.js', () => {
    beforeEach(() => start(false));

    it('reports a rejection in the Angular zone once', async () => {
      const failure = new Error('rejected in the zone');
      await jasmine.spyOnGlobalErrorsAsync(async (globalErrors) => {
        app.injector.get(NgZone).run(() => {
          void Promise.reject(failure);
        });
        await nextTask();
        expect(globalErrors).not.toHaveBeenCalled();
      });

      expect(handleError).toHaveBeenCalledOnceWith(failure);
      expect(unhandledEntries()).toBe(1);
    });

    it('reports an error thrown in the Angular zone once', async () => {
      const failure = new Error('thrown in the zone');
      await jasmine.spyOnGlobalErrorsAsync(async (globalErrors) => {
        app.injector.get(NgZone).run(() => {
          setTimeout(() => {
            throw failure;
          });
        });
        await nextTask();
        expect(globalErrors).not.toHaveBeenCalled();
      });

      expect(handleError).toHaveBeenCalledOnceWith(failure);
      expect(unhandledEntries()).toBe(1);
    });

    it('reports an error thrown outside the Angular zone once', async () => {
      const failure = new Error('thrown outside the zone');
      await jasmine.spyOnGlobalErrorsAsync(async () => {
        Zone.root.run(() => {
          setTimeout(() => {
            throw failure;
          });
        });
        await nextTask();
      });

      expect(handleError).toHaveBeenCalledOnceWith(failure);
      expect(unhandledEntries()).toBe(1);
    });
  });

  describe('without zone.js', () => {
    beforeEach(() => start(true));

    it('reports an unhandled rejection once and keeps it from the console', async () => {
      const failure = new Error('rejected without zone');
      const event = new PromiseRejectionEvent('unhandledrejection', {
        promise: new Promise(() => undefined),
        reason: failure,
        cancelable: true,
      });

      await dispatch(event);

      expect(handleError).toHaveBeenCalledOnceWith(failure);
      expect(event.defaultPrevented).toBeTrue();
      expect(unhandledEntries()).toBe(1);
    });

    it('reports an uncaught error once', async () => {
      const failure = new Error('thrown without zone');
      const event = new ErrorEvent('error', {
        error: failure,
        message: failure.message,
        cancelable: true,
      });

      await dispatch(event);

      expect(handleError).toHaveBeenCalledOnceWith(failure);
      expect(event.defaultPrevented).toBeTrue();
      expect(unhandledEntries()).toBe(1);
    });

    it('logs no ResizeObserver notice', async () => {
      await dispatch(
        new ErrorEvent('error', {
          message:
            'ResizeObserver loop completed with undelivered notifications.',
          cancelable: true,
        }),
      );

      expect(handleError).toHaveBeenCalledTimes(1);
      expect(console.error).not.toHaveBeenCalled();
      expect(unhandledEntries()).toBe(0);
    });

    it('logs an error event without an error by its message', async () => {
      await dispatch(
        new ErrorEvent('error', { message: 'Script error.', cancelable: true }),
      );

      const [reported] = handleError.calls.mostRecent().args as [Error];
      expect(reported.message).toContain('Script error.');
      expect(unhandledEntries()).toBe(1);
    });

    it('stops listening when the app is destroyed', async () => {
      app.destroy();
      await dispatch(
        new ErrorEvent('error', { error: new Error('after the app') }),
      );

      expect(handleError).not.toHaveBeenCalled();
    });
  });
});
