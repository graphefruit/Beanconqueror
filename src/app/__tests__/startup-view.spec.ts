import { BrewInstanceHelper } from '../../classes/brew/brew';
import { Logger } from '../../classes/devices/common/logger';
import { PreparationDeviceType } from '../../classes/preparationDevice';
import { Settings } from '../../classes/settings/settings';
import { PREPARATION_TYPES } from '../../enums/preparations/preparationTypes';
import { STARTUP_VIEW_ENUM } from '../../enums/settings/startupView';
import { DeviceState } from '../../stores/devices/device-state';
import { AppComponent } from '../app.component';

interface StartView {
  __checkStartupView: () => Promise<void>;
  __initApp: (_signal: undefined) => Promise<void>;
}

describe('AppComponent start view', () => {
  function startComponent(
    view: STARTUP_VIEW_ENUM,
    preparations: readonly object[],
    navigation: () => Promise<boolean> = () => Promise.resolve(true),
  ) {
    const navigate = jasmine
      .createSpy('navigate')
      .and.callFake((path: string[]) =>
        path[0] === '/home/dashboard' ? Promise.resolve(true) : navigation(),
      );
    const trackEvent = jasmine.createSpy('trackEvent');
    const showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    const trackNewBrew = jasmine.createSpy('trackNewBrew').and.resolveTo();
    const component = Object.assign(Object.create(AppComponent.prototype), {
      router: { navigate },
      uiSettingsStorage: { getSettings: () => ({ startup_view: view }) },
      uiAnalytics: { trackEvent },
      uiLog: jasmine.createSpyObj('UILog', ['log', 'info', 'error']),
      uiAlert: { showMessage },
      intentHandlerService: { hadLink: () => false },
      __trackNewBrew: trackNewBrew,
      uiPreparationStorage: {
        getAllEntries: () => preparations,
        getByUUID: (uuid: string) =>
          preparations.find(
            (entry) =>
              (entry as { config: { uuid: string } }).config.uuid === uuid,
          ),
      },
    }) as StartView;
    return { component, navigate, trackEvent, showMessage, trackNewBrew };
  }
  const sanremo = {
    config: { uuid: 'espresso' },
    type: PREPARATION_TYPES.SANREMO_YOU,
    finished: false,
    connectedPreparationDevice: { type: PreparationDeviceType.SANREMO_YOU },
  };
  const machinePage = ['/home/profile/preparations', 'espresso', 'machine'];

  it('opens the machine page of the connected Sanremo YOU', async () => {
    const { component, navigate, trackEvent, showMessage } = startComponent(
      STARTUP_VIEW_ENUM.SANREMO_YOU,
      [sanremo],
    );

    await component.__checkStartupView();

    expect(navigate).toHaveBeenCalledOnceWith(machinePage, {
      replaceUrl: true,
    });
    // The tracking keeps sending only the number of the view.
    expect(trackEvent.calls.mostRecent().args[2]).toBe('4');
    expect(showMessage).not.toHaveBeenCalled();
  });

  it('opens Home while no Sanremo YOU has a connection', async () => {
    const { component, navigate } = startComponent(
      STARTUP_VIEW_ENUM.SANREMO_YOU,
      [{ ...sanremo, finished: true }],
    );

    await component.__checkStartupView();

    expect(navigate).toHaveBeenCalledOnceWith(['/home/dashboard'], {
      replaceUrl: true,
    });
  });

  it('opens the new brew over the brews tab', async () => {
    const { component, navigate, trackNewBrew } = startComponent(
      STARTUP_VIEW_ENUM.ADD_BREW,
      [],
    );

    await component.__checkStartupView();

    expect(navigate).toHaveBeenCalledOnceWith(['/home/brews'], {
      replaceUrl: true,
    });
    expect(trackNewBrew).toHaveBeenCalledTimes(1);
  });

  it('falls back to Home with a message when the start view fails', async () => {
    const { component, navigate, showMessage, trackNewBrew } = startComponent(
      STARTUP_VIEW_ENUM.ADD_BREW,
      [],
      () => Promise.reject(new Error('Loading chunk failed')),
    );

    await component.__checkStartupView();

    expect(navigate.calls.mostRecent().args).toEqual([
      ['/home/dashboard'],
      { replaceUrl: true },
    ]);
    expect(showMessage).toHaveBeenCalledOnceWith(
      'STARTUP_VIEW_NOT_OPENED',
      undefined,
      undefined,
      true,
    );
    expect(trackNewBrew).not.toHaveBeenCalled();
  });

  it('leaves the page alone when a later navigation took over', async () => {
    const { component, navigate, showMessage } = startComponent(
      STARTUP_VIEW_ENUM.BEANS_PAGE,
      [],
      () => Promise.resolve(false),
    );

    await component.__checkStartupView();

    expect(navigate).toHaveBeenCalledTimes(1);
    expect(showMessage).not.toHaveBeenCalled();
  });

  describe('with a page that keeps loading', () => {
    beforeEach(() => jasmine.clock().install());
    afterEach(() => jasmine.clock().uninstall());

    it('falls back to Home with a message after 15 s', async () => {
      const { component, navigate, showMessage } = startComponent(
        STARTUP_VIEW_ENUM.SANREMO_YOU,
        [sanremo],
        () => new Promise<boolean>(() => undefined),
      );

      const start = component.__checkStartupView();
      jasmine.clock().tick(14999);
      await Promise.resolve();
      expect(navigate).toHaveBeenCalledTimes(1);
      jasmine.clock().tick(1);
      await start;

      expect(navigate.calls.mostRecent().args[0]).toEqual(['/home/dashboard']);
      expect(showMessage).toHaveBeenCalledTimes(1);
    });
  });

  describe('at a cold start', () => {
    beforeEach(() => {
      // The device connect waits 3 s; it is not part of this.
      jasmine.clock().install();
      spyOn(BrewInstanceHelper, 'forgetOnChange');
    });

    afterEach(() => {
      jasmine.clock().uninstall();
      // __initApp switches the global logger off with default settings.
      Logger.enableLog();
    });

    it('does not wait for the start view, whose route waits for the app to be ready', async () => {
      const stub = () => jasmine.createSpy().and.resolveTo();
      const settings = Object.assign(new Settings(), {
        startup_view: STARTUP_VIEW_ENUM.SANREMO_YOU,
      });
      // The resolver of every route holds the navigation until setAppReady,
      // which only comes after __initApp.
      const navigate = jasmine
        .createSpy('navigate')
        .and.returnValue(new Promise<boolean>(() => undefined));
      const component = Object.assign(Object.create(AppComponent.prototype), {
        router: { navigate },
        uiAnalytics: {
          initializeTracking: stub(),
          trackEvent: jasmine.createSpy(),
        },
        themeService: { initialize: stub() },
        uiUpdate: { checkUpdateScreen: stub() },
        uiSettingsStorage: { getSettings: () => settings },
        uiPreparationStorage: { getAllEntries: () => [sanremo] },
        uiLog: jasmine.createSpyObj('UILog', ['log', 'info', 'error']),
        deviceState: new DeviceState(),
        __registerBack: stub(),
        __checkWelcomePage: stub(),
        __checkAnalyticsInformationPage: stub(),
        __checkPleaseActivateAnalyticsPage: stub(),
        __attachOnDevicePause: stub(),
        __attachOnDeviceResume: stub(),
        initialDataTrackings: stub(),
      }) as StartView;

      let finished = false;
      void component.__initApp(undefined).then(() => (finished = true));
      for (let i = 0; i < 50; i++) {
        await Promise.resolve();
      }

      expect(finished).toBeTrue();
    });
  });
});
