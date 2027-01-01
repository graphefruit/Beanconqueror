import { TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../../assets/i18n/de.json';
import {
  sourcesOf,
  type ConnectedForBrew,
} from '../../../../brew-session/rules/measure-sources';
import { PreparationDeviceType } from '../../../../enums/preparationDevice/preparationDeviceType';
import {
  FakePressure,
  FakeScale,
  FakeThermometer,
} from '../../../../stores/devices/__tests__/fake-devices';
import { DeviceState } from '../../../../stores/devices/device-state';
import { BrewUnusedDevicesComponent } from '../brew-unused-devices.component';

const { METICULOUS, SANREMO_YOU } = PreparationDeviceType;
const ALL_CONNECTED: ConnectedForBrew = {
  machine: undefined,
  machineAway: false,
  scale: true,
  scaleSilent: false,
  twoWeights: false,
  pressureSensor: true,
  thermometer: true,
  espresso: true,
  barista: false,
};

describe('BrewUnusedDevicesComponent', () => {
  let state: DeviceState;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideTranslateService({ lang: 'de' })],
    });
    TestBed.inject(TranslateService).setTranslation('de', de);
    state = TestBed.inject(DeviceState);
    state.setScale(Object.assign(new FakeScale(), { device_name: 'Themis' }));
    state.setPressureDevice(
      Object.assign(new FakePressure(), { device_name: 'Bookoo Monitor' }),
    );
    state.setTemperatureDevice(
      Object.assign(new FakeThermometer(), { device_name: 'ThermaQ' }),
    );
  });

  /** What it says of each device: its name and the reason. */
  async function rowsOf(
    connected: Partial<ConnectedForBrew>,
    machine = connected.machine,
  ): Promise<string[][]> {
    const fixture = TestBed.createComponent(BrewUnusedDevicesComponent);
    fixture.componentRef.setInput(
      'sources',
      sourcesOf({ ...ALL_CONNECTED, ...connected }),
    );
    fixture.componentRef.setInput('machine', machine);
    await fixture.whenStable();
    return [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll('p'),
    ].map((row) => [...row.children].map(({ textContent }) => textContent));
  }

  it('says of each device which machine measures in its place', async () => {
    expect(await rowsOf({ machine: SANREMO_YOU })).toEqual([
      ['Bookoo Monitor', 'Druck kommt von der Sanremo YOU'],
      ['ThermaQ', 'Temperatur kommt von der Sanremo YOU'],
    ]);
    expect(await rowsOf({ machine: METICULOUS })).toEqual([
      ['Themis', 'Gewicht kommt von der Meticulous'],
      ['Bookoo Monitor', 'Druck kommt von der Meticulous'],
      ['ThermaQ', 'Neben der Meticulous misst kein Thermometer'],
    ]);
  });

  it('says that a pressure sensor is only for espresso where no machine measures it', async () => {
    expect(await rowsOf({ espresso: false })).toEqual([
      ['Bookoo Monitor', 'Druck wird nur bei Espresso aufgezeichnet'],
    ]);
    expect(await rowsOf({})).toEqual([]);
  });

  it('names one device for each value that it would measure', async () => {
    const both = { device_name: 'Two in one' };
    state.setPressureDevice(Object.assign(new FakePressure(), both));
    state.setTemperatureDevice(Object.assign(new FakeThermometer(), both));
    expect(await rowsOf({ machine: SANREMO_YOU })).toEqual([
      ['Two in one', 'Druck kommt von der Sanremo YOU'],
      ['Two in one', 'Temperatur kommt von der Sanremo YOU'],
    ]);
  });

  it('leaves out a device that has no name', async () => {
    state.setPressureDevice(null);
    expect(await rowsOf({ machine: SANREMO_YOU })).toEqual([
      ['ThermaQ', 'Temperatur kommt von der Sanremo YOU'],
    ]);
  });
});
