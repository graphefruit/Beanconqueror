import { distinctUntilChanged, Observable } from 'rxjs';

import { BluetoothPreparationDevice } from '../classes/preparationDevice/bluetoothPreparationDevice';
import { Move2Device } from '../classes/preparationDevice/move2/move2Device';

/**
 * How long a Bluetooth machine may take to connect. The phone can have to search
 * for it first, which alone takes up to seven seconds.
 */
export const BLUETOOTH_CONNECT_MS = 20_000;
/** How long it may take after that until it has reported its pressure. */
export const BLUETOOTH_SILENCE_MS = 5000;
/** How long its temperature is waited for after the pressure before that is said. */
export const TEMPERATURE_MS = 2000;
const READ_EVERY_MS = 250;

/** What a Bluetooth machine reports. */
export interface BluetoothValues {
  readonly pressure: number;
  /** Comes apart from the pressure, later or not at all. */
  readonly temperature?: number;
}

/**
 * How far the connection is. `linked`: the machine is there, but has not
 * reported its pressure yet; only with that it counts as connected. `silent`,
 * `failed` and `lost` are the end of it.
 */
export type MachineReading =
  | {
      readonly state: 'connecting' | 'linked' | 'silent' | 'failed' | 'lost';
    }
  | { readonly state: 'connected'; readonly values: BluetoothValues };

interface LinkListener {
  linked(): void;
  failed(): void;
  lost(): void;
}

/** A connection of its own, which sends nothing. Returns what lets go of it. */
function connectTo(device: Move2Device, on: LinkListener): () => void {
  device.readOnly = true;
  void device.connect(
    () => on.linked(),
    () => on.failed(),
    undefined,
    () => on.lost(),
  );
  return () => device.destroy();
}

/** The driver of a brew tells the brew alone, so it is asked. Nothing is let go of. */
function followHeld(device: Move2Device, on: LinkListener): () => void {
  let wasThere = false;
  const ask = async () => {
    const isThere = await device.deviceConnected();
    if (isThere !== wasThere) {
      wasThere = isThere;
      if (isThere) {
        on.linked();
      } else {
        on.lost();
      }
    }
  };
  const asking = setInterval(() => void ask(), READ_EVERY_MS);
  void ask();
  return () => clearInterval(asking);
}

/** None before the machine has reported its pressure; 0 is a value. */
function valuesOf(device: Move2Device): BluetoothValues | undefined {
  const pressure = device.getPressure();
  return Number.isFinite(pressure)
    ? { pressure, temperature: device.getTemperature() }
    : undefined;
}

const isSame = (one: MachineReading, other: MachineReading): boolean =>
  one.state === 'connected' && other.state === 'connected'
    ? one.values.pressure === other.values.pressure &&
      one.values.temperature === other.values.temperature
    : one.state === other.state;

/**
 * Connects to a Move 2 and reads what it reports, without sending it anything.
 * Ends with the first state that leads no further, and lets go of the machine
 * then or when nobody listens any more. One that a brew holds is read through
 * the driver of the brew, which keeps its connection.
 */
export function readMove2(own: Move2Device): Observable<MachineReading> {
  return new Observable<MachineReading>((subscriber) => {
    const holder = BluetoothPreparationDevice.holderOf(own.getBluetoothId());
    const held = holder instanceof Move2Device ? holder : undefined;
    const device = held ?? own;
    let reading: ReturnType<typeof setInterval> | undefined;
    const end = (state: 'silent' | 'failed' | 'lost') => {
      subscriber.next({ state });
      subscriber.complete();
    };
    let waiting = setTimeout(() => end('failed'), BLUETOOTH_CONNECT_MS);
    const read = () => {
      const values = valuesOf(device);
      if (values) {
        clearTimeout(waiting);
        subscriber.next({ state: 'connected', values });
      }
    };

    subscriber.next({ state: 'connecting' });
    const leave = (held ? followHeld : connectTo)(device, {
      linked: () => {
        clearTimeout(waiting);
        if (subscriber.closed) {
          return;
        }
        waiting = setTimeout(() => end('silent'), BLUETOOTH_SILENCE_MS);
        subscriber.next({ state: 'linked' });
        reading = setInterval(read, READ_EVERY_MS);
        read();
      },
      failed: () => end('failed'),
      lost: () => end('lost'),
    });
    return () => {
      clearTimeout(waiting);
      clearInterval(reading);
      leave();
    };
  }).pipe(distinctUntilChanged(isSame));
}
