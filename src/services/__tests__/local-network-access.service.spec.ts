import { TestBed } from '@angular/core/testing';

import { AppLauncher } from '@capacitor/app-launcher';
import { AppLauncherWeb } from '@capacitor/app-launcher/dist/esm/web';
import { Capacitor } from '@capacitor/core';

import { NetworkAccess } from '../../native/local-network-plugin';
import {
  LOCAL_NETWORK,
  LocalNetworkAccess,
} from '../local-network-access.service';
import { UIAlert } from '../uiAlert';
import { UILog } from '../uiLog';

const answer = (
  state: NetworkAccess['state'],
  silent = false,
): NetworkAccess => ({ state, silent });

describe('LocalNetworkAccess', () => {
  let plugin: Record<'access' | 'requestAccess' | 'openSettings', jasmine.Spy>;
  let alert: Record<
    'showMessage' | 'showConfirmWithYesNoTranslation',
    jasmine.Spy
  >;
  let logError: jasmine.Spy;

  function on(platform: string): LocalNetworkAccess {
    spyOn(Capacitor, 'getPlatform').and.returnValue(platform);
    return TestBed.inject(LocalNetworkAccess);
  }

  beforeEach(() => {
    plugin = {
      access: jasmine.createSpy('access'),
      requestAccess: jasmine.createSpy('requestAccess'),
      openSettings: jasmine.createSpy('openSettings').and.resolveTo(true),
    };
    alert = {
      showMessage: jasmine.createSpy('showMessage').and.resolveTo(),
      showConfirmWithYesNoTranslation: jasmine.createSpy('showConfirm'),
    };
    logError = jasmine.createSpy('error');
    TestBed.configureTestingModule({
      providers: [
        { provide: LOCAL_NETWORK, useValue: plugin },
        { provide: UIAlert, useValue: alert },
        { provide: UILog, useValue: { error: logError } },
      ],
    });
  });

  it('asks nothing on iOS, which asks by itself', async () => {
    const access = on('ios');

    expect(access.needed).toBeFalse();
    expect(await access.allowed('http://10.0.0.2', 'always')).toBeTrue();
    expect(plugin.access).not.toHaveBeenCalled();
  });

  it('hands over the host alone, and nothing for what is no address', async () => {
    plugin.access.and.resolveTo(answer('free'));
    const access = on('android');

    await access.allowed(
      ' https://me:secret@plug.fritz.box:8080/off?key=1 ',
      'always',
    );
    await access.allowed('192.168.1.5/relay', 'always');
    await access.allowed('http://[fd00::1]/', 'always');
    expect(plugin.access.calls.allArgs()).toEqual([
      [{ host: 'plug.fritz.box' }],
      [{ host: '192.168.1.5' }],
      [{ host: 'fd00::1' }],
    ]);

    plugin.access.calls.reset();
    expect(await access.allowed(undefined, 'always')).toBeTrue();
    expect(await access.allowed('http://', 'always')).toBeTrue();
    expect(plugin.access).not.toHaveBeenCalled();
  });

  it('explains before Android asks, and takes its answer', async () => {
    plugin.access.and.resolveTo(answer('unasked'));
    plugin.requestAccess.and.resolveTo(answer('free'));
    const access = on('android');

    expect(await access.allowed('http://10.0.0.2', 'unasked')).toBeTrue();
    expect(alert.showMessage).toHaveBeenCalledBefore(plugin.requestAccess);

    plugin.requestAccess.and.resolveTo(answer('refused'));
    expect(await access.allowed('http://10.0.0.2', 'unasked')).toBeFalse();
  });

  it('says nothing where Android grants without a question', async () => {
    plugin.access.and.resolveTo(answer('unasked', true));
    plugin.requestAccess.and.resolveTo(answer('free', true));

    expect(
      await on('android').allowed('http://10.0.0.2', 'unasked'),
    ).toBeTrue();
    expect(alert.showMessage).not.toHaveBeenCalled();
  });

  it('asks again after a refusal only when the user wants the connection', async () => {
    plugin.access.and.resolveTo(answer('refused'));
    plugin.requestAccess.and.resolveTo(answer('free'));
    const access = on('android');

    expect(await access.allowed('http://10.0.0.2', 'unasked')).toBeFalse();
    expect(plugin.requestAccess).not.toHaveBeenCalled();
    expect(await access.allowed('http://10.0.0.2', 'always')).toBeTrue();
  });

  it('takes back a refusal once Bluetooth is allowed, without a word', async () => {
    plugin.access.and.resolveTo(answer('refused', true));
    plugin.requestAccess.and.resolveTo(answer('free', true));

    expect(
      await on('android').allowed('http://10.0.0.2', 'unasked'),
    ).toBeTrue();
    expect(alert.showMessage).not.toHaveBeenCalled();
  });

  it('announces no question Android does not ask any more', async () => {
    plugin.access.and.resolveTo(answer('denied'));
    plugin.requestAccess.and.resolveTo(answer('denied'));

    expect(
      await on('android').allowed('http://10.0.0.2', 'always'),
    ).toBeFalse();
    expect(plugin.requestAccess).toHaveBeenCalledTimes(1);
    expect(alert.showMessage).not.toHaveBeenCalled();
  });

  it('neither asks nor tells once it is not wanted any more', async () => {
    let wanted = true;
    plugin.access.and.callFake(() => {
      wanted = false;
      return Promise.resolve(answer('unasked'));
    });

    expect(
      await on('android').allowedOrTold(
        'http://10.0.0.2',
        'unasked',
        () => wanted,
      ),
    ).toBeFalse();
    expect(alert.showMessage).not.toHaveBeenCalled();
    expect(alert.showConfirmWithYesNoTranslation).not.toHaveBeenCalled();
    expect(plugin.requestAccess).not.toHaveBeenCalled();
  });

  it('asks one question for two connections at a time', async () => {
    plugin.access.and.returnValues(
      Promise.resolve(answer('unasked')),
      Promise.resolve(answer('free')),
    );
    plugin.requestAccess.and.resolveTo(answer('free'));
    const access = on('android');

    expect(
      await Promise.all([
        access.allowed('http://10.0.0.2', 'unasked'),
        access.allowed('http://10.0.0.3', 'unasked'),
      ]),
    ).toEqual([true, true]);
    expect(plugin.requestAccess).toHaveBeenCalledTimes(1);
  });

  it('lets the connection tell when Android does not answer', async () => {
    plugin.access.and.rejectWith(new Error('no plugin'));

    expect(await on('android').allowed('http://10.0.0.2', 'always')).toBeTrue();
    expect(logError).toHaveBeenCalled();
  });

  it('tells of a refusal and looks again after the settings', async () => {
    plugin.access.and.resolveTo(answer('refused'));
    alert.showConfirmWithYesNoTranslation.and.resolveTo('NO');
    const access = on('android');
    expect(
      await access.allowedOrTold('http://10.0.0.2', 'unasked'),
    ).toBeFalse();
    expect(plugin.openSettings).not.toHaveBeenCalled();

    alert.showConfirmWithYesNoTranslation.and.resolveTo('YES');
    plugin.openSettings.and.callFake(() => {
      plugin.access.and.resolveTo(answer('free'));
      return Promise.resolve(true);
    });
    expect(await access.allowedOrTold('http://10.0.0.2', 'unasked')).toBeTrue();
  });

  it('says on Android that the settings did not open', async () => {
    const access = on('android');
    expect(await access.openSettings()).toBeTrue();
    expect(alert.showMessage).not.toHaveBeenCalled();

    plugin.openSettings.and.rejectWith(new Error('none'));
    expect(await access.openSettings()).toBeFalse();
    expect(logError).toHaveBeenCalled();
    expect(alert.showMessage).toHaveBeenCalledOnceWith(
      'DEVICES.OPEN_APP_SETTINGS_FAILED',
      undefined,
      undefined,
      true,
    );
  });

  it('leaves it to the caller on an iPhone, where the way can be left out', async () => {
    plugin.openSettings.and.resolveTo(false);

    expect(await on('ios').openSettings()).toBeFalse();
    expect(alert.showMessage).not.toHaveBeenCalled();
  });

  it('opens the page of the app on an iPhone by its address', async () => {
    TestBed.resetTestingModule();
    // Loaded before the spy; the plugin looks up its web part on first use.
    await AppLauncher.canOpenUrl({ url: 'app-settings:' });
    const openUrl = spyOn(AppLauncherWeb.prototype, 'openUrl').and.resolveTo({
      completed: true,
    });

    spyOn(Capacitor, 'getPlatform').and.returnValue('ios');

    expect(await TestBed.inject(LOCAL_NETWORK).openSettings()).toBeTrue();
    expect(openUrl).toHaveBeenCalledOnceWith({ url: 'app-settings:' });
  });
});
