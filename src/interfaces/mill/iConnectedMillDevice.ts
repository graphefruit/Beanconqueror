import type { GrinderType } from '../../classes/devices/types';

/** The Bluetooth grinder a mill is; kept with it, as a method keeps its machine. */
export interface IConnectedMillDevice {
  type: GrinderType;
  /** As the plugin reported it: the address on Android, a UUID per phone on iOS. */
  bluetoothId: string;
  /** The advertised name; another phone finds the grinder by it. */
  bluetoothName: string;
  /** The name the user gave it, '' for none. */
  label: string;
  /** Stays connected while the app is in the background; missing: yes. */
  stayConnected: boolean;
}
