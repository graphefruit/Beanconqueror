import { distinctUntilChanged, Observable } from 'rxjs';

import { BluetoothPreparationDevice } from '../classes/preparationDevice/bluetoothPreparationDevice';
import { Move2Device } from '../classes/preparationDevice/move2/move2Device';

/**
 * How long a Bluetooth machine may take to connect. The phone can have to search
 * for it first, which alone takes up to seven seconds.
 */
export const BLUETOOTH_CONNECT_MS = 20_000;
const READ_EVERY_MS = 250;

/**
 * How far the connection is. `connected` with the link itself: a Move 2 reports
 * nothing before a shot runs, so its `temperature` comes later or not at all.
 * `failed` and `lost` are the end of it.
 */
export type MachineReading =
  | { readonly state: 'connecting' | 'failed' | 'lost' }
  | { readonly state: 'connected'; readonly temperature?: number };

interface LinkListener {
  connected(): void;
  failed(): void;
  lost(): void;
}

/** A connection of its own, which sends nothing. Returns what lets go of it. */
function connectTo(device: Move2Device, on: LinkListener): () => void {
  device.readOnly = true;
  void device.connect(
    () => on.connected(),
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
        on.connected();
      } else {
        on.lost();
      }
    }
  };
  const asking = setInterval(() => void ask(), READ_EVERY_MS);
  void ask();
  return () => clearInterval(asking);
}

const isSame = (one: MachineReading, other: MachineReading): boolean =>
  one.state === 'connected' && other.state === 'connected'
    ? one.temperature === other.temperature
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
    const end = (state: 'failed' | 'lost') => {
      subscriber.next({ state });
      subscriber.complete();
    };
    const waiting = setTimeout(() => end('failed'), BLUETOOTH_CONNECT_MS);
    const read = () =>
      subscriber.next({
        state: 'connected',
        temperature: device.getTemperature(),
      });

    subscriber.next({ state: 'connecting' });
    const leave = (held ? followHeld : connectTo)(device, {
      connected: () => {
        clearTimeout(waiting);
        if (subscriber.closed) {
          return;
        }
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
