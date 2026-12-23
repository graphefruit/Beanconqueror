import { EMPTY } from 'rxjs';

import { Logger } from '../../classes/devices/common/logger';
import { createMockUILog } from '../../test-utils';
import { AppComponent } from '../app.component';

describe('The look of the status bar and the keyboard at the start', () => {
  it('does not keep the app from starting when the system refuses it', async () => {
    spyOn(Logger, 'attachOnLog').and.returnValue(EMPTY);
    spyOn(Logger, 'disableLog');
    const uiLog = createMockUILog();
    // The browser of the tests has no status bar: its plugin rejects every call.
    const next = new Promise<string>((resolve) => {
      const component = Object.assign(Object.create(AppComponent.prototype), {
        platform: {
          ready: () => Promise.resolve(),
          is: (_platform: string) => _platform === 'capacitor',
        },
        uiLog,
        uiStorage: { init: () => Promise.resolve() },
        uiExportImportHelper: {
          checkDatabaseReadable: () => Promise.resolve(),
          // The next step the start waits for, and where this test ends.
          checkBackup: () => {
            resolve('goes on');
            return new Promise(() => undefined);
          },
        },
        deviceIdentity: { initialize: () => Promise.resolve() },
        deletionJournal: { initialize: () => Promise.resolve() },
        router: { events: EMPTY },
        uiFileHelper: { clearShareDirectory: () => Promise.resolve() },
      }) as { __appReady: () => void };
      component.__appReady();
    });

    expect(await next).toBe('goes on');
    expect(uiLog.error).toHaveBeenCalled();
  });
});
