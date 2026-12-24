import type { Page } from '@playwright/test';

import { addEspresso, type Method } from './brew-methods';
import type { FirstBrewData } from './first-brew';

/** The Bluetooth id of the Move 2 of these tests. */
const MOVE2_ID = 'AA:BB:CC:DD:EE:02';

/** An espresso method connected to a Move 2, which `fakeMove2` answers for. */
export function addMove2(data: FirstBrewData): Method {
  const method = addEspresso(data);
  method.name = 'Move 2';
  method.connectedPreparationDevice = {
    ...method.connectedPreparationDevice,
    type: 'MOVE2',
    bluetoothId: MOVE2_ID,
    bluetoothName: 'MOVE2',
  };
  return method;
}

interface Move2Window {
  move2Power?: (on: boolean) => void;
}

/**
 * The Bluetooth plugin with one machine in reach. It answers while it is
 * switched on; switched off, it breaks the connection, as the plugin reports
 * it, and answers no other. Call before the first `page.goto`.
 */
export async function fakeMove2(page: Page): Promise<void> {
  await page.addInitScript((id: string) => {
    type Callback = (value?: unknown) => void;
    let on = true;
    let broken: Callback | undefined;
    const connectionBroken = () => {
      const report = broken;
      broken = undefined;
      setTimeout(() => report?.({ id, errorMessage: 'Peripheral gone' }));
    };
    const ble = {
      withPromises: {
        isEnabled: () => Promise.resolve(),
        stopScan: () => Promise.resolve(),
        disconnect: () => Promise.resolve(),
      },
      startScanWithOptions: (
        _services: string[],
        _options: object,
        found: Callback,
      ) => {
        if (on) {
          setTimeout(() => found({ id, name: 'MOVE2' }));
        }
      },
      connect: (_id: string, connected: Callback, failed: Callback) => {
        broken = failed;
        if (on) {
          setTimeout(() => connected({ id }));
        }
      },
      disconnect: (_id: string, done?: Callback) => {
        connectionBroken();
        done?.();
      },
      write: (
        _id: string,
        _service: string,
        _characteristic: string,
        _data: ArrayBuffer,
        done: Callback,
        failed: Callback,
      ) => setTimeout(on ? done : failed),
      startNotification: () => undefined,
      stopNotification: (
        _id: string,
        _service: string,
        _characteristic: string,
        done?: Callback,
      ) => done?.(),
    };
    Object.defineProperty(window, 'ble', { configurable: true, value: ble });
    (window as Move2Window).move2Power = (power) => {
      on = power;
      if (!power) {
        connectionBroken();
      }
    };
  }, MOVE2_ID);
}

/** Switches the machine of `fakeMove2` on or off. */
export async function switchMove2(page: Page, on: boolean): Promise<void> {
  await page.evaluate(
    (power) => (window as Move2Window).move2Power?.(power),
    on,
  );
}
