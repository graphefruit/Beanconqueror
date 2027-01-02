import { Component, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { BluetoothTypes } from '../../../../classes/devices';
import { IKnownBluetoothDevice } from '../../../../interfaces/settings/iKnownBluetoothDevice';
import { UIToast } from '../../../../services/uiToast';
import {
  FakePressure,
  FakeScale,
} from '../../../../stores/devices/__tests__/fake-devices';
import { DeviceState } from '../../../../stores/devices/device-state';
import {
  SectionHarness,
  until,
} from '../../../../test-utils/settings-section-harness';
import { KnownDevicesAllComponent } from '../../../profile/devices/known-devices-all.component';
import { PressureDeviceComponent } from '../../../profile/devices/pressure-device.component';
import { TemperatureDeviceComponent } from '../../../profile/devices/temperature-device.component';
import { HEADING_OFFSET } from '../../group/section-title.component';

const LAST = 1_764_000_000;

/** The page of all known devices, by its tag as in the app. */
@Component({
  template: '<app-known-devices-all />',
  imports: [KnownDevicesAllComponent],
})
class AllKnownDevicesPage {}

function known(fields: Partial<IKnownBluetoothDevice>): IKnownBluetoothDevice {
  return {
    kind: BluetoothTypes.TEMPERATURE,
    type: 'MEATER',
    id: 'T1',
    name: 'MEATER 1',
    label: '',
    last_connected: LAST,
    platform: '',
    ...fields,
  };
}

const THERMOMETERS = [
  known({ id: 'T1', name: 'MEATER 1' }),
  known({ id: 'T2', name: 'MEATER 2', label: 'Kitchen', last_connected: 0 }),
  known({ id: 'P1', kind: BluetoothTypes.PRESSURE, type: 'POPSICLE' }),
];

describe('KnownDevicesComponent', () => {
  let harness: SectionHarness<unknown>;
  let undoToast: jasmine.Spy;
  let announceUndone: jasmine.Spy;

  async function show(
    section: Type<unknown>,
    settings: Record<string, unknown>,
    platforms: string[] = [],
    belowTitle = false,
  ) {
    undoToast = jasmine.createSpy('showUndoToast').and.resolveTo(false);
    announceUndone = jasmine.createSpy('announceUndone');
    harness = new SectionHarness<unknown>(section, [
      provideRouter([]),
      {
        provide: UIToast,
        useValue: { showUndoToast: undoToast, announceUndone },
      },
      ...(belowTitle ? [{ provide: HEADING_OFFSET, useValue: 1 }] : []),
    ]);
    harness.platforms = platforms;
    harness.configure();
    harness.given(settings);
    await harness.render();
  }

  /** The sheets answer in turn: the sheet of the device, then the question. */
  function answers(...results: { data?: unknown; role: string }[]) {
    harness.modal.onWillDismiss.and.returnValues(
      ...results.map((result) => Promise.resolve(result)),
    );
  }
  const chosen = (data: unknown) => ({ data, role: 'chosen' });
  const forget = chosen({ action: 'forget' });

  /** What the sheets were opened with, in their order. */
  function sheets(): Record<string, unknown>[] {
    return harness.modalCtrl.create.calls
      .allArgs()
      .map(
        (args) =>
          (args[0] as { componentProps: Record<string, unknown> })
            .componentProps,
      );
  }

  function list(): HTMLElement | null {
    return harness.element.querySelector('app-known-devices ion-list');
  }

  function rows(): HTMLElement[] {
    return [
      ...harness.element.querySelectorAll<HTMLElement>(
        'app-known-devices ion-item',
      ),
    ];
  }

  function shown(row: number): [string, string] {
    return [
      rows()[row].querySelector('.known-name').textContent.trim(),
      rows()[row].querySelector('.known-line').textContent.trim(),
    ];
  }

  async function tap(element: HTMLElement) {
    element.click();
    await harness.settle();
  }

  it('lists the known devices of the kind under a heading, each a button to its sheet, the one in use first', async () => {
    await show(AllKnownDevicesPage, {
      temperature_id: 'T2',
      temperature_type: 'MEATER',
      known_bluetooth_devices: THERMOMETERS,
    });

    // A heading per kind, in the order of the kinds.
    expect(
      [...harness.element.querySelectorAll('app-known-devices h2')].map(
        (heading) => heading.textContent.trim(),
      ),
    ).toEqual(['Pressure sensor', 'Thermometer']);
    const thermometers =
      harness.element.querySelectorAll('app-known-devices')[2];
    const own = thermometers.querySelector('ion-list');
    expect(own.getAttribute('role')).toBe('list');
    expect(own.getAttribute('aria-labelledby')).toBe(
      thermometers.querySelector('h2').id,
    );
    const items = [...own.querySelectorAll('ion-item')];
    expect(items.map((row) => row.getAttribute('role'))).toEqual([
      'listitem',
      'listitem',
    ]);
    expect(items.map((row) => row.getAttribute('aria-haspopup'))).toEqual([
      'dialog',
      'dialog',
    ]);
    // No date, no type, no whole id: the name, and the end of the id below it.
    expect(
      items.map((row) => [
        row.querySelector('.known-name').textContent.trim(),
        row.querySelector('.known-line').textContent.trim(),
      ]),
    ).toEqual([
      ['Kitchen', 'T2 · in use'],
      ['MEATER 1', 'T1'],
    ]);
    // The word of the state; the id has none.
    expect(
      items.map(
        (row) => row.querySelector('.bq-state-word')?.textContent ?? '',
      ),
    ).toEqual(['in use', '']);
    // Set up is not connected: only that stands out.
    expect(items[0].querySelector('.bq-state-word').classList).toContain(
      'resting',
    );
    // Ionic hands the name on to the button in its shadow root.
    expect(
      items.map((row) =>
        row.shadowRoot.querySelector('button').getAttribute('aria-label'),
      ),
    ).toEqual(['Kitchen, T2, in use', 'MEATER 1, T1']);
    // A long name keeps to one line and ends in "…"; the title holds it whole.
    const name = items[0].querySelector('.known-name');
    expect(name.classList).toContain('bq-oneline');
    expect(name.getAttribute('title')).toBe('Kitchen');
  });

  it('goes one heading level down where the page is shown below another title', async () => {
    await show(
      TemperatureDeviceComponent,
      { known_bluetooth_devices: THERMOMETERS },
      [],
      true,
    );

    const heading = harness.element.querySelector('app-known-devices h3');
    expect(heading.textContent.trim()).toBe('Known devices');
    expect(list().getAttribute('aria-labelledby')).toBe(heading.id);
  });

  it('says on the page of its kind which device is connected, not which one is in use, as the head names that, and that one is of another phone', async () => {
    await show(
      PressureDeviceComponent,
      {
        pressure_id: 'P1',
        pressure_type: 'POPSICLE',
        known_bluetooth_devices: [
          ...THERMOMETERS,
          known({
            id: 'P2',
            kind: BluetoothTypes.PRESSURE,
            name: 'PRS',
            type: 'POPSICLE',
            platform: 'ios',
          }),
        ],
      },
      ['android'],
    );
    expect(shown(0)).toEqual(['MEATER 1', 'P1']);

    TestBed.inject(DeviceState).setPressureDevice(new FakePressure('P1'));
    await harness.settle();
    expect(shown(0)).toEqual(['MEATER 1', 'P1 · connected']);
    // Dimming would cost contrast; the text says it.
    expect(getComputedStyle(rows()[1]).opacity).toBe('1');
    expect(shown(1)).toEqual(['PRS', 'P2 · from another phone']);
  });

  it('says connected on the page of all known devices and names a device without name and type by its kind', async () => {
    await show(AllKnownDevicesPage, {
      pressure_id: 'P1',
      pressure_type: 'POPSICLE',
      known_bluetooth_devices: [
        THERMOMETERS[2],
        known({ id: 'AA:BB:CC:DD:0C:02', name: '', type: '' }),
      ],
    });
    TestBed.inject(DeviceState).setPressureDevice(new FakePressure('P1'));
    await harness.settle();

    expect(shown(0)).toEqual(['MEATER 1', 'P1 · connected']);
    expect(shown(1)).toEqual(['Thermometer', '0C02']);
  });

  it('shows nothing without known devices', async () => {
    await show(TemperatureDeviceComponent, {});

    expect(harness.element.querySelector('app-known-devices h2')).toBeNull();
    expect(list()).toBeNull();
  });

  it('renames a device in its sheet, and blank shows its name again', async () => {
    await show(TemperatureDeviceComponent, {
      known_bluetooth_devices: THERMOMETERS,
    });
    answers(chosen({ action: 'rename', label: 'Grill' }));

    await tap(rows()[0]);
    await until(() => harness.stored().known_bluetooth_devices[0].label !== '');

    expect(sheets()[0]).toEqual({
      title: 'MEATER 1',
      deviceId: 'T1',
      label: '',
      placeholder: 'MEATER 1',
      asks: false,
    });
    expect(
      harness.stored().known_bluetooth_devices.map((each) => each.label),
    ).toEqual(['Grill', 'Kitchen', '']);

    answers(chosen({ action: 'rename', label: '' }));
    await tap(rows()[1]);
    await until(() => harness.stored().known_bluetooth_devices[1].label === '');
    expect(
      harness.stored().known_bluetooth_devices.map((each) => each.label),
    ).toEqual(['Grill', '', '']);
  });

  it('changes nothing when the sheet is closed', async () => {
    await show(TemperatureDeviceComponent, {
      known_bluetooth_devices: THERMOMETERS,
    });
    answers({ role: 'cancel' });

    await tap(rows()[1]);

    expect(harness.stored().known_bluetooth_devices).toEqual(THERMOMETERS);
    expect(undoToast).not.toHaveBeenCalled();
  });

  it('forgets a device that is not connected at once, and focus goes to the device at its place', async () => {
    await show(TemperatureDeviceComponent, {
      temperature_id: 'T1',
      temperature_type: 'MEATER',
      known_bluetooth_devices: [
        ...THERMOMETERS,
        known({ id: 'T3', name: 'MEATER 3', last_connected: 0 }),
      ],
    });
    answers(forget);

    await tap(rows()[1]);
    await until(() => harness.stored().known_bluetooth_devices.length === 3);

    // No question, and none of the brews or their values is touched.
    expect(sheets().length).toBe(1);
    expect(harness.showConfirm).not.toHaveBeenCalled();
    expect(
      harness.stored().known_bluetooth_devices.map((each) => each.id),
    ).toEqual(['T1', 'P1', 'T3']);
    expect(harness.stored().temperature_id).toBe('T1');
    expect(harness.bluetooth.disconnectById.calls.any()).toBeFalse();
    expect(
      harness.bluetooth.disconnectTemperatureDevice.calls.any(),
    ).toBeFalse();
    await until(() => document.activeElement === rows()[1]);
    expect(document.activeElement).toBe(rows()[1]);
    expect(undoToast).toHaveBeenCalledOnceWith(
      'KNOWN_DEVICES.FORGOTTEN',
      { name: 'Kitchen · T2' },
      { said: undefined },
    );
  });

  it('lists the forgotten device again on Undo', async () => {
    await show(TemperatureDeviceComponent, {
      known_bluetooth_devices: THERMOMETERS,
    });
    undoToast.and.resolveTo(true);
    answers(forget);

    await tap(rows()[1]);
    await until(() => announceUndone.calls.any());

    expect(
      harness.stored().known_bluetooth_devices.map((each) => each.id),
    ).toEqual(['T1', 'P1', 'T2']);
  });

  it('makes the device in use again on Undo, also one taken over from older settings and not yet listed', async () => {
    await show(TemperatureDeviceComponent, {
      temperature_id: 'T9',
      temperature_type: 'MEATER',
      known_bluetooth_devices: THERMOMETERS,
    });
    let cleared: string;
    undoToast.and.callFake(() => {
      cleared = harness.stored().temperature_id;
      return Promise.resolve(true);
    });
    answers(forget);

    await tap(rows()[0]);
    await until(() => announceUndone.calls.any());

    expect(cleared).toBe('');
    expect(harness.stored().temperature_id).toBe('T9');
    expect(harness.stored().temperature_type as string).toBe('MEATER');
    expect(
      harness.stored().known_bluetooth_devices.map((each) => each.id),
    ).toEqual(['T1', 'T2', 'P1', 'T9']);
  });

  it('gives each of two scales its role, says connected for the one that is, and asks only before forgetting that one', async () => {
    const scale = (id: string, name: string) =>
      known({ id, name, kind: BluetoothTypes.SCALE, type: 'LUNAR' });
    await show(AllKnownDevicesPage, {
      scale_id: 'S1',
      scale_type: 'LUNAR',
      scale_setups: [
        { id: 'S1', role: 'all' },
        { id: 'S2', role: 'espresso' },
      ],
      known_bluetooth_devices: [scale('S1', 'LUNAR-1'), scale('S2', 'LUNAR-2')],
    });
    TestBed.inject(DeviceState).setScale(new FakeScale('S2'));
    await harness.settle();

    // The role says the scale is in use; no "in use" beside it.
    expect(shown(0)).toEqual(['LUNAR-1', 'S1 · for everything']);
    expect(shown(1)).toEqual(['LUNAR-2', 'S2 · for Espresso · connected']);

    answers({ role: 'cancel' });
    await tap(rows()[0]);
    expect(sheets()[0].asks).toBeFalse();

    answers(forget, { role: 'cancel' });
    await tap(rows()[1]);
    await until(() => sheets().length === 3);
    expect(sheets()[1].asks).toBeTrue();
    expect(sheets()[2]).toEqual({
      question: 'LUNAR-2 · S2 will be disconnected and no longer used.',
    });
    expect(
      (
        harness.modalCtrl.create.calls.mostRecent().args[0] as {
          htmlAttributes: Record<string, string>;
        }
      ).htmlAttributes,
    ).toEqual({ 'aria-label': 'Forget device?', role: 'alertdialog' });
    // Not answered: it stays.
    expect(harness.stored().known_bluetooth_devices.length).toBe(2);
  });

  it('says to a screen reader which scale is used for everything now', async () => {
    const scale = (id: string, name: string) =>
      known({ id, name, kind: BluetoothTypes.SCALE, type: 'LUNAR' });
    await show(AllKnownDevicesPage, {
      scale_id: 'S1',
      scale_type: 'LUNAR',
      scale_setups: [
        { id: 'S1', role: 'filter' },
        { id: 'S2', role: 'espresso' },
      ],
      known_bluetooth_devices: [scale('S1', 'LUNAR-1'), scale('S2', 'LUNAR-2')],
    });
    answers(forget);

    await tap(rows()[1]);
    await until(() => undoToast.calls.any());

    expect(undoToast).toHaveBeenCalledOnceWith(
      'KNOWN_DEVICES.FORGOTTEN',
      { name: 'LUNAR-2 · S2' },
      { said: 'LUNAR-2 · S2 forgotten. LUNAR-1 is now used for: Everything' },
    );
  });

  it('puts focus on connecting a scale when the last known device is forgotten', async () => {
    await show(AllKnownDevicesPage, {
      known_bluetooth_devices: [THERMOMETERS[0]],
    });
    answers(forget);

    await tap(rows()[0]);
    await until(() => harness.stored().known_bluetooth_devices.length === 0);
    await harness.settle();

    const empty = harness.element.querySelector('.known-empty');
    expect(empty.textContent).toContain('No devices saved.');
    expect(empty.textContent).toContain('This list stays on this device only.');
    // The page names the list right above it.
    expect(empty.querySelector('h1, h2, h3')).toBeNull();
    const connect = empty.querySelector('ion-button');
    await until(() => document.activeElement === connect);
    expect(document.activeElement).toBe(connect);
  });

  it('forgets the thermometer in use that is offline at once: disconnected by its id, cleared and gone from the list', async () => {
    await show(TemperatureDeviceComponent, {
      temperature_id: 'T1',
      temperature_type: 'MEATER',
      known_bluetooth_devices: [THERMOMETERS[0], THERMOMETERS[2]],
    });
    let storedWhenDisconnected: string;
    harness.bluetooth.disconnectById.and.callFake(() => {
      storedWhenDisconnected = harness.stored().temperature_id;
      return Promise.resolve();
    });
    answers(forget);

    await tap(rows()[0]);
    await until(() => harness.bluetooth.disconnectById.calls.any());

    expect(sheets().length).toBe(1);
    // Stops the native connecting that still waits for it.
    expect(harness.bluetooth.disconnectById.calls.allArgs()).toEqual([
      ['T1', BluetoothTypes.TEMPERATURE],
    ]);
    // Cleared first, so that the reconnect chain ends.
    expect(storedWhenDisconnected).toBe('');
    expect(harness.stored().temperature_type).toBeNull();
    expect(
      harness.stored().known_bluetooth_devices.map((each) => each.id),
    ).toEqual(['P1']);
    await harness.settle();
    expect(list()).toBeNull();
    // Focus goes to Connect, which takes the place of the device.
    await until(
      () => document.activeElement?.closest('.device-connect') !== null,
    );
    expect(document.activeElement.closest('.device-connect')).not.toBeNull();
  });

  it('keeps the connected device in use listed when it could not be disconnected', async () => {
    await show(PressureDeviceComponent, {
      pressure_id: 'P1',
      pressure_type: 'POPSICLE',
      known_bluetooth_devices: THERMOMETERS,
    });
    harness.bluetooth.getPressureDevice.and.returnValue(new FakePressure('P1'));
    TestBed.inject(DeviceState).setPressureDevice(new FakePressure('P1'));
    harness.bluetooth.disconnectPressureDevice.and.resolveTo(false);
    await harness.settle();
    answers(forget, chosen({ action: 'forget' }));

    await tap(rows()[0]);
    await until(() => harness.showMessage.calls.any());

    expect(harness.bluetooth.disconnectPressureDevice.calls.allArgs()).toEqual([
      ['P1'],
    ]);
    expect(harness.showMessage.calls.mostRecent().args[0]).toBe(
      'BLUETOOTH_DISCONNECT_FAILED',
    );
    expect(harness.stored().pressure_id).toBe('P1');
    expect(harness.stored().known_bluetooth_devices).toEqual(THERMOMETERS);
    expect(undoToast).not.toHaveBeenCalled();
    expect(rows().length).toBe(1);
  });

  it('forgets the connected device in use once asked and disconnected', async () => {
    await show(PressureDeviceComponent, {
      pressure_id: 'P1',
      pressure_type: 'POPSICLE',
      known_bluetooth_devices: THERMOMETERS,
    });
    harness.bluetooth.getPressureDevice.and.returnValue(new FakePressure('P1'));
    TestBed.inject(DeviceState).setPressureDevice(new FakePressure('P1'));
    await harness.settle();
    answers(forget, chosen({ action: 'forget' }));

    await tap(rows()[0]);
    await until(() => harness.stored().pressure_id === '');

    expect(sheets().length).toBe(2);
    expect(harness.bluetooth.disconnectById.calls.any()).toBeFalse();
    expect(
      harness.stored().known_bluetooth_devices.map((each) => each.id),
    ).toEqual(['T1', 'T2']);
  });
});
