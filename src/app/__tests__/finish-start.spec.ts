import moment from 'moment';
import { of, throwError } from 'rxjs';

import { Settings } from '../../classes/settings/settings';
import { AppComponent } from '../app.component';

interface Start {
  __finishStart: () => Promise<void>;
  __useDeviceLanguage: () => Promise<void>;
  __setDeviceLanguage: () => Promise<void>;
}

/** The start after every collection is read, `initApp` its last step. */
function start(initApp: () => Promise<void>) {
  const steps: string[] = [];
  const component = Object.assign(Object.create(AppComponent.prototype), {
    uiLog: jasmine.createSpyObj('UILog', ['log', 'info', 'error']),
    uiExportImportHelper: { allCollectionsRead: () => undefined },
    __setDeviceLanguage: () => Promise.resolve(),
    _translate: { use: () => of({}) },
    __checkUpdate: jasmine
      .createSpy('__checkUpdate')
      .and.returnValue(Promise.resolve(undefined)),
    brewReferences: { logMissingReferences: () => undefined },
    deleteCommands: jasmine.createSpyObj('DeleteCommands', {
      finishInterrupted: Promise.resolve(),
    }),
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
  // The English fallback sets the global moment locale.
  let locale: string;
  beforeEach(() => (locale = moment.locale()));
  afterEach(() => moment.locale(locale));

  it('gets ready and opens the start view', async () => {
    const { component, steps, uiLog } = start(() => Promise.resolve());

    await component.__finishStart();

    expect(steps).toEqual(['ready 1', 'start view']);
    expect(uiLog.error).not.toHaveBeenCalled();
  });

  it('still runs the data updates and an interrupted delete when the language fails', async () => {
    const initApp = jasmine
      .createSpy('initApp')
      .and.returnValue(Promise.resolve());
    const { component, steps, uiLog } = start(initApp);
    const parts = component as unknown as {
      __setDeviceLanguage: () => Promise<void>;
      _translate: { use: jasmine.Spy };
      __checkUpdate: jasmine.Spy;
      deleteCommands: { finishInterrupted: jasmine.Spy };
    };
    parts.__setDeviceLanguage = () => Promise.reject(new Error('no texts'));
    parts._translate = {
      use: jasmine.createSpy('use').and.returnValue(of({})),
    };

    await component.__finishStart();

    expect(parts._translate.use).toHaveBeenCalledOnceWith('en');
    expect(parts.__checkUpdate).toHaveBeenCalled();
    expect(parts.deleteCommands.finishInterrupted).toHaveBeenCalled();
    expect(initApp).toHaveBeenCalled();
    expect(steps).toEqual(['ready 1', 'start view']);
    expect(uiLog.error).toHaveBeenCalledOnceWith(
      'Language could not be set, using English',
      jasmine.objectContaining({ message: 'no texts' }),
    );
  });

  it('goes on when even the English texts cannot be loaded', async () => {
    const initApp = jasmine
      .createSpy('initApp')
      .and.returnValue(Promise.resolve());
    const { component, steps } = start(initApp);
    Object.assign(component, {
      __setDeviceLanguage: () => Promise.reject(new Error('no texts')),
      _translate: { use: () => throwError(() => new Error('no en')) },
    });

    await component.__finishStart();

    expect(initApp).toHaveBeenCalled();
    expect(steps).toEqual(['ready 1', 'start view']);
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
  it('rejects when the language cannot be used, which the start catches', async () => {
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
