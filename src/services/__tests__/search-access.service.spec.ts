import { TestBed } from '@angular/core/testing';

import { Platform } from '@ionic/angular';

import { Capacitor } from '@capacitor/core';

import {
  FakeBluetoothAccess,
  fakePlatform,
} from '../../test-utils/fake-bluetooth-access';
import { CoffeeBluetoothDevicesService } from '../coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { LocalNetworkAccess } from '../local-network-access.service';
import { SearchAccess } from '../search-access.service';
import { UIAlert } from '../uiAlert';
import { UILog } from '../uiLog';

describe('SearchAccess', () => {
  let phone: FakeBluetoothAccess;
  let explained: string[];
  let openSettings: jasmine.Spy;
  let platform: ReturnType<typeof fakePlatform>;
  let logError: jasmine.Spy;

  function on(name: 'android' | 'ios'): SearchAccess {
    phone = new FakeBluetoothAccess();
    explained = [];
    platform = fakePlatform(name);
    openSettings = jasmine.createSpy('openSettings').and.resolveTo(true);
    logError = jasmine.createSpy('error');
    spyOn(Capacitor, 'getPlatform').and.returnValue(name);
    TestBed.configureTestingModule({
      providers: [
        { provide: CoffeeBluetoothDevicesService, useValue: phone },
        { provide: Platform, useValue: platform },
        { provide: LocalNetworkAccess, useValue: { openSettings } },
        {
          provide: UIAlert,
          useValue: {
            showMessage: (key: string) => {
              explained.push(key);
              return Promise.resolve();
            },
          },
        },
        { provide: UILog, useValue: { error: logError } },
      ],
    });
    return TestBed.inject(SearchAccess);
  }

  it('reads without asking', async () => {
    const access = on('android');
    expect(await access.read()).toBeUndefined();

    phone.on = false;
    expect(await access.read()).toEqual({ reason: 'bluetooth-off' });

    phone.nearby = false;
    expect(await access.read()).toEqual({ reason: 'permission' });

    phone.askable = false;
    expect(await access.read()).toEqual({
      reason: 'permission',
      askable: false,
    });
    expect(phone.asked).toEqual([]);
    expect(explained).toEqual([]);
  });

  it('explains and asks for the location up to Android 11', async () => {
    const access = on('android');
    phone.location = false;
    phone.answer = () => (phone.location = true);

    expect(await access.ask()).toBeUndefined();
    expect(explained).toEqual(['BLUETOOTH_REQUEST_PERMISSION.LOCATION']);
    expect(phone.asked).toEqual(['location']);
  });

  it('explains and asks for nearby devices from Android 12 on', async () => {
    const access = on('android');
    phone.nearby = false;
    phone.answer = () => (phone.nearby = true);
    phone.on = false;

    expect(await access.ask()).toEqual({ reason: 'bluetooth-off' });
    expect(explained).toEqual(['BLUETOOTH_REQUEST_PERMISSION.BLUETOOTH']);
    expect(phone.asked).toEqual(['nearby']);
  });

  it('looks again after a refusal, which may have been for good', async () => {
    const access = on('android');
    phone.nearby = false;
    phone.answer = () => (phone.askable = false);

    const problem = await access.ask();
    expect(problem && access.told(problem).action).toBe('settings');

    // Android would show nothing, so nothing is explained either.
    explained = [];
    expect(await access.ask()).toEqual(problem);
    expect(explained).toEqual([]);
    expect(phone.asked).toEqual(['nearby']);
  });

  it('asks nothing on an iPhone, which asks by itself', async () => {
    const access = on('ios');
    phone.on = false;

    const problem = await access.ask();
    expect(problem && access.told(problem).word).toBe(
      'SCALE_SEARCH.BLUETOOTH_OFF_OR_NOT_ALLOWED',
    );
    expect(phone.asked).toEqual([]);
  });

  it('takes a phone that does not answer for one without Bluetooth', async () => {
    const access = on('android');
    phone.isBleEnabled = () => Promise.reject(new Error('no plugin'));
    expect(await access.read()).toEqual({ reason: 'bluetooth-off' });

    phone.nearby = false;
    phone.requestBluetoothPermissions = () => Promise.reject(new Error('gone'));
    expect(await access.ask()).toEqual({ reason: 'bluetooth-off' });
    expect(logError).toHaveBeenCalledTimes(2);
  });

  it('tells of a return, but not of a question that put the app aside', async () => {
    const access = on('android');
    let returns = 0;
    access.returned.subscribe(() => returns++);
    phone.nearby = false;
    phone.answer = () => platform.resume.next();

    await access.ask();
    expect(phone.asked).toEqual(['nearby']);
    expect(returns).toBe(0);

    platform.resume.next();
    expect(returns).toBe(1);
  });

  it('no longer offers the settings once an iPhone did not open them', async () => {
    const access = on('ios');
    expect(await access.openSettings()).toBeTrue();
    expect(access.settingsReachable()).toBeTrue();

    openSettings.and.resolveTo(false);
    expect(await access.openSettings()).toBeFalse();
    expect(access.settingsReachable()).toBeFalse();
  });

  it('keeps offering them on Android, where it is the only way', async () => {
    const access = on('android');
    openSettings.and.resolveTo(false);

    expect(await access.openSettings()).toBeFalse();
    expect(access.settingsReachable()).toBeTrue();
  });
});
