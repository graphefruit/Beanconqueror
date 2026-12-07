import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { BluetoothTypes, ScaleType } from '../../classes/devices';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { IScaleSetup } from '../../interfaces/settings/iScaleSetup';
import { DeviceState } from '../../stores/devices/device-state';
import { CoffeeBluetoothDevicesService } from '../coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { ScaleSwitch } from '../scale-switch.service';
import { UILog } from '../uiLog';
import { UISettingsStorage } from '../uiSettingsStorage';

const E = 'AA:BB:CC:DD:EE:0E';
const F = 'AA:BB:CC:DD:EE:0F';

describe('ScaleSwitch', () => {
  let settings: ReturnType<typeof signal<Record<string, unknown>>>;
  let connectScale: jasmine.Spy;
  let connected: { device_id: string } | null;
  let deviceState: DeviceState;
  let uiLog: jasmine.SpyObj<UILog>;
  let scaleSwitch: ScaleSwitch;

  function withSetups(setups: IScaleSetup[] | undefined, scaleId = E) {
    settings.set({
      scale_id: scaleId,
      scale_type: ScaleType.DECENT,
      known_bluetooth_devices: [E, F].map((id) => ({
        kind: BluetoothTypes.SCALE,
        type: ScaleType.LUNAR,
        id,
        name: '',
        label: '',
        last_connected: 0,
        platform: '',
      })),
      scale_setups: setups,
    });
  }

  beforeEach(() => {
    settings = signal({});
    connectScale = jasmine.createSpy('connectScale').and.resolveTo('connected');
    connected = null;
    uiLog = jasmine.createSpyObj('UILog', ['log', 'error']);
    TestBed.configureTestingModule({
      providers: [
        ScaleSwitch,
        {
          provide: UISettingsStorage,
          useValue: { getSettings: () => settings() },
        },
        {
          provide: CoffeeBluetoothDevicesService,
          useValue: { connectScale, getScale: () => connected },
        },
        { provide: UILog, useValue: uiLog },
      ],
    });
    deviceState = TestBed.inject(DeviceState);
    scaleSwitch = TestBed.inject(ScaleSwitch);
    withSetups([
      { id: E, role: 'all' },
      { id: F, role: 'filter' },
    ]);
  });

  it('does nothing with one scale', () => {
    withSetups(undefined);

    scaleSwitch.follow(PREPARATION_STYLE_TYPE.POUR_OVER, true);
    scaleSwitch.forBeans();

    expect(scaleSwitch.twoScales()).toBeFalse();
    expect(connectScale).not.toHaveBeenCalled();
  });

  it('connects the scale of the style with its type', () => {
    scaleSwitch.follow(PREPARATION_STYLE_TYPE.POUR_OVER, true);
    expect(connectScale).toHaveBeenCalledWith(F, ScaleType.LUNAR);

    scaleSwitch.follow(PREPARATION_STYLE_TYPE.ESPRESSO, false);
    expect(connectScale).toHaveBeenCalledWith(E, ScaleType.LUNAR);
  });

  it('does not search again while searching, nor a scale not found when the method changes', () => {
    deviceState.setScaleSearch({ id: F, state: 'searching' });
    scaleSwitch.follow(PREPARATION_STYLE_TYPE.POUR_OVER, true);
    deviceState.setScaleSearch({ id: F, state: 'not-found' });
    scaleSwitch.follow(PREPARATION_STYLE_TYPE.FULL_IMMERSION, false);
    expect(connectScale).not.toHaveBeenCalled();

    scaleSwitch.follow(PREPARATION_STYLE_TYPE.POUR_OVER, true);
    expect(connectScale).toHaveBeenCalledOnceWith(F, ScaleType.LUNAR);
  });

  it('tries the scale again or the other one for this brew', () => {
    deviceState.setScaleSearch({ id: F, state: 'not-found' });
    expect(scaleSwitch.other()).toBe(E);

    scaleSwitch.retry();
    expect(connectScale).toHaveBeenCalledWith(F, ScaleType.LUNAR);
    scaleSwitch.useOther();
    expect(connectScale).toHaveBeenCalledWith(E, ScaleType.LUNAR);
    expect(settings()['scale_setups']).toEqual([
      { id: E, role: 'all' },
      { id: F, role: 'filter' },
    ]);
  });

  it('knows no scale without settings', () => {
    settings.set(undefined as never);

    expect(scaleSwitch.setups()).toEqual([]);
    scaleSwitch.follow(PREPARATION_STYLE_TYPE.POUR_OVER, true);
    expect(connectScale).not.toHaveBeenCalled();
  });

  it('knows no other scale without a search', () => {
    scaleSwitch.retry();
    scaleSwitch.useOther();

    expect(scaleSwitch.other()).toBe('');
    expect(connectScale).not.toHaveBeenCalled();
  });

  it('weighs beans on the scale for everything when none is connected', () => {
    scaleSwitch.forBeans();
    expect(connectScale).toHaveBeenCalledOnceWith(E, ScaleType.LUNAR);

    connected = { device_id: F };
    scaleSwitch.forBeans();
    expect(connectScale).toHaveBeenCalledTimes(1);
  });

  it('reports a failure as not found', async () => {
    connectScale.and.rejectWith(new Error('broken'));

    scaleSwitch.follow(PREPARATION_STYLE_TYPE.POUR_OVER, true);
    await Promise.resolve();
    await Promise.resolve();

    expect(deviceState.scaleSearch()).toEqual({ id: F, state: 'not-found' });
    expect(uiLog.error.calls.count()).toBe(1);
  });
});
