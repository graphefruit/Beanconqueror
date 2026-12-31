import { devices } from '@playwright/test';

import { expect, test } from './fixtures';
import { startWithSkippedFirstRun } from './support/first-run';
import { fakeCamera, fakeNfc, openScan, uri } from './support/scan';

/**
 * "Scan pack" in the browser: the camera and the NFC plugin are faked
 * at the plugin boundary, the platform comes from the user agent. A code that
 * loads no bean stays on the page with its own text and ways on.
 */

const UNKNOWN_BEAN_CODE = 'beanconqueror://int/bean/NOPE01/START_BREW';

test.describe('on Android', () => {
  test.use({ userAgent: devices['Pixel 7'].userAgent });

  test('the camera and NFC read side by side, and a code that loads no bean says why', async ({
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
    await expect(
      page.getByText('Not an NFC tag of BeanConqueror'),
    ).toBeVisible();

    // A code of another app: its content, and the camera reads on after "Scan again".
    await native.emit('CameraPreview', 'barcodeScanned', {
      barcodes: [{ value: 'https://example.com/shop', format: 'qr_code' }],
    });
    await expect(
      page.getByRole('heading', { name: 'Not a BeanConqueror code' }),
    ).toBeFocused();
    await expect(
      page.getByText('The code contains a link: example.com/shop.', {
        exact: false,
      }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Open link' })).toBeVisible();
    await page.getByRole('button', { name: 'Scan again' }).click();
    await expect(
      page.getByRole('heading', { name: 'Scan pack' }),
    ).toBeVisible();

    await native.emit('CameraPreview', 'barcodeScanned', {
      barcodes: [{ value: UNKNOWN_BEAN_CODE, format: 'qr_code' }],
    });
    await expect(
      page.getByRole('heading', { name: 'Bean not found' }),
    ).toBeVisible();
    // The way on below the sentence; the × in the head closes too.
    await page.getByRole('button', { name: 'Close' }).last().click();
    await expect(
      page.getByRole('heading', { name: 'Bean not found' }),
    ).toHaveCount(0);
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
    await page
      .getByRole('button', { name: 'Open settings, NFC', exact: true })
      .click();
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
    const readNfc = page.getByRole('button', { name: 'Read NFC' });
    await readNfc.click();
    await expect(page.getByText('Reading the NFC tag …')).toBeVisible();
    await expect(
      page.getByText('Camera paused while NFC is reading.'),
    ).toBeVisible();
    // The system sheet covers the button; it comes back with focus after it.
    await expect(readNfc).toHaveCount(0);
    await native.emit('CapacitorNfc', 'nfcSessionEnd', {
      reason: 'userCancelled',
    });
    await expect(
      page.getByText('NFC: hold your phone to the tin'),
    ).toBeVisible();
    await expect(readNfc).toBeFocused();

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

test.describe('without NFC and camera', () => {
  // The browser logs the request that finds no connection.
  test.use({
    allowedConsoleErrors: [
      /^Failed to load resource: net::ERR_INTERNET_DISCONNECTED/,
    ],
  });

  test('"Enter code" still loads a code, and tells when there is no connection', async ({
    page,
    native,
  }) => {
    await fakeCamera(native, 'denied');
    await fakeNfc(native, 'none');
    await startWithSkippedFirstRun(page);

    await openScan(page, 'Scan pack, camera');
    // The live region speaks the same text, so the visible line is looked up by its role.
    await expect(
      page.getByRole('paragraph').filter({ hasText: 'Camera not allowed.' }),
    ).toBeVisible();
    // Screen readers hear which part the settings are for.
    await expect(
      page.getByRole('button', { name: 'Open settings, camera', exact: true }),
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
    // As high as its content: the field, its hint, then the foot with the buttons.
    const gap = await page.evaluate(() => {
      const sheet = document.querySelector('ion-modal#bean-scan-code-sheet')!;
      const hint = sheet.querySelector('#bean-scan-code-hint')!;
      const foot = sheet.querySelector('ion-footer')!;
      return (
        foot.getBoundingClientRect().top - hint.getBoundingClientRect().bottom
      );
    });
    expect(gap).toBeLessThan(48);
    await field.fill('hello');
    await page.getByRole('button', { name: 'Load' }).click();
    await expect(
      page.getByText(
        'This is not a BeanConqueror code. Check the link or the 8 characters.',
      ),
    ).toBeVisible();

    let answer = () => undefined as void;
    const answered = new Promise<void>((resolve) => (answer = resolve));
    await page.route('**/Roaster/GetBeanFromQrCodeId**', async (route) => {
      await answered;
      await route.abort('internetdisconnected');
    });
    await field.fill('b41c 09f2');
    await field.press('Enter');

    // While loading, focus waits on "Cancel", also once the sheet is gone.
    await expect(page.getByRole('heading', { name: 'Loading' })).toBeVisible();
    await expect(
      page.getByRole('textbox', { name: 'Code or link' }),
    ).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Cancel', exact: true }),
    ).toBeFocused();
    answer();

    await expect(
      page.getByRole('heading', { name: 'No connection' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    await page.getByRole('button', { name: 'Later' }).click();
    await expect(
      page.getByRole('heading', { name: 'No connection' }),
    ).toHaveCount(0);
  });
});
