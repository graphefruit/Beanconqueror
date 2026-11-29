import { TestBed } from '@angular/core/testing';

import { BluetoothTypes } from '../../../classes/devices/types';
import { DeviceState } from '../device-state';
import {
  FakePressure,
  FakeRefractometer,
  FakeScale,
  FakeThermometer,
} from './fake-devices';

describe('DeviceState', () => {
  let state: DeviceState;

  beforeEach(() => {
    TestBed.resetTestingModule();
    state = TestBed.inject(DeviceState);
  });

  it('shows which devices are connected', () => {
    expect(state.scaleConnected()).toBeFalse();
    expect(state.pressureConnected()).toBeFalse();
    expect(state.temperatureConnected()).toBeFalse();
    expect(state.refractometerDevice()).toBeNull();

    const scale = new FakeScale();
    const refractometer = new FakeRefractometer();
    state.setScale(scale);
    state.setPressureDevice(new FakePressure());
    state.setTemperatureDevice(new FakeThermometer());
    state.setRefractometerDevice(refractometer);

    expect(state.scale()).toBe(scale);
    expect(state.scaleConnected()).toBeTrue();
    expect(state.pressureConnected()).toBeTrue();
    expect(state.temperatureConnected()).toBeTrue();
    expect(state.refractometerDevice()).toBe(refractometer);

    state.setScale(null);
    state.setTemperatureDevice(null);
    expect(state.scaleConnected()).toBeFalse();
    expect(state.temperatureConnected()).toBeFalse();
    expect(state.pressureConnected()).toBeTrue();
  });

  it('tells by kind whether a device is connected', () => {
    const kinds = [
      BluetoothTypes.SCALE,
      BluetoothTypes.PRESSURE,
      BluetoothTypes.TEMPERATURE,
      BluetoothTypes.TDS,
    ] as const;
    expect(kinds.map((kind) => state.connected(kind))).toEqual([
      false,
      false,
      false,
      false,
    ]);

    state.setPressureDevice(new FakePressure());
    state.setRefractometerDevice(new FakeRefractometer());

    expect(kinds.map((kind) => state.connected(kind))).toEqual([
      false,
      true,
      false,
      true,
    ]);
  });

  it('tells when the start connection is over', async () => {
    let done = false;
    await state.startConnectionDone();

    state.setStartConnectionRunning(true);
    void state.startConnectionDone().then(() => (done = true));
    await Promise.resolve();
    expect(done).toBeFalse();

    state.setStartConnectionRunning(true);
    await Promise.resolve();
    expect(done).toBeFalse();

    state.setStartConnectionRunning(false);
    await Promise.resolve();
    expect(done).toBeTrue();
  });
});
