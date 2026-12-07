import type { CameraPreviewPlugin } from '@capgo/camera-preview';
import type { CapacitorNfcPlugin, NfcStatus } from '@capgo/capacitor-nfc';
import { expect, type Page } from '@playwright/test';

import type { NativeBoundary } from './native';
import { NativeError } from './native';
import { openTab } from './navigation';

/**
 * "Scan pack" (K12) in the browser: the camera and the NFC plugin are faked
 * at the plugin boundary, the platform comes from the user agent.
 */

/** An NDEF URI record of `link`, as the NFC plugin hands it over. */
export function uri(link: string) {
  return {
    tnf: 1,
    type: [0x55],
    id: [],
    payload: [0, ...Buffer.from(link, 'utf8')],
  };
}

export async function fakeCamera(
  native: NativeBoundary,
  camera: 'granted' | 'denied' = 'granted',
): Promise<void> {
  await native.mockCapacitor<CameraPreviewPlugin>('CameraPreview', {
    checkPermissions: () => ({ camera }),
    requestPermissions: () => ({ camera }),
    start: () => ({ width: 0, height: 0, x: 0, y: 0 }),
    stop: () => undefined,
    startBarcodeScanner: () => undefined,
    stopBarcodeScanner: () => undefined,
    getSupportedFlashModes: () => ({ result: ['off', 'torch'] }),
    setFlashMode: () => undefined,
  });
}

/** The NFC adapter of the device; `switchTo` is NFC switched on or off in the system. */
export async function fakeNfc(
  native: NativeBoundary,
  initial: NfcStatus | 'none',
): Promise<{ switchTo(status: NfcStatus): Promise<void> }> {
  let status = initial;
  await native.mockCapacitor<CapacitorNfcPlugin>('CapacitorNfc', {
    isSupported: () => ({ supported: status !== 'none' }),
    getStatus: () => ({ status: status === 'none' ? 'NO_NFC' : status }),
    startScanning: () => {
      if (status === 'NFC_DISABLED') {
        throw new NativeError('NFC is currently disabled.', 'NFC_DISABLED');
      }
    },
    stopScanning: () => undefined,
    showSettings: () => undefined,
  });
  return {
    switchTo: (next) => {
      status = next;
      return native.emit('CapacitorNfc', 'nfcStateChange', {
        status: next,
        enabled: next === 'NFC_OK',
      });
    },
  };
}

export async function openScan(page: Page, name: string): Promise<void> {
  await openTab(page, 'Beans');
  await page.getByRole('button', { name, exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Scan pack' })).toBeVisible();
}
