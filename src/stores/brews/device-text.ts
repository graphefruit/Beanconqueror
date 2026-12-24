import type { AppText } from '../../interfaces/i18n/appText';
import type { BrewDevice } from './device-standing-rules';

/** The words that the rows of the devices and what is wrong with them have in common. */

export interface DeviceWords {
  readonly t: AppText;
  readonly language: string;
}

export const DEVICE_ROLES: Readonly<Record<BrewDevice, string>> = {
  machine: 'PREPARATION_MACHINE_ROLE',
  scale: 'DEVICES.KIND.SCALE',
  pressureSensor: 'DEVICES.KIND.PRESSURE',
  thermometer: 'DEVICES.KIND.TEMPERATURE',
  refractometer: 'DEVICES.KIND.REFRACTOMETER',
};

/** The one thing that can be done about a device. */
export interface DeviceKey {
  readonly press: 'tare' | 'zeroPressure' | 'again' | 'other' | 'connect';
  readonly text: string;
  /** With the device, for a screen reader. */
  readonly said: string;
}

/** "Try again", said as "Try again, Bookoo Themis". */
export function againKey(name: string, { t }: DeviceWords): DeviceKey {
  const text = t('BLUETOOTH_DEVICE_CHOOSER.TRY_AGAIN');
  return { press: 'again', text, said: saidOf(text, name, t) };
}

/** "Connect", said as "Connect, Scale". */
export function connectKey(name: string, { t }: DeviceWords): DeviceKey {
  const text = t('CONNECT');
  return { press: 'connect', text, said: saidOf(text, name, t) };
}

function saidOf(action: string, name: string, t: AppText): string {
  return t('PREPARATION_MACHINE_ACTION_FOR', { action, name });
}
