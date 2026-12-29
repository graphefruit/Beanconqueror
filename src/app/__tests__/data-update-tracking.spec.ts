import { BrewInstanceHelper } from '../../classes/brew/brew';
import { Logger } from '../../classes/devices/common/logger';
import { Settings } from '../../classes/settings/settings';
import { DataUpdateSignal } from '../../services/dataUpdates/data-update-rules';
import { DeviceState } from '../../stores/devices/device-state';
import { AppComponent } from '../app.component';

/** Runs the end of the start with every page and device step stubbed. */
async function initApp(
  _dataUpdate: DataUpdateSignal | undefined,
  _pages: Record<string, unknown> = {},
) {
  const trackEvent = jasmine.createSpy('trackEvent');
  const stub = () => jasmine.createSpy().and.resolveTo();
  const component = Object.assign(Object.create(AppComponent.prototype), {
    uiAnalytics: { initializeTracking: stub(), trackEvent },
    themeService: { initialize: stub() },
    whatsNewStart: { show: stub() },
    uiSettingsStorage: { getSettings: () => new Settings() },
    deviceState: new DeviceState(),
    __registerBack: stub(),
    __checkWelcomePage: stub(),
    __checkAnalyticsInformationPage: stub(),
    __checkPleaseActivateAnalyticsPage: stub(),
    __attachOnDevicePause: stub(),
    __attachOnDeviceResume: stub(),
    ..._pages,
  }) as {
    __initApp: (_signal: DataUpdateSignal | undefined) => Promise<void>;
  };
  await component.__initApp(_dataUpdate);
  return trackEvent.calls
    .allArgs()
    .filter(([, action]) => action === 'DATA_UPDATE');
}

describe('AppComponent data update tracking at the start', () => {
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

  it('sends the outcome of the data updates once', async () => {
    expect(await initApp('open:UPDATE_17')).toEqual([
      ['STARTUP', 'DATA_UPDATE', 'open:UPDATE_17'],
    ]);
  });

  it('leaves the first data for after the start, which would wait for the network', async () => {
    const initialDataTrackings = jasmine.createSpy().and.resolveTo();

    await initApp(undefined, { initialDataTrackings });

    expect(initialDataTrackings).not.toHaveBeenCalled();
  });

  it('sends nothing when no update was open', async () => {
    expect(await initApp(undefined)).toEqual([]);
  });

  it('asks about analytics before the welcome', async () => {
    const question = jasmine.createSpy('question').and.resolveTo();
    const welcome = jasmine.createSpy('welcome').and.resolveTo();

    await initApp(undefined, {
      __checkAnalyticsInformationPage: question,
      __checkWelcomePage: welcome,
    });

    expect(question).toHaveBeenCalledBefore(welcome);
  });

  it("shows what's new after the welcome, with the backup of the updates", async () => {
    const welcome = jasmine.createSpy('welcome').and.resolveTo(false);
    const show = jasmine.createSpy('show').and.resolveTo();

    await initApp('done', {
      __checkWelcomePage: welcome,
      whatsNewStart: { show },
    });

    expect(welcome).toHaveBeenCalledBefore(show);
    expect(show).toHaveBeenCalledOnceWith(false, true);
  });

  it("counts a new installation for what's new once it was welcomed", async () => {
    const show = jasmine.createSpy('show').and.resolveTo();

    await initApp(undefined, {
      __checkWelcomePage: jasmine.createSpy('welcome').and.resolveTo(true),
      whatsNewStart: { show },
    });

    expect(show).toHaveBeenCalledOnceWith(true, false);
  });
});
