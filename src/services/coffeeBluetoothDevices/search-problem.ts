import { Capacitor } from '@capacitor/core';

import { SearchProblem } from '../../stores/settings/search-blocked-rules';

/** What the phone tells about Bluetooth; asks the user for nothing. */
export interface BluetoothOfPhone {
  hasLocationPermission(): Promise<boolean>;
  hasBluetoothPermission(): Promise<boolean>;
  permissionAskable(): Promise<boolean>;
  isBleEnabled(): Promise<boolean>;
  enableIOSBluetooth(): Promise<unknown>;
}

/** iOS reports Bluetooth only after a while; Android at once. */
export async function bluetoothOn(phone: BluetoothOfPhone): Promise<boolean> {
  return (
    (await phone.isBleEnabled()) ||
    (Capacitor.getPlatform() === 'ios' &&
      (await phone.enableIOSBluetooth()) === true)
  );
}

/** Why a search cannot run now; asks for nothing, as a brew may run. */
export async function searchProblem(
  phone: BluetoothOfPhone,
): Promise<SearchProblem | undefined> {
  if (
    !(await phone.hasLocationPermission()) ||
    !(await phone.hasBluetoothPermission())
  ) {
    return (await phone.permissionAskable())
      ? { reason: 'permission' }
      : { reason: 'permission', askable: false };
  }
  return (await bluetoothOn(phone)) ? undefined : { reason: 'bluetooth-off' };
}
