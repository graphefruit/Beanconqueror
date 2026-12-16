import { BluetoothTypes } from '../../classes/devices/types';

/** The device classes the app connects to itself; the Move 2 is not one. */
export type KnownDeviceKind =
  | BluetoothTypes.SCALE
  | BluetoothTypes.PRESSURE
  | BluetoothTypes.TEMPERATURE
  | BluetoothTypes.TDS;

/** '' when not known, as for a device taken over from older settings. */
export type KnownDevicePlatform = 'ios' | 'android' | '';

/** A Bluetooth device that was found and connected on a phone. */
export interface IKnownBluetoothDevice {
  kind: KnownDeviceKind;
  /** ScaleType, PressureType, ... of the last connection. */
  type: string;
  /** As the plugin reports it: the MAC on Android, a UUID per phone on iOS. */
  id: string;
  /** The advertised name, '' when not known. */
  name: string;
  /** The name the user gave it, '' for none. */
  label: string;
  /** Unix seconds, 0 when not known. */
  last_connected: number;
  platform: KnownDevicePlatform;
}
