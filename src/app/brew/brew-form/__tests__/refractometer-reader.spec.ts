import { createEnvironmentInjector, EnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { FakeRefractometer } from '../../../../stores/devices/__tests__/fake-devices';
import { DeviceState } from '../../../../stores/devices/device-state';
import { advance, useFakeClock } from '../../../../test-utils/fake-clock';
import { RefractometerReader } from '../refractometer-reader';

describe('RefractometerReader', () => {
  useFakeClock();

  let device: FakeRefractometer;
  let asked: jasmine.Spy;
  let form: EnvironmentInjector;
  let reader: RefractometerReader;
  let heard: number[];

  /** As a device tells what it has read, asked or not. */
  const reads = (tds: number, from = device) => {
    from.setTdsReading(tds);
    from.resultEvent.emit(null);
  };
  const connect = async (next: FakeRefractometer | null) => {
    TestBed.inject(DeviceState).setRefractometerDevice(next);
    await advance();
  };

  beforeEach(async () => {
    device = new FakeRefractometer();
    asked = spyOn(device, 'requestRead');
    form = createEnvironmentInjector(
      [RefractometerReader],
      TestBed.inject(EnvironmentInjector),
    );
    reader = form.get(RefractometerReader);
    heard = [];
    reader.readings$.subscribe((tds) => heard.push(tds));
    await connect(device);
  });
  afterEach(async () => {
    if (!form.destroyed) {
      form.destroy();
    }
    await connect(null);
  });

  it('asks the device, and tells what that reads', async () => {
    const answered = reader.ask();
    expect(asked).toHaveBeenCalledTimes(1);
    expect(reader.isReading()).toBeTrue();

    await advance(1200);
    reads(1.38);

    expect(await answered).toBeTrue();
    expect(reader.isReading()).toBeFalse();
    expect(heard).toEqual([1.38]);
  });

  it('gives up after five seconds, and can be asked again', async () => {
    let answered: boolean | undefined;
    void reader.ask().then((answer) => (answered = answer));

    await advance(4999);
    expect(answered).toBeUndefined();
    expect(reader.isReading()).toBeTrue();

    await advance(1);
    expect(answered).toBeFalse();
    expect(reader.isReading()).toBeFalse();

    const next = reader.ask();
    reads(1.4);
    expect(await next).toBeTrue();
  });

  it('hears what is read at the device itself as well, also when it comes late', async () => {
    reads(1.42);
    const answered = reader.ask();
    await advance(5000);
    expect(await answered).toBeFalse();
    reads(9.1);

    expect(heard).toEqual([1.42, 9.1]);
  });

  it('hears another device once that is connected, and no longer the one before', async () => {
    const other = new FakeRefractometer('other');
    await connect(other);

    reads(1.42);
    reads(1.5, other);
    expect(heard).toEqual([1.5]);

    await connect(null);
    expect(await reader.ask()).toBeFalse();
    expect(reader.isReading()).toBeFalse();
  });

  it('hears nothing any more once the form is closed, and waits no longer', async () => {
    const answered = reader.ask();

    form.destroy();

    expect(await answered).toBeTrue();
    expect(device.resultEvent.observed).toBeFalse();
  });
});
