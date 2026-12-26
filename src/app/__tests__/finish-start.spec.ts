import { AppComponent } from '../app.component';

interface Start {
  __finishStart: () => Promise<void>;
  startSplash: { shown: Promise<void> };
  swiperDefined?: Promise<void>;
}

/** The start after every collection is read, `initApp` its last step. */
function start(initApp: () => Promise<void>) {
  const steps: string[] = [];
  const component = Object.assign(Object.create(AppComponent.prototype), {
    uiLog: jasmine.createSpyObj('UILog', ['log', 'info', 'error']),
    uiExportImportHelper: { allCollectionsRead: () => undefined },
    startLanguage: {
      useDeviceLanguage: () => {
        steps.push('language');
        return Promise.resolve();
      },
    },
    __checkUpdate: jasmine
      .createSpy('__checkUpdate')
      .and.returnValue(Promise.resolve(undefined)),
    brewReferences: {
      logMissingReferences: () => steps.push('missing references'),
    },
    deleteCommands: jasmine.createSpyObj('DeleteCommands', {
      finishInterrupted: Promise.resolve(),
    }),
    __initApp: initApp,
    uiHelper: { setAppReady: (ready: number) => steps.push(`ready ${ready}`) },
    __checkStartupView: () => {
      steps.push('start view');
      return Promise.resolve();
    },
    attachmentManifest: {
      start: () => {
        steps.push('attachment manifest');
        return Promise.resolve();
      },
    },
    initialDataTrackings: () => {
      steps.push('first data');
      return Promise.reject(new Error('offline'));
    },
    startSplash: { shown: new Promise<void>(() => undefined) },
    uiBrewHelper: {
      loadBrewForm: () => {
        steps.push('brew form');
        return Promise.resolve();
      },
    },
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

    expect(steps).toEqual(['language', 'ready 1', 'start view']);
    expect(uiLog.error).not.toHaveBeenCalled();
  });

  it('still gets ready when a step fails, and says the start failed', async () => {
    const { component, steps, uiLog } = start(() =>
      Promise.reject(new Error('broken')),
    );

    await component.__finishStart();

    expect(steps).toEqual(['language', 'ready 1', 'start view', 'message']);
    expect(uiLog.error).toHaveBeenCalledOnceWith(
      'App could not finish starting',
      jasmine.objectContaining({ message: 'broken' }),
    );
  });

  it('waits for Swiper before the start view and its dialogs', async () => {
    const { component, steps } = start(() => {
      steps.push('dialogs');
      return Promise.resolve();
    });
    let defineSwiper: () => void = () => undefined;
    component.swiperDefined = new Promise<void>((resolve) => {
      defineSwiper = resolve;
    });

    const started = component.__finishStart();
    await new Promise((resolve) => setTimeout(resolve));
    expect(steps).toEqual([]);

    defineSwiper();
    await started;
    expect(steps).toEqual(['language', 'dialogs', 'ready 1', 'start view']);
  });

  it('logs and starts background work only after the first frame', async () => {
    const { component, steps, uiLog } = start(() => Promise.resolve());
    let splashGone: () => void = () => undefined;
    component.startSplash = {
      shown: new Promise<void>((resolve) => {
        splashGone = resolve;
      }),
    };

    await component.__finishStart();
    await new Promise((resolve) => setTimeout(resolve));
    expect(steps).toEqual(['language', 'ready 1', 'start view']);

    splashGone();
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(steps).toEqual([
      'language',
      'ready 1',
      'start view',
      'missing references',
      'brew form',
      'attachment manifest',
      'first data',
    ]);
    expect(uiLog.error).toHaveBeenCalledOnceWith(
      'First data could not be tracked',
      jasmine.objectContaining({ message: 'offline' }),
    );
  });
});
