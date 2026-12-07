import type { CameraPreviewPlugin } from '@capgo/camera-preview';
import type { CapacitorNfcPlugin, NfcStatus } from '@capgo/capacitor-nfc';
import { devices, type Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { startWithSkippedFirstRun } from './support/first-run';
import type { NativeBoundary } from './support/native';
import { NativeError } from './support/native';
import { openTab } from './support/navigation';

/**
 * "Scan pack" (K12) in the browser: the camera and the NFC plugin are faked
 * at the plugin boundary, the platform comes from the user agent. What a code
 * then does is the app's own flow; an unknown bean code ends in "Bean not
 * found".
 */

const UNKNOWN_BEAN_CODE = 'beanconqueror://int/bean/NOPE01/START_BREW';

function uri(link: string) {
  return {
    tnf: 1,
    type: [0x55],
    id: [],
    payload: [0, ...Buffer.from(link, 'utf8')],
  };
}

async function fakeCamera(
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
async function fakeNfc(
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

async function openScan(page: Page, name: string): Promise<void> {
  await openTab(page, 'Beans');
  await page.getByRole('button', { name, exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Scan pack' })).toBeVisible();
}

test.describe('on Android', () => {
  test.use({ userAgent: devices['Pixel 7'].userAgent });

  test('the camera and NFC read side by side, and a code goes on as before', async ({
    page,
    native,
  }) => {
    await fakeCamera(native);
    await fakeNfc(native, 'NFC_OK');
    await startWithSkippedFirstRun(page);

    await openScan(page, 'Scan pack, camera or NFC');
    await expect(
      page.getByText('NFC: hold your phone to the tin'),
    ).toBeVisible();
    await expect(page.getByText('Ready, reading along')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Read NFC' })).toHaveCount(0);

    // A tag of another app: said in the row, reading goes on.
    await native.emit('CapacitorNfc', 'nfcEvent', {
      type: 'ndef',
      tag: { ndefMessage: [uri('https://example.com')] },
    });
    await expect(page.getByText('Not a BeanConqueror tag')).toBeVisible();

    await native.emit('CameraPreview', 'barcodeScanned', {
      barcodes: [{ value: UNKNOWN_BEAN_CODE, format: 'qr_code' }],
    });

    await expect(page.getByText('Bean not found')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Scan pack' })).toHaveCount(
      0,
    );
    const calls = (await native.calls()).map(
      (call) => `${call.plugin}.${call.method}`,
    );
    expect(calls).toContain('CameraPreview.stop');
    expect(calls).toContain('CapacitorNfc.stopScanning');
    expect(await native.activeListeners('CameraPreview')).toEqual([]);
  });

  test('NFC switched off leads to the settings and reads once it is on', async ({
    page,
    native,
  }) => {
    await fakeCamera(native);
    const nfc = await fakeNfc(native, 'NFC_DISABLED');
    await startWithSkippedFirstRun(page);

    await openScan(page, 'Scan pack, camera or NFC');
    await expect(page.getByText('NFC is off')).toBeVisible();
    await page.getByRole('button', { name: 'Open settings' }).click();
    expect(await native.calls()).toContainEqual({
      plugin: 'CapacitorNfc',
      method: 'showSettings',
      mocked: true,
    });

    await nfc.switchTo('NFC_OK');
    await expect(page.getByText('Ready, reading along')).toBeVisible();
  });
});

test.describe('on the iPhone', () => {
  test.use({ userAgent: devices['iPhone 15'].userAgent });

  test('"Read NFC" opens the system sheet and Close only closes', async ({
    page,
    native,
  }) => {
    await fakeCamera(native);
    await fakeNfc(native, 'NFC_OK');
    await startWithSkippedFirstRun(page);

    await openScan(page, 'Scan pack, camera or NFC');
    await page.getByRole('button', { name: 'Read NFC' }).click();
    await expect(page.getByText('Reading the tag …')).toBeVisible();
    await native.emit('CapacitorNfc', 'nfcSessionEnd', {
      reason: 'userCancelled',
    });
    await expect(page.getByRole('button', { name: 'Read NFC' })).toBeVisible();

    const scan = page.getByRole('button', {
      name: 'Scan pack, camera or NFC',
    });
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('heading', { name: 'Scan pack' })).toHaveCount(
      0,
    );
    await expect(scan).toBeFocused();
  });
});

test('without NFC and camera, "Enter code" still loads a code', async ({
  page,
  native,
}) => {
  await fakeCamera(native, 'denied');
  await fakeNfc(native, 'none');
  await startWithSkippedFirstRun(page);

  await openScan(page, 'Scan pack, camera');
  await expect(page.getByText('Camera not allowed.')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Open settings' }),
  ).toBeVisible();
  await expect(page.getByText('NFC: hold your phone to the tin')).toHaveCount(
    0,
  );

  await page.getByRole('button', { name: 'Enter code' }).click();
  const field = page.getByRole('textbox', {
    name: 'Code or link',
    // Ionic clones the field while it scrolls it into view.
    disabled: false,
  });
  await expect(field).toBeFocused();
  await field.fill('hello');
  await page.getByRole('button', { name: 'Load' }).click();
  await expect(
    page.getByText(
      'This is not a BeanConqueror code. Check the link or the 8 characters.',
    ),
  ).toBeVisible();

  await field.fill(UNKNOWN_BEAN_CODE);
  await field.press('Enter');

  await expect(page.getByText('Bean not found')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Scan pack' })).toHaveCount(0);
});
