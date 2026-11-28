import { TestBed } from '@angular/core/testing';

import { BluetoothScale, BluetoothTypes } from '../../../../classes/devices';
import { PressureDevice } from '../../../../classes/devices/pressureBluetoothDevice';
import { StorageClass } from '../../../../classes/storageClass';
import { AppEventType } from '../../../../enums/appEvent/appEvent';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import {
  nameOf,
  SectionHarness,
} from '../../../../test-utils/settings-section-harness';
import { SettingsPopoverBluetoothActionsComponent } from '../settings-popover-bluetooth-actions.component';

describe('SettingsPopoverBluetoothActionsComponent', () => {
  let harness: SectionHarness<SettingsPopoverBluetoothActionsComponent>;

  const items = () =>
    [...harness.element.querySelectorAll('ion-item')].map((item) =>
      nameOf(item).trim(),
    );
  const item = (name: string) =>
    [...harness.element.querySelectorAll<HTMLElement>('ion-item')].find(
      (each) => nameOf(each).trim() === name,
    );
  /** Taps a menu entry and waits until what it started has ended. */
  const tap = async (name: string) => {
    item(name).click();
    for (let turn = 0; turn < 5; turn++) {
      await harness.settle();
    }
  };

  beforeEach(async () => {
    harness = new SectionHarness(SettingsPopoverBluetoothActionsComponent);
    harness.configure();
    harness.given({
      scale_id: 'scale-1',
      scale_type: 'DECENT' as never,
      pressure_id: 'pressure-1',
      pressure_type: 'POPSICLE' as never,
    });
    await harness.render();
  });

  it('lists the connected devices first, then the ones to connect', () => {
    expect(items()).toEqual([
      'Disconnect scale',
      'Disconnect pressure',
      'Connect temperature',
      'Connect refractometer',
    ]);
  });

  it('disconnects a device and then offers to connect it', async () => {
    harness.bluetooth.getScale.and.returnValue({} as BluetoothScale);

    await tap('Disconnect scale');

    expect(harness.eventQueue.dispatch.calls.mostRecent().args).toEqual([
      jasmine.objectContaining({
        type: AppEventType.BLUETOOTH_SCALE_DISCONNECT,
      }),
    ]);
    expect(harness.bluetooth.disconnect.calls.mostRecent().args).toEqual([
      'scale-1',
    ]);
    expect(harness.stored().scale_id).toBe('');
    expect(harness.stored().scale_type).toBeNull();
    expect(harness.stored().pressure_id).toBe('pressure-1');
    expect(items()).toEqual([
      'Disconnect pressure',
      'Connect scale',
      'Connect temperature',
      'Connect refractometer',
    ]);
    expect(harness.showMessage.calls.any()).toBeFalse();
  });

  it('tells the user and keeps a device that could not be disconnected', async () => {
    harness.bluetooth.getPressureDevice.and.returnValue({} as PressureDevice);
    harness.bluetooth.disconnectPressureDevice.and.resolveTo(false);

    await tap('Disconnect pressure');

    expect(harness.stored().pressure_id).toBe('pressure-1');
    expect(items()).toContain('Disconnect pressure');
    expect(harness.showMessage.calls.mostRecent().args).toEqual([
      'BLUETOOTH_DISCONNECT_FAILED',
      undefined,
      undefined,
      true,
    ]);
  });

  it('tells the user when disconnecting throws', async () => {
    harness.bluetooth.getScale.and.returnValue({} as BluetoothScale);
    harness.bluetooth.disconnect.and.rejectWith(new Error('gatt'));

    await tap('Disconnect scale');

    expect(harness.stored().scale_id).toBe('scale-1');
    expect(harness.showMessage.calls.mostRecent().args[0]).toBe(
      'BLUETOOTH_DISCONNECT_FAILED',
    );
  });

  it('tells the user when forgetting the device could not be saved', async () => {
    harness.db.failingWrites.add('SETTINGS');
    const shown = StorageClass.getMessagesShown();

    await tap('Disconnect scale');

    expect(StorageClass.getMessagesShown()).toBe(shown + 1);
    expect(items()).toContain('Disconnect scale');
  });

  it('lets the chooser connect a device', async () => {
    await tap('Connect temperature');

    expect(harness.modalCtrl.create.calls.mostRecent().args).toEqual([
      jasmine.objectContaining({
        componentProps: { bluetoothTypeSearch: BluetoothTypes.TEMPERATURE },
      }),
    ]);
    expect(harness.modal.onWillDismiss.calls.any()).toBeTrue();
  });

  it('shows a device the chooser connected', async () => {
    harness.modal.onWillDismiss.and.callFake(async () => {
      const storage = TestBed.inject(UISettingsStorage);
      const settings = storage.getSettings();
      settings.temperature_id = 'temperature-1';
      await storage.saveSettings(settings);
      return { data: undefined };
    });

    await tap('Connect temperature');

    expect(items()).toEqual([
      'Disconnect scale',
      'Disconnect pressure',
      'Disconnect temperature',
      'Connect refractometer',
    ]);
  });
});
