import { Component, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { AlertController, AlertOptions } from '@ionic/angular';

import { BluetoothTypes } from '../../../../classes/devices';
import { IKnownBluetoothDevice } from '../../../../interfaces/settings/iKnownBluetoothDevice';
import { UIToast } from '../../../../services/uiToast';
import {
  FakePressure,
  FakeScale,
} from '../../../../stores/devices/__tests__/fake-devices';
import { DeviceState } from '../../../../stores/devices/device-state';
import { KnownDeviceRow } from '../../../../stores/settings/known-device-rules';
import {
  nameOf,
  SectionHarness,
  until,
} from '../../../../test-utils/settings-section-harness';
import { KnownDevicesAllComponent } from '../../../profile/devices/known-devices-all.component';
import { PressureDeviceComponent } from '../../../profile/devices/pressure-device.component';
import { TemperatureDeviceComponent } from '../../../profile/devices/temperature-device.component';
import { HEADING_OFFSET } from '../../group/section-title.component';
import { KnownDevicesComponent } from '../known-devices.component';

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
  let alertAnswer: { role: string; data?: unknown };
  let alertOptions: AlertOptions[];
  let undoToast: jasmine.Spy;
  let announceUndone: jasmine.Spy;

  async function show(
    section: Type<unknown>,
    settings: Record<string, unknown>,
    platforms: string[] = [],
    belowTitle = false,
  ) {
    alertOptions = [];
    alertAnswer = { role: 'cancel' };
    undoToast = jasmine.createSpy('showUndoToast').and.resolveTo(false);
    announceUndone = jasmine.createSpy('announceUndone');
    harness = new SectionHarness<unknown>(section, [
      provideRouter([]),
      {
        provide: UIToast,
        useValue: { showUndoToast: undoToast, announceUndone },
      },
      ...(belowTitle ? [{ provide: HEADING_OFFSET, useValue: 1 }] : []),
      {
        provide: AlertController,
        useValue: {
          create: (options: AlertOptions) => {
            alertOptions.push(options);
            return Promise.resolve({
              present: () => Promise.resolve(),
              onDidDismiss: () => Promise.resolve(alertAnswer),
            });
          },
        },
      },
    ]);
    harness.platforms = platforms;
    harness.configure();
    harness.given(settings);
    await harness.render();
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

  function devices(): KnownDevicesComponent {
    return harness.fixture.debugElement.query(
      (node) => node.componentInstance instanceof KnownDevicesComponent,
    ).componentInstance as KnownDevicesComponent;
  }

  /** The rows the component shows, as its template reads them. */
  function shownRows(): KnownDeviceRow[] {
    return (devices() as unknown as { rows: () => KnownDeviceRow[] }).rows();
  }

  function button(row: number, which: 'rename' | 'forget'): HTMLElement {
    return rows()[row].querySelector<HTMLElement>(`.known-${which}`);
  }

  /** Ionic moves the name of a button to the button in its shadow root. */
  function buttonName(row: number, which: 'rename' | 'forget'): string {
    return button(row, which)
      .shadowRoot.querySelector('button')
      .getAttribute('aria-label');
  }

  /** As read: the text nodes of a row are joined without a space before a comma. */
  function rowText(row: number): string {
    return nameOf(rows()[row].querySelector('ion-label')).replace(/ ,/g, ',');
  }

  async function tap(element: HTMLElement) {
    element.click();
    await harness.settle();
  }

  it('lists the known devices of the kind under a heading, the one in use first', async () => {
    await show(TemperatureDeviceComponent, {
      temperature_id: 'T2',
      temperature_type: 'MEATER',
      known_bluetooth_devices: THERMOMETERS,
    });

    const heading = harness.element.querySelector('app-known-devices h3');
    expect(heading.textContent.trim()).toBe('Known devices');
    expect(list().getAttribute('role')).toBe('list');
    expect(list().getAttribute('aria-labelledby')).toBe(heading.id);
    expect(rows().map((row) => row.getAttribute('role'))).toEqual([
      'listitem',
      'listitem',
    ]);
    expect([rowText(0), rowText(1)]).toEqual([
      'Kitchen, MEATER not connected, last connected: unknown',
      jasmine.stringMatching(/^MEATER 1, MEATER last connected on \S/),
    ]);
    // The id is shown but not read.
    expect(rows()[0].querySelector('.known-id').textContent).toBe('T2');
    expect(buttonName(0, 'rename')).toBe('Rename Kitchen');
    expect(buttonName(1, 'forget')).toBe('Forget MEATER 1');
  });

  it('goes one heading level down where the page is shown below another title', async () => {
    await show(
      TemperatureDeviceComponent,
      { known_bluetooth_devices: THERMOMETERS },
      [],
      true,
    );

    const heading = harness.element.querySelector('app-known-devices h4');
    expect(heading.textContent.trim()).toBe('Known devices');
    expect(list().getAttribute('aria-labelledby')).toBe(heading.id);
  });

  it('shows the device in use as connected and says, without dimming, that one is of another phone', async () => {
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
    TestBed.inject(DeviceState).setPressureDevice(new FakePressure('P1'));
    await harness.settle();

    expect(rowText(0)).toMatch(
      /^MEATER 1, POPSICLE connected, last connected on/,
    );
    // Dimming would cost contrast; the text says it.
    expect(getComputedStyle(rows()[1]).opacity).toBe('1');
    expect(rowText(1)).toMatch(/^PRS, POPSICLE from another phone, /);
  });

  it('shows nothing without known devices', async () => {
    await show(TemperatureDeviceComponent, {});

    expect(harness.element.querySelector('app-known-devices h3')).toBeNull();
    expect(list()).toBeNull();
  });

  it('renames a device in a dialog with a named field, and blank shows its name again', async () => {
    await show(TemperatureDeviceComponent, {
      known_bluetooth_devices: THERMOMETERS,
    });

    alertAnswer = { role: 'confirm', data: { values: { label: '  Grill ' } } };
    await tap(button(0, 'rename'));

    const field = alertOptions[0].inputs[0];
    expect(alertOptions[0].header).toBe('Rename device');
    expect(alertOptions[0].message).toBe(
      'Your own name for MEATER 1. Leave it empty to show the name of the device again.',
    );
    expect(field.attributes['aria-label']).toBe('Name of the device');
    expect(field.value).toBe('');
    expect(field.placeholder).toBe('MEATER 1');
    await until(() => harness.stored().known_bluetooth_devices[0].label !== '');
    expect(
      harness.stored().known_bluetooth_devices.map((each) => each.label),
    ).toEqual(['Grill', 'Kitchen', '']);

    alertAnswer = { role: 'confirm', data: { values: { label: '' } } };
    await devices().rename(shownRows().find((row) => row.id === 'T2'));
    expect(
      harness.stored().known_bluetooth_devices.map((each) => each.label),
    ).toEqual(['Grill', '', '']);
  });

  it('keeps the name when renaming is cancelled', async () => {
    await show(TemperatureDeviceComponent, {
      known_bluetooth_devices: THERMOMETERS,
    });

    alertAnswer = { role: 'cancel', data: { values: { label: 'Other' } } };
    await devices().rename(shownRows()[1]);

    expect(harness.stored().known_bluetooth_devices).toEqual(THERMOMETERS);
  });

  it('forgets a device not in use after asking, and focus goes to the device at its place', async () => {
    await show(TemperatureDeviceComponent, {
      temperature_id: 'T1',
      temperature_type: 'MEATER',
      known_bluetooth_devices: [
        ...THERMOMETERS,
        known({ id: 'T3', name: 'MEATER 3', last_connected: 0 }),
      ],
    });
    harness.showConfirm.and.resolveTo('NO');
    await devices().forget(shownRows()[1], 1);
    expect(harness.stored().known_bluetooth_devices.length).toBe(4);

    harness.showConfirm.and.resolveTo('YES');
    await tap(button(1, 'forget'));
    await until(() => harness.stored().known_bluetooth_devices.length === 3);

    expect(harness.showConfirm.calls.mostRecent().args).toEqual([
      'KNOWN_DEVICES.FORGET_QUESTION',
      'KNOWN_DEVICES.FORGET_TITLE',
      true,
      { name: 'Kitchen' },
    ]);
    expect(
      harness.stored().known_bluetooth_devices.map((each) => each.id),
    ).toEqual(['T1', 'P1', 'T3']);
    expect(harness.stored().temperature_id).toBe('T1');
    expect(harness.bluetooth.disconnectById.calls.any()).toBeFalse();
    expect(
      harness.bluetooth.disconnectTemperatureDevice.calls.any(),
    ).toBeFalse();
    await until(() => document.activeElement === button(1, 'rename'));
    expect(document.activeElement).toBe(button(1, 'rename'));
    expect(undoToast).toHaveBeenCalledOnceWith('KNOWN_DEVICES.FORGOTTEN', {
      name: 'Kitchen',
    });
  });

  it('lists the forgotten device again on Undo', async () => {
    await show(TemperatureDeviceComponent, {
      known_bluetooth_devices: THERMOMETERS,
    });
    undoToast.and.resolveTo(true);

    await devices().forget(shownRows()[1], 1);

    expect(
      harness.stored().known_bluetooth_devices.map((each) => each.id),
    ).toEqual(['T1', 'P1', 'T2']);
    expect(announceUndone).toHaveBeenCalledTimes(1);
  });

  it('offers Undo also for the device in use taken over from older settings, not yet in the list', async () => {
    await show(TemperatureDeviceComponent, {
      temperature_id: 'T9',
      temperature_type: 'MEATER',
      known_bluetooth_devices: THERMOMETERS,
    });
    harness.showConfirm.and.resolveTo('YES');
    undoToast.and.resolveTo(true);

    await devices().forget(shownRows()[0], 0);

    expect(harness.stored().temperature_id).toBe('');
    expect(undoToast).toHaveBeenCalledTimes(1);
    expect(
      harness.stored().known_bluetooth_devices.map((each) => each.id),
    ).toEqual(['T1', 'T2', 'P1', 'T9']);
  });

  it('says connected for the one of two scales that is, and asks to disconnect only that one', async () => {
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
    harness.showConfirm.and.resolveTo('NO');

    expect(rowText(0)).toMatch(/^LUNAR-1, LUNAR not connected, /);
    expect(rowText(1)).toMatch(/^LUNAR-2, LUNAR connected, /);

    await tap(button(0, 'forget'));
    expect(harness.showConfirm.calls.mostRecent().args[0]).toBe(
      'KNOWN_DEVICES.FORGET_QUESTION',
    );
    await tap(button(1, 'forget'));
    expect(harness.showConfirm.calls.mostRecent().args[0]).toBe(
      'KNOWN_DEVICES.FORGET_ACTIVE_QUESTION',
    );
  });

  it('puts focus on the note that none is left when the last known device is forgotten', async () => {
    await show(AllKnownDevicesPage, {
      known_bluetooth_devices: [THERMOMETERS[0]],
    });

    await tap(button(0, 'forget'));
    await until(() => harness.stored().known_bluetooth_devices.length === 0);
    await harness.settle();

    const note = harness.element.querySelector('.known-empty');
    await until(() => document.activeElement === note);
    expect(document.activeElement).toBe(note);
  });

  it('forgets the thermometer in use that is offline without saying it is disconnected: disconnected by its id, cleared and gone from the list', async () => {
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

    await tap(button(0, 'forget'));
    await until(() => harness.bluetooth.disconnectById.calls.any());

    expect(harness.showConfirm.calls.mostRecent().args[0]).toBe(
      'KNOWN_DEVICES.FORGET_QUESTION',
    );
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
    expect(list()).toBeNull();
    // Focus goes to Connect, which takes the place of the device.
    await until(
      () =>
        document.activeElement?.textContent.trim() === 'Connect' ||
        document.activeElement?.closest('ion-item')?.textContent.trim() ===
          'Connect',
    );
    expect(document.activeElement.textContent.trim()).toBe('Connect');
  });

  it('keeps the connected device in use listed when it could not be disconnected', async () => {
    await show(PressureDeviceComponent, {
      pressure_id: 'P1',
      pressure_type: 'POPSICLE',
      known_bluetooth_devices: THERMOMETERS,
    });
    harness.bluetooth.getPressureDevice.and.returnValue(new FakePressure('P1'));
    harness.bluetooth.disconnectPressureDevice.and.resolveTo(false);

    await devices().forget(shownRows()[0], 0);

    expect(harness.bluetooth.disconnectPressureDevice.calls.allArgs()).toEqual([
      ['P1'],
    ]);
    expect(harness.showMessage.calls.mostRecent().args[0]).toBe(
      'BLUETOOTH_DISCONNECT_FAILED',
    );
    expect(harness.stored().pressure_id).toBe('P1');
    expect(harness.stored().known_bluetooth_devices).toEqual(THERMOMETERS);
    expect(rows().length).toBe(1);
  });

  it('forgets the connected device in use once it was disconnected', async () => {
    await show(PressureDeviceComponent, {
      pressure_id: 'P1',
      pressure_type: 'POPSICLE',
      known_bluetooth_devices: THERMOMETERS,
    });
    harness.bluetooth.getPressureDevice.and.returnValue(new FakePressure('P1'));

    await devices().forget(shownRows()[0], 0);

    expect(harness.bluetooth.disconnectById.calls.any()).toBeFalse();
    expect(harness.stored().pressure_id).toBe('');
    expect(
      harness.stored().known_bluetooth_devices.map((each) => each.id),
    ).toEqual(['T1', 'T2']);
  });
});
