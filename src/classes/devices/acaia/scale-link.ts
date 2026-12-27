/**
 * Where the Acaia driver talks to a scale: the service and characteristics it picked from
 * the discovered ones (section 2.2 of the Acaia Open Protocol), and the calls of the
 * Bluetooth plugin it makes.
 */
import { Characteristic } from '../ble.types';
import { sameUuid, SCALE_SERVICES } from './open-protocol';

/** The service and characteristics of a scale, spelled as the platform reported them. */
export interface ScaleLink {
  readonly service: string;
  /** Scale to application. */
  readonly notify: string;
  /** Application to scale, always written without response. */
  readonly write: string;
}

type Done = (value?: unknown) => void;

/** The calls of cordova-plugin-ble-central the driver makes. */
export interface BlePlugin {
  requestMtu(deviceId: string, mtu: number, ok: Done, fail: Done): void;
  startNotification(
    deviceId: string,
    service: string,
    characteristic: string,
    onData: (data: ArrayBuffer) => void,
    onError: Done,
  ): void;
  writeWithoutResponse(
    deviceId: string,
    service: string,
    characteristic: string,
    data: ArrayBuffer,
    ok: Done,
    fail: Done,
  ): void;
}

/** The plugin, as Cordova installs it on `window`. */
export function blePlugin(): BlePlugin {
  return (window as unknown as { ble: BlePlugin }).ble;
}

/**
 * The first service of the module's table, in table order, whose service and both
 * characteristics were discovered; null when none was. Never chosen from the name.
 */
export function findScaleLink(
  characteristics: readonly Characteristic[] | undefined,
): ScaleLink | null {
  const discovered = characteristics ?? [];
  for (const set of SCALE_SERVICES) {
    const notify = findCharacteristic(discovered, set.service, set.notify);
    const write = findCharacteristic(discovered, set.service, set.write);
    if (notify && write) {
      return {
        service: notify.service,
        notify: notify.characteristic,
        write: write.characteristic,
      };
    }
  }
  return null;
}

function findCharacteristic(
  discovered: readonly Characteristic[],
  service: string,
  characteristic: string,
): Characteristic | undefined {
  return discovered.find(
    (candidate) =>
      sameUuid(candidate.service, service) &&
      sameUuid(candidate.characteristic, characteristic),
  );
}
