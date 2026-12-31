import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';

import { Platform } from '@ionic/angular';

import { Subject } from 'rxjs';

import { SayingScale } from '../../../../brew-session/__tests__/linked-scale';
import { BluetoothTypes } from '../../../../classes/devices/types';
import { Settings } from '../../../../classes/settings/settings';
import { ISettings } from '../../../../interfaces/settings/iSettings';
import { Announcer } from '../../../../services/a11y/announcer.service';
import {
  CoffeeBluetoothDevicesService,
  CoffeeBluetoothServiceEvent,
} from '../../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { DeviceCommands } from '../../../../stores/devices/device-commands';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { buttonsIn, tap } from '../../../../test-utils/tap';
import { BaristaPage } from '../barista.page';
import { configureBaristaPage, formOn } from './page-beside-form';

describe('BaristaPage connections', () => {
  let fixture: ComponentFixture<BaristaPage>;
  let page: BaristaPage;
  let machineOnline: boolean;
  let askedMachine: jasmine.Spy;
  let onDevice: boolean;
  let scale: SayingScale | undefined;
  let bluetoothEvents: Subject<CoffeeBluetoothServiceEvent>;
  let announce: jasmine.Spy;
  let settings: Settings;
  /** The same as a store holds them; a change is seen at once. */
  let storedSettings: WritableSignal<Pick<ISettings, 'scale_id'>>;
  let lookFor: jasmine.Spy<DeviceCommands['connect']>;
  let showMessage: jasmine.Spy;
  let queryParams: Record<string, string>;

  function text(): string {
    return (fixture.nativeElement as HTMLElement).textContent ?? '';
  }

  function chipLabels(): (string | null)[] {
    return Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('ion-chip'),
    ).map((chip) => chip.getAttribute('aria-label'));
  }

  function offersScale(): boolean {
    return buttonsIn(fixture.nativeElement as HTMLElement).some(
      ({ name }) => name === 'CONNECT_SCALE',
    );
  }

  function brewCardHidden(): boolean {
    const card = (fixture.nativeElement as HTMLElement).querySelector(
      'ion-card:has(> brew-brewing)',
    );
    return card?.hasAttribute('hidden') ?? false;
  }

  async function open(): Promise<void> {
    fixture = TestBed.createComponent(BaristaPage);
    page = fixture.componentInstance;
    askedMachine = spyOn(page, 'isWebSocketConnected').and.callFake(
      () => machineOnline,
    );
    fixture.detectChanges();
    await fixture.whenStable();
  }

  /** Lets the page's timers run and renders what they changed, as the app does. */
  function after(ms: number): void {
    jasmine.clock().tick(ms);
    fixture.detectChanges();
  }

  beforeEach(() => {
    machineOnline = false;
    onDevice = false;
    queryParams = {};
    scale = undefined;
    bluetoothEvents = new Subject();
    announce = jasmine.createSpy('announce').and.returnValue(true);
    settings = new Settings();
    settings.scale_id = 'scale';
    storedSettings = signal({ scale_id: 'scale' });
    lookFor = jasmine
      .createSpy<DeviceCommands['connect']>('connect')
      .and.resolveTo();
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();

    configureBaristaPage([
      { provide: Platform, useValue: { is: () => onDevice } },
      {
        provide: ActivatedRoute,
        useValue: {
          snapshot: {
            get queryParamMap() {
              return convertToParamMap(queryParams);
            },
          },
        },
      },
      {
        provide: CoffeeBluetoothDevicesService,
        useValue: {
          attachOnEvent: () => bluetoothEvents.asObservable(),
          getScale: () => scale,
        },
      },
      {
        provide: UISettingsStorage,
        useValue: { getSettings: () => settings },
      },
      { provide: SettingsStore, useValue: { settings: storedSettings } },
      { provide: DeviceCommands, useValue: { connect: lookFor } },
      { provide: UIAlert, useValue: { showMessage } },
      { provide: Announcer, useValue: { announce } },
    ]);
    jasmine.clock().install();
  });

  afterEach(() => {
    try {
      fixture?.destroy();
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it('starts a shot with the preselected bean, machine and grinder', async () => {
    await open();

    expect([page.data.bean, page.data.method_of_preparation, page.data.mill])
      .withContext('bean, machine, grinder')
      .toEqual(['bean', 'you', 'mill']);
  });

  it('starts a shot with the machine of the method it was opened from', async () => {
    queryParams = { preparation: 'second' };

    await open();

    expect(page.data.method_of_preparation).toBe('second');
  });

  it('follows the machine with its chip, the reconnect card and the brew card under OnPush', async () => {
    await open();
    after(250);

    expect(chipLabels()[0]).toBe('PREPARATION_DEVICE_CONNECTION: DISCONNECTED');
    expect(text()).toContain(
      'PREPARATION_DEVICE.TYPE_SANREMO_YOU.RECONNECT_NEEDED',
    );
    expect(brewCardHidden()).toBeTrue();
    // The first reading is what the screen shows when it opens.
    expect(announce).not.toHaveBeenCalled();

    machineOnline = true;
    after(250);

    expect(chipLabels()[0]).toBe('PREPARATION_DEVICE_CONNECTION: CONNECTED');
    expect(text()).not.toContain(
      'PREPARATION_DEVICE.TYPE_SANREMO_YOU.RECONNECT_NEEDED',
    );
    expect(brewCardHidden()).toBeFalse();
    expect(announce.calls.allArgs()).toEqual([
      ['PREPARATION_DEVICE_CONNECTION: CONNECTED'],
    ]);

    machineOnline = false;
    after(250);

    expect(chipLabels()[0]).toBe('PREPARATION_DEVICE_CONNECTION: DISCONNECTED');
    expect(text()).toContain(
      'PREPARATION_DEVICE.TYPE_SANREMO_YOU.RECONNECT_NEEDED',
    );
    expect(announce.calls.mostRecent().args).toEqual([
      'PREPARATION_DEVICE_CONNECTION: DISCONNECTED',
    ]);
  });

  it('reconnects with the button and shows the machine at once', async () => {
    fixture = TestBed.createComponent(BaristaPage);
    page = fixture.componentInstance;
    fixture.detectChanges();
    let socketOpen = false;
    const device = {
      isConnected: () => socketOpen,
      reconnectToSocket: jasmine
        .createSpy('reconnectToSocket')
        .and.callFake(() => (socketOpen = true)),
      disconnectSocket: jasmine.createSpy('disconnectSocket'),
      getActualShotData: () => ({
        localTimeString: '09:00:01',
        tempBoilerCoffe: 93.456,
        pumpPress: 8.991,
        wifiSignal: -60,
        groupStatus: 1,
      }),
    };
    const preparationDeviceEl = {
      preparationDevice: undefined as typeof device | undefined,
      ngOnDestroy: () => Promise.resolve(),
      instancePreparationDevice: jasmine
        .createSpy('instancePreparationDevice')
        .and.callFake(() => {
          preparationDeviceEl.preparationDevice = device;
          return Promise.resolve();
        }),
    };
    formOn(fixture).brewBrewingPreparationDeviceEl = preparationDeviceEl;
    after(250);

    const reconnect = (
      fixture.nativeElement as HTMLElement
    ).querySelector<HTMLElement>('ion-card[color="danger"] ion-button');
    expect(reconnect).not.toBeNull();
    reconnect?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(preparationDeviceEl.instancePreparationDevice).toHaveBeenCalled();
    expect(device.reconnectToSocket).toHaveBeenCalledTimes(1);
    expect(chipLabels()[0]).toBe('PREPARATION_DEVICE_CONNECTION: CONNECTED');
    expect(text()).not.toContain(
      'PREPARATION_DEVICE.TYPE_SANREMO_YOU.RECONNECT_NEEDED',
    );

    after(1000);
    expect(text()).toContain('LAST_COMMUNICATION:\u00a009:00:01');
    expect(text()).toContain('BREW_TEMPERATURE_REALTIME:\u00a093.46');
    expect(text()).toContain('WIFI_SIGNAL_STRENGTH:\u00a0-60');
  });

  it('gives the machine back to the method when it is left, without closing a shared socket', async () => {
    await open();
    const disconnectSocket = jasmine.createSpy('disconnectSocket');
    const giveBack = jasmine.createSpy('ngOnDestroy').and.resolveTo();
    formOn(fixture).brewBrewingPreparationDeviceEl = {
      preparationDevice: { disconnectSocket },
      ngOnDestroy: giveBack,
    };

    fixture.destroy();

    expect(giveBack).toHaveBeenCalledTimes(1);
    expect(disconnectSocket).not.toHaveBeenCalled();
  });

  it('follows the scale with its chip', async () => {
    onDevice = true;
    await open();

    expect(chipLabels()[1]).toBe(
      'PAGE_SETTINGS_TAB_BLUETOOTH_SCALE: DISCONNECTED',
    );

    settings.known_bluetooth_devices = [
      {
        kind: BluetoothTypes.SCALE,
        type: 'LUNAR',
        id: 'scale',
        name: 'Pearl',
        label: '',
        last_connected: 0,
        platform: '',
      },
    ];
    scale = new SayingScale();
    bluetoothEvents.next(CoffeeBluetoothServiceEvent.CONNECTED_SCALE);
    fixture.detectChanges();

    expect(chipLabels()[1]).toBe(
      'PAGE_SETTINGS_TAB_BLUETOOTH_SCALE: CONNECTED',
    );
    // Said as the scale row and the connection message say it, so it is heard once.
    expect(announce).toHaveBeenCalledOnceWith(
      'Pearl, BLUETOOTH_DEVICE_CHOOSER.STATUS.CONNECTED',
    );

    scale = undefined;
    bluetoothEvents.next(CoffeeBluetoothServiceEvent.DISCONNECTED_SCALE);
    fixture.detectChanges();

    expect(chipLabels()[1]).toBe(
      'PAGE_SETTINGS_TAB_BLUETOOTH_SCALE: DISCONNECTED',
    );
  });

  it('notices a scale that is dropped without an event', async () => {
    onDevice = true;
    scale = new SayingScale();
    await open();
    after(1000);
    expect(chipLabels()[1]).toBe(
      'PAGE_SETTINGS_TAB_BLUETOOTH_SCALE: CONNECTED',
    );

    scale = undefined;
    after(250);

    expect(chipLabels()[1]).toBe(
      'PAGE_SETTINGS_TAB_BLUETOOTH_SCALE: DISCONNECTED',
    );
    expect(announce).toHaveBeenCalledWith(
      'PAGE_SETTINGS_TAB_BLUETOOTH_SCALE: DISCONNECTED',
    );
  });

  it('ends its timers and the Bluetooth events when it is left', async () => {
    onDevice = true;
    scale = new SayingScale();
    await open();
    after(1000);

    fixture.destroy();
    const asked = askedMachine.calls.count();
    jasmine.clock().tick(10_000);
    bluetoothEvents.next(CoffeeBluetoothServiceEvent.CONNECTED_SCALE);

    expect(askedMachine.calls.count()).toBe(asked);
    expect(bluetoothEvents.observed).toBeFalse();
  });

  it('offers to connect a scale as long as none is set up, and none in a browser', async () => {
    onDevice = true;
    storedSettings.set({ scale_id: '' });
    await open();
    expect(offersScale()).withContext('none is set up').toBeTrue();

    scale = new SayingScale();
    bluetoothEvents.next(CoffeeBluetoothServiceEvent.CONNECTED_SCALE);
    storedSettings.set({ scale_id: 'scale' });
    fixture.detectChanges();
    expect(offersScale()).withContext('it is connected').toBeFalse();

    scale = undefined;
    after(250);
    expect(offersScale()).withContext('it is only away').toBeFalse();

    storedSettings.set({ scale_id: '' });
    fixture.detectChanges();
    expect(offersScale()).withContext('it is forgotten').toBeTrue();

    fixture.destroy();
    onDevice = false;
    await open();
    expect(offersScale()).withContext('in a browser').toBeFalse();
  });

  it('looks for a scale only once that is tapped', async () => {
    onDevice = true;
    storedSettings.set({ scale_id: '' });
    await open();
    after(10_000);
    expect(showMessage).not.toHaveBeenCalled();
    expect(lookFor).not.toHaveBeenCalled();

    tap(fixture.nativeElement as HTMLElement, 'CONNECT_SCALE');
    expect(lookFor).toHaveBeenCalledOnceWith(BluetoothTypes.SCALE);
  });

  it('starts nothing more when it is left while it looks for a scale', async () => {
    onDevice = true;
    storedSettings.set({ scale_id: '' });
    let closeSearch: () => void = () => undefined;
    lookFor.and.returnValue(
      new Promise<void>((resolve) => (closeSearch = resolve)),
    );
    await open();
    tap(fixture.nativeElement as HTMLElement, 'CONNECT_SCALE');

    fixture.destroy();
    closeSearch();
    await fixture.whenStable();
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    const asked = askedMachine.calls.count();
    jasmine.clock().tick(10_000);

    expect(askedMachine.calls.count()).toBe(asked);
  });

  it('says a scale that is connected for the first time by its name, not by its address', async () => {
    onDevice = true;
    await open();
    // The chooser stores a new scale only once it is connected.
    scale = {
      device_id: 'AA:BB:CC:DD:EE:0A',
      device_name: 'Bench 7',
      flowChange: new Subject(),
    } as unknown as typeof scale;
    bluetoothEvents.next(CoffeeBluetoothServiceEvent.CONNECTED_SCALE);
    fixture.detectChanges();

    // As the connection message says it, so it is heard once.
    expect(announce).toHaveBeenCalledOnceWith(
      'Bench 7, BLUETOOTH_DEVICE_CHOOSER.STATUS.CONNECTED',
    );
  });
});
