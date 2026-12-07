import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Subject } from 'rxjs';

import en from '../../../../assets/i18n/en.json';
import { ActionsPopoverComponent } from '../../../../components/actions-popover/actions-popover.component';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { HapticService } from '../../../../services/hapticService/haptic.service';
import { NFC_PORT } from '../../../../services/ports/nfc-port';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { UILog } from '../../../../services/uiLog';
import { FakeNfcPort } from '../../../../test-utils/fake-nfc-port';
import { BeanScanCodeSheetComponent } from '../bean-scan-code-sheet.component';
import {
  BeanScanComponent,
  NO_CODE_HINT_MS,
  SCAN_OPEN_CLASS,
} from '../bean-scan.component';
import { SCAN_PLUGINS, ScanPlugins } from '../scan-plugins';

const TAG_LINK = 'https://beanconqueror.com/app/nfc/#3E95E1/START_BREW';
const ROASTER_LINK = 'https://beanconqueror.com/?qr=e7ada0a6';

function uriRecord(uri: string) {
  return {
    tnf: 1,
    type: [0x55],
    payload: [0, ...new TextEncoder().encode(uri)],
  };
}

type Listener = (event: never) => void;

/** @capgo/camera-preview as it answers on a phone with a camera. */
function fakeCamera() {
  const listeners = new Map<string, Listener>();
  const removed: string[] = [];
  const camera = {
    permission: 'granted' as string,
    listeners,
    removed,
    checkPermissions: jasmine
      .createSpy('checkPermissions')
      .and.callFake(() => Promise.resolve({ camera: camera.permission })),
    requestPermissions: jasmine
      .createSpy('requestPermissions')
      .and.callFake(() => Promise.resolve({ camera: camera.permission })),
    start: jasmine.createSpy('start').and.resolveTo({}),
    stop: jasmine.createSpy('stop').and.resolveTo(),
    startBarcodeScanner: jasmine
      .createSpy('startBarcodeScanner')
      .and.resolveTo(),
    stopBarcodeScanner: jasmine.createSpy('stopBarcodeScanner').and.resolveTo(),
    getSupportedFlashModes: jasmine
      .createSpy('getSupportedFlashModes')
      .and.resolveTo({ result: ['off', 'torch'] }),
    setFlashMode: jasmine.createSpy('setFlashMode').and.resolveTo(),
    addListener: (name: string, listener: Listener) => {
      listeners.set(name, listener);
      return Promise.resolve({
        remove: () => {
          removed.push(name);
          return Promise.resolve();
        },
      });
    },
    emit: (name: string, event: unknown) =>
      (listeners.get(name) as ((event: unknown) => void) | undefined)?.(event),
  };
  return camera;
}

