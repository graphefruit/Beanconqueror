import { throwError } from 'rxjs';

import { Settings } from '../../classes/settings/settings';
import { AppComponent } from '../app.component';

interface Start {
  __finishStart: () => Promise<void>;
  __setDeviceLanguage: () => Promise<void>;
}

/** The start after every collection is read, `initApp` its last step. */
function start(initApp: () => Promise<void>) {
  const steps: string[] = [];
  const component = Object.assign(Object.create(AppComponent.prototype), {
    uiLog: jasmine.createSpyObj('UILog', ['log', 'info', 'error']),
    uiExportImportHelper: { allCollectionsRead: () => undefined },
    __setDeviceLanguage: () => Promise.resolve(),
    __checkUpdate: () => Promise.resolve(undefined),
    brewReferences: { logMissingReferences: () => undefined },
    deleteCommands: { finishInterrupted: () => Promise.resolve() },
    __initApp: initApp,
    uiHelper: { setAppReady: (ready: number) => steps.push(`ready ${ready}`) },
    __checkStartupView: () => {
      steps.push('start view');
      return Promise.resolve();
    },
    attachmentManifest: { start: () => Promise.resolve() },
    uiAlert: {
      showAppShetItSelfMessage: () => {
        steps.push('message');
        return Promise.resolve();
      },
    },
  });
  return { component: component as Start, steps, uiLog: component.uiLog };
}

describe('AppComponent finishing the start', () => {
  it('gets ready and opens the start view', async () => {
    const { component, steps, uiLog } = start(() => Promise.resolve());

    await component.__finishStart();

    expect(steps).toEqual(['ready 1', 'start view']);
    expect(uiLog.error).not.toHaveBeenCalled();
  });

  it('still gets ready when a step fails, and says the start failed', async () => {
    const { component, steps, uiLog } = start(() =>
      Promise.reject(new Error('broken')),
    );

    await component.__finishStart();

    expect(steps).toEqual(['ready 1', 'start view', 'message']);
    expect(uiLog.error).toHaveBeenCalledOnceWith(
      'App could not finish starting',
      jasmine.objectContaining({ message: 'broken' }),
    );
  });
});

describe('AppComponent setting the language at the start', () => {
  it('rejects when the language cannot be used, so the start goes on', async () => {
    const component = Object.assign(Object.create(AppComponent.prototype), {
      uiSettingsStorage: {
        getSettings: () => Object.assign(new Settings(), { language: 'de' }),
      },
      platform: { is: () => false },
      uiLog: jasmine.createSpyObj('UILog', ['log', 'info', 'error']),
      _translate: { use: () => throwError(() => new Error('no texts')) },
    }) as Start;

    await expectAsync(component.__setDeviceLanguage()).toBeRejectedWithError(
      'no texts',
    );
  });
});