describe('BeanScanComponent', () => {
  let camera: ReturnType<typeof fakeCamera>;
  let nfc: FakeNfcPort;
  let platform: string;
  let resume: Subject<void>;
  let dismiss: jasmine.Spy;
  let announce: jasmine.Spy;
  let success: jasmine.Spy;
  let fixture: ComponentFixture<BeanScanComponent>;

  beforeEach(() => {
    camera = fakeCamera();
    nfc = new FakeNfcPort();
    platform = 'android';
    resume = new Subject<void>();
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    announce = jasmine.createSpy('announce').and.returnValue(true);
    success = jasmine.createSpy('success').and.resolveTo();
    TestBed.configureTestingModule({
      imports: [BeanScanComponent, TranslateModule.forRoot()],
      providers: [
        provideZonelessChangeDetection(),
        {
          provide: SCAN_PLUGINS,
          useValue: {
            camera: camera as unknown as ScanPlugins['camera'],
            clipboard: { read: () => Promise.resolve({ value: '', type: '' }) },
          },
        },
        { provide: NFC_PORT, useValue: nfc },
        {
          provide: Platform,
          useValue: { is: (name: string) => name === platform, resume },
        },
        { provide: ModalController, useValue: { dismiss } },
        { provide: Announcer, useValue: { announce } },
        { provide: HapticService, useValue: { success } },
        { provide: TabletLayoutService, useValue: { tablet: signal(false) } },
        {
          provide: UILog,
          useValue: {
            log: () => undefined,
            warn: () => undefined,
            error: () => undefined,
          },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  afterEach(() => {
    fixture?.destroy();
    document.documentElement.classList.remove(SCAN_OPEN_CLASS);
    document.documentElement.style.fontSize = '';
  });

  /** Lets the start of camera and NFC run through. */
  async function settle(): Promise<void> {
    for (let i = 0; i < 10; i++) {
      await Promise.resolve();
    }
    await fixture.whenStable();
  }

  async function open(aiImport = false): Promise<BeanScanComponent> {
    fixture = TestBed.createComponent(BeanScanComponent);
    fixture.componentRef.setInput('aiImport', aiImport);
    fixture.autoDetectChanges();
    await settle();
    return fixture.componentInstance;
  }

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  /** Text as shown: lines of the NFC row apart. */
  function text(selector: string): string {
    return (element().querySelector<HTMLElement>(selector)?.innerText ?? '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function button(name: string): HTMLElement | undefined {
    // Ionic moves the name of ion-button to the button in its shadow root.
    return [...element().querySelectorAll<HTMLElement>('ion-button')].find(
      (candidate) =>
        candidate.textContent.trim() === name ||
        (candidate.getAttribute('aria-label') ??
          candidate.shadowRoot
            ?.querySelector('button')
            ?.getAttribute('aria-label')) === name,
    );
  }

  function said(): readonly unknown[][] {
    return announce.calls.allArgs();
  }

  describe('on Android with NFC on', () => {
    it('reads QR codes with the back camera behind the page and NFC along with it', async () => {
      await open();

      expect(camera.start).toHaveBeenCalledOnceWith({
        position: 'rear',
        toBack: true,
        disableAudio: true,
        barcodeScanner: { formats: ['qr_code'], detectionInterval: 300 },
      });
      expect(
        document.documentElement.classList.contains(SCAN_OPEN_CLASS),
      ).toBeTrue();
      expect(nfc.reading).toBeTrue();
      expect(text('h1, [role="heading"]')).toBe('Scan pack');
      expect(text('.nfc-text')).toBe(
        'NFC: hold your phone to the tin Ready, reading along',
      );
      expect(button('Read NFC')).toBeUndefined();
      expect(text('.aim')).toBe('Point the camera at the QR code on the pack.');
      expect(said()).toContain([
        'Camera starting. Hold the pack about 20 centimetres in front of the phone.',
        'polite',
      ]);
    });

    it('closes with a recognised QR code and ends camera, NFC and the transparency', async () => {
      await open();

      camera.emit('barcodeScanned', {
        barcodes: [{ value: ROASTER_LINK, format: 'qr_code' }],
      });
      await settle();

      expect(success).toHaveBeenCalledTimes(1);
      expect(said()).toContain(['Code found.', 'assertive']);
      expect(dismiss).toHaveBeenCalledOnceWith(
        { kind: 'scanned', link: ROASTER_LINK },
        undefined,
        BeanScanComponent.COMPONENT_ID,
      );
      expect(camera.stop).toHaveBeenCalledTimes(1);
      expect(camera.removed.sort()).toEqual([
        'barcodeScanError',
        'barcodeScanned',
      ]);
      expect(nfc.reading).toBeFalse();
      expect(
        document.documentElement.classList.contains(SCAN_OPEN_CLASS),
      ).toBeFalse();
    });

    it('takes one code only', async () => {
      await open();
      const code = { barcodes: [{ value: ROASTER_LINK, format: 'qr_code' }] };

      camera.emit('barcodeScanned', code);
      camera.emit('barcodeScanned', code);
      await settle();

      expect(dismiss).toHaveBeenCalledTimes(1);
    });

    it('closes with the link of a tag of the app', async () => {
      await open();

      nfc.present({ ndefMessage: [uriRecord(TAG_LINK)] });
      await settle();

      expect(dismiss).toHaveBeenCalledOnceWith(
        { kind: 'tag', link: TAG_LINK },
        undefined,
        BeanScanComponent.COMPONENT_ID,
      );
    });

    it('shows and says a foreign tag and keeps reading', async () => {
      await open();

      nfc.present({ ndefMessage: [uriRecord('https://example.com')] });
      await settle();

      expect(text('.nfc-text')).toBe('Not a BeanConqueror tag');
      expect(element().querySelector('.nfc.warn')).not.toBeNull();
      expect(said()).toContain(['Not a BeanConqueror tag', 'assertive']);
      expect(nfc.reading).toBeTrue();
      expect(dismiss).not.toHaveBeenCalled();
    });

    it('asks to hold the phone still when a tag left too early', async () => {
      await open();

      nfc.present({ techTypes: ['android.nfc.tech.Ndef'] });
      await settle();

      expect(text('.nfc-text')).toBe(
        'Not read. Hold your phone still on the tag for 1–2 seconds.',
      );
    });

    it('lights the pack', async () => {
      await open();
      const light = button('Turn on light');

      light.click();
      await settle();

      expect(camera.setFlashMode).toHaveBeenCalledOnceWith({
        flashMode: 'torch',
      });
      expect(light.getAttribute('aria-pressed')).toBe('true');
    });

    it('closes without a result and ends the camera', async () => {
      await open();

      button('Close').click();
      await settle();

      expect(dismiss).toHaveBeenCalledOnceWith(
        undefined,
        undefined,
        BeanScanComponent.COMPONENT_ID,
      );
      expect(camera.stop).toHaveBeenCalledTimes(1);
    });

    it('ends the camera when the page goes another way, e.g. the back gesture', async () => {
      await open();

      fixture.destroy();
      await settle();

      expect(camera.stop).toHaveBeenCalledTimes(1);
      expect(nfc.reading).toBeFalse();
      expect(
        document.documentElement.classList.contains(SCAN_OPEN_CLASS),
      ).toBeFalse();
    });
  });

  describe('NFC switched off', () => {
    beforeEach(() => {
      nfc.current = 'off';
    });

    it('offers the settings and reads once NFC is on again', async () => {
      await open();
      expect(text('.nfc-text')).toBe('NFC is off');
      expect(nfc.reading).toBeFalse();

      button('Open settings').click();
      await settle();
      expect(nfc.settingsOpened).toBe(1);

      nfc.switchState('on');
      await settle();
      expect(text('.nfc-text')).toBe(
        'NFC: hold your phone to the tin Ready, reading along',
      );
      expect(nfc.reading).toBeTrue();
      expect(said()).toContain(['NFC: hold your phone to the tin', 'polite']);

      nfc.switchState('off');
      await settle();
      expect(nfc.reading).toBeFalse();
    });
  });

  describe('on the iPhone', () => {
    beforeEach(() => {
      platform = 'ios';
    });

    it('reads a tag in the system sheet while the camera pauses', async () => {
      await open();
      expect(nfc.reading).toBeFalse();
      expect(text('.nfc-text')).toBe('NFC: hold your phone to the tin');

      button('Read NFC').click();
      await settle();

      expect(camera.stopBarcodeScanner).toHaveBeenCalledTimes(1);
      expect(nfc.prompts).toEqual([
        'Hold the top of your iPhone near the tag.',
      ]);
      expect(text('.nfc-text')).toBe('Reading the tag …');
      expect(button('Read NFC')).toBeUndefined();

      nfc.present({ ndefMessage: [uriRecord(TAG_LINK)] });
      await settle();
      expect(dismiss).toHaveBeenCalledOnceWith(
        { kind: 'tag', link: TAG_LINK },
        undefined,
        BeanScanComponent.COMPONENT_ID,
      );
    });

    it('goes back to the camera when the sheet is cancelled', async () => {
      await open();
      button('Read NFC').click();
      await settle();

      nfc.end('cancelled');
      await settle();

      expect(text('.nfc-text')).toBe('NFC: hold your phone to the tin');
      expect(camera.startBarcodeScanner).toHaveBeenCalledTimes(1);
    });

    it('tells when the sheet could not read the tag', async () => {
      await open();
      button('Read NFC').click();
      await settle();

      nfc.end('failed');
      await settle();

      expect(text('.nfc-text')).toBe(
        'Not read. Hold your phone still on the tag for 1–2 seconds.',
      );
      expect(button('Read NFC')).toBeDefined();
    });

    it('closes the sheet after a foreign tag and reads codes again', async () => {
      await open();
      button('Read NFC').click();
      await settle();

      nfc.present({ ndefMessage: [] });
      await settle();

      expect(nfc.reading).toBeFalse();
      expect(text('.nfc-text')).toBe('Not a BeanConqueror tag');
      expect(camera.startBarcodeScanner).toHaveBeenCalledTimes(1);
    });

    it('stays on the camera when the sheet does not open', async () => {
      nfc.startError = 'NFC is not available on this device.';
      await open();

      button('Read NFC').click();
      await settle();

      expect(text('.nfc-text')).toBe('NFC: hold your phone to the tin');
      expect(camera.startBarcodeScanner).toHaveBeenCalledTimes(1);
    });
  });

  it('shows no NFC row on a device without NFC', async () => {
    nfc.current = 'none';
    await open();

    expect(element().querySelector('.nfc')).toBeNull();
    expect(button('Enter code')).toBeDefined();
  });

  describe('the camera', () => {
    it('asks for the camera the first time', async () => {
      camera.permission = 'prompt';
      camera.requestPermissions.and.resolveTo({ camera: 'granted' });

      await open();

      expect(camera.requestPermissions).toHaveBeenCalledOnceWith({
        disableAudio: true,
      });
      expect(camera.start).toHaveBeenCalledTimes(1);
    });

    it('keeps NFC and "Enter code" when the camera is not allowed, and leads to the settings', async () => {
      camera.permission = 'denied';
      await open();

      expect(camera.start).not.toHaveBeenCalled();
      expect(text('.blocked')).toContain('Camera not allowed.');
      expect(text('.nfc-text')).toContain('NFC: hold your phone to the tin');
      expect(button('Enter code')).toBeDefined();
      expect(said()).toContain(['Camera not allowed.', 'polite']);

      camera.requestPermissions.and.callFake(() => {
        camera.permission = 'granted';
        return Promise.resolve({ camera: 'granted' });
      });
      button('Open settings').click();
      await settle();

      expect(camera.requestPermissions).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({
          disableAudio: true,
          showSettingsAlert: true,
          openSettingsButtonTitle: 'Open settings',
        }),
      );
      expect(camera.start).toHaveBeenCalledTimes(1);
      expect(element().querySelector('.blocked')).toBeNull();
    });

    it('starts once allowed in the settings and back in the app', async () => {
      camera.permission = 'denied';
      await open();

      camera.permission = 'granted';
      resume.next();
      await settle();

      expect(camera.start).toHaveBeenCalledTimes(1);
    });

    it('says when the camera does not start', async () => {
      camera.start.and.rejectWith(new Error('Camera in use'));
      await open();

      expect(text('.blocked')).toBe('The camera does not start.');
      expect(button('Enter code')).toBeDefined();
    });

    it('stops a camera that started after the page closed', async () => {
      let started: () => void = () => undefined;
      camera.start.and.returnValue(
        new Promise<void>((resolve) => (started = resolve)),
      );
      await open();

      button('Close').click();
      await settle();
      started();
      await settle();

      expect(camera.stop).toHaveBeenCalledTimes(1);
      expect(camera.removed.sort()).toEqual([
        'barcodeScanError',
        'barcodeScanned',
      ]);
    });

    it('tells when the camera cannot read codes on this device', async () => {
      await open();

      for (let i = 0; i < 3; i++) {
        camera.emit('barcodeScanError', { message: 'Module unavailable' });
      }
      await settle();

      expect(text('.hint')).toBe(
        'The camera cannot read codes on this device. Enter the code instead.',
      );
    });

    it('offers no light where the camera has none', async () => {
      camera.getSupportedFlashModes.and.resolveTo({ result: ['off'] });
      await open();

      expect(button('Turn on light')).toBeUndefined();
    });
  });

  describe('after 10 s without a code', () => {
    beforeEach(() => jasmine.clock().install());
    afterEach(() => jasmine.clock().uninstall());

    it('says once what else helps', async () => {
      await open();

      jasmine.clock().tick(NO_CODE_HINT_MS);
      await settle();
      jasmine.clock().tick(NO_CODE_HINT_MS);
      await settle();

      const hint =
        'No code in view yet. Turn on the light, hold your phone to the tin or enter the code.';
      expect(text('.hint')).toBe(hint);
      expect(said().filter(([message]) => message === hint).length).toBe(1);
    });

    it('shows the short sentence instead of the finder at large text sizes', async () => {
      document.documentElement.style.fontSize = '200%';
      await open();
      expect(element().querySelector('.finder.small')).not.toBeNull();
      expect(element().querySelector('.aim.visually-hidden')).not.toBeNull();

      jasmine.clock().tick(NO_CODE_HINT_MS);
      await settle();

      expect(element().querySelector('.finder')).toBeNull();
      expect(text('.hint [aria-hidden="true"]')).toBe('No code in view yet.');
      expect(text('.hint .visually-hidden')).toContain('Turn on the light');
    });
  });

  describe('"Enter code"', () => {
    it('closes with the typed code', async () => {
      const ask = spyOn(BeanScanCodeSheetComponent, 'ask').and.resolveTo(
        ROASTER_LINK,
      );
      await open();

      button('Enter code').click();
      await settle();

      expect(ask).toHaveBeenCalledTimes(1);
      expect(camera.stopBarcodeScanner).toHaveBeenCalledTimes(1);
      expect(dismiss).toHaveBeenCalledOnceWith(
        { kind: 'typed', link: ROASTER_LINK },
        undefined,
        BeanScanComponent.COMPONENT_ID,
      );
    });

    it('goes back to the camera and NFC when the sheet closes', async () => {
      spyOn(BeanScanCodeSheetComponent, 'ask').and.resolveTo(undefined);
      await open();

      button('Enter code').click();
      await settle();

      expect(dismiss).not.toHaveBeenCalled();
      expect(camera.startBarcodeScanner).toHaveBeenCalledTimes(1);
      expect(nfc.reading).toBeTrue();
    });
  });

  describe('"AI-based import"', () => {
    it('shows only with a provider', async () => {
      await open(false);

      expect(button('AI-based Import')).toBeUndefined();
    });

    it('closes with the import chosen', async () => {
      const pick = spyOn(ActionsPopoverComponent, 'pick').and.resolveTo(
        'aiMulti',
      );
      await open(true);

      button('AI-based Import').click();
      await settle();

      expect(pick).toHaveBeenCalledTimes(1);
      expect(dismiss).toHaveBeenCalledOnceWith(
        { kind: 'aiMulti' },
        undefined,
        BeanScanComponent.COMPONENT_ID,
      );
    });

    it('goes back to the camera when nothing is chosen', async () => {
      spyOn(ActionsPopoverComponent, 'pick').and.resolveTo(undefined);
      await open(true);

      button('AI-based Import').click();
      await settle();

      expect(dismiss).not.toHaveBeenCalled();
      expect(camera.startBarcodeScanner).toHaveBeenCalledTimes(1);
    });
  });
});
