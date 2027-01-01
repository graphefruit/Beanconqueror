import {
  Component,
  provideZonelessChangeDetection,
  signal,
  ViewEncapsulation,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { Subject } from 'rxjs';

import de from '../../../../assets/i18n/de.json';
import en from '../../../../assets/i18n/en.json';
import { refreshTextScale } from '../../../../classes/angular/text-scale';
import type { ServerBean } from '../../../../models/bean/serverBean';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { HapticService } from '../../../../services/hapticService/haptic.service';
import { IntentHandlerService } from '../../../../services/intentHandler/intent-handler.service';
import { NFC_PORT } from '../../../../services/ports/nfc-port';
import type { BeanLoad } from '../../../../services/serverCommunication/server-communication.service';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { UIHelper } from '../../../../services/uiHelper';
import { UILog } from '../../../../services/uiLog';
import { BeanStore } from '../../../../stores/beans/bean.store';
import { FakeNfcPort } from '../../../../test-utils/fake-nfc-port';
import { AiImportFlow } from '../../ai-import/ai-import-flow';
import type { AiImportOutcome } from '../../ai-import/ai-import.page';
import { BeanScanCodeSheetComponent } from '../bean-scan-code-sheet.component';
import {
  BeanScanComponent,
  NO_CODE_HINT_MS,
  SCAN_OPEN_CLASS,
} from '../bean-scan.component';
import { SCAN_PLUGINS, ScanPlugins } from '../scan-plugins';

/** Brings the tokens and blocks of the app. */
@Component({
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
  ],
  template: '',
})
class AppStylesComponent {}

const TAG_LINK = 'https://beanconqueror.com/app/nfc/#3E95E1/START_BREW';
const ROASTER_LINK = 'https://beanconqueror.com/?qr=e7ada0a6';
const UNKNOWN_BEAN_CODE = 'beanconqueror://int/bean/NOPE01/START_BREW';
const ROASTER_BEAN = { name: 'Gesha', error: null } as unknown as ServerBean;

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
  let loadRoasterBean: jasmine.Spy<(id: string | null) => Promise<BeanLoad>>;
  let openExternalWebpage: jasmine.Spy;
  let runAiImport: jasmine.Spy<() => Promise<AiImportOutcome | undefined>>;
  let discardAiImport: jasmine.Spy;
  let fixture: ComponentFixture<BeanScanComponent>;

  beforeEach(() => {
    camera = fakeCamera();
    nfc = new FakeNfcPort();
    platform = 'android';
    resume = new Subject<void>();
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    announce = jasmine.createSpy('announce').and.returnValue(true);
    success = jasmine.createSpy('success').and.resolveTo();
    loadRoasterBean = jasmine
      .createSpy('loadRoasterBean')
      .and.resolveTo({ ok: true, bean: ROASTER_BEAN });
    openExternalWebpage = jasmine.createSpy('openExternalWebpage');
    runAiImport = jasmine.createSpy('run').and.resolveTo(undefined);
    discardAiImport = jasmine.createSpy('discard').and.resolveTo();
    TestBed.configureTestingModule({
      imports: [BeanScanComponent],
      providers: [
        provideTranslateService(),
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
        {
          provide: IntentHandlerService,
          useValue: { loadRoasterBean },
        },
        { provide: UIHelper, useValue: { openExternalWebpage } },
        {
          provide: AiImportFlow,
          useValue: { run: runAiImport, discard: discardAiImport },
        },
        { provide: TabletLayoutService, useValue: { tablet: signal(false) } },
        {
          provide: BeanStore,
          useValue: {
            entries: signal([
              { name: 'Kiambu AA', internal_share_code: '3E95E1' },
            ]),
          },
        },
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
    // The text size is measured once for the app: other specs read it after.
    refreshTextScale(document);
  });

  /** Lets the start of camera and NFC run through. */
  async function settle(): Promise<void> {
    for (let i = 0; i < 30; i++) {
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
        candidate.textContent.replace(/\s+/g, ' ').trim() === name ||
        (candidate.getAttribute('aria-label') ??
          candidate.shadowRoot
            ?.querySelector('button')
            ?.getAttribute('aria-label')) === name,
    );
  }

  function said(): readonly unknown[][] {
    return announce.calls.allArgs();
  }

  /** Focuses an ion-button as a tap or a screen reader would. */
  function focus(host: HTMLElement): void {
    (host.shadowRoot?.querySelector('button') ?? host).focus();
  }

  /** Resolves later, when the test says so. */
  function later<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
    let resolve: (value: T) => void = () => undefined;
    const promise = new Promise<T>((done) => (resolve = done));
    return { promise, resolve };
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
        'NFC: hold your phone to the tin. Ready, reading along',
      );
      expect(button('Read NFC')).toBeUndefined();
      // Read as one text, the two lines stay two sentences.
      expect(
        element().querySelector('.nfc-text')?.textContent.replace(/\s+/g, ' '),
      ).toBe('NFC: hold your phone to the tin. Ready, reading along');
      expect(text('.aim')).toBe('Point the camera at the QR code on the pack.');
      expect(said()).toContain([
        'Camera starting. Hold the pack about 20 centimetres in front of the phone, back facing you.',
        'polite',
      ]);
    });

    it('closes with a recognised QR code, its roaster data loaded, and ends camera, NFC and the transparency', async () => {
      await open();

      camera.emit('barcodeScanned', {
        barcodes: [{ value: ROASTER_LINK, format: 'qr_code' }],
      });
      await settle();

      expect(success).toHaveBeenCalledTimes(1);
      expect(said()).toContain([
        'Code found. Loading roaster data.',
        'assertive',
      ]);
      expect(loadRoasterBean).toHaveBeenCalledOnceWith('e7ada0a6');
      expect(dismiss).toHaveBeenCalledOnceWith(
        { kind: 'scanned', link: ROASTER_LINK, bean: ROASTER_BEAN },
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

    it('closes with the link of a tag of the app and names its bean', async () => {
      await open();

      nfc.present({ ndefMessage: [uriRecord(TAG_LINK)] });
      await settle();

      expect(said()).toContain(['Code found: Kiambu AA', 'assertive']);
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

      expect(text('.nfc-text')).toBe('Not an NFC tag of BeanConqueror');
      expect(element().querySelector('.nfc.warn')).not.toBeNull();
      expect(said()).toContain([
        'Not an NFC tag of BeanConqueror',
        'assertive',
      ]);
      expect(nfc.reading).toBeTrue();
      expect(dismiss).not.toHaveBeenCalled();
    });

    it('asks to hold the phone still when a tag left too early', async () => {
      await open();

      nfc.present({ techTypes: ['android.nfc.tech.Ndef'] });
      await settle();

      expect(text('.nfc-text')).toBe(
        'NFC tag not read. Hold your phone still on it for 1–2 seconds.',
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

    it('starts the camera without waiting for NFC', async () => {
      const state = later<'on'>();
      spyOn(nfc, 'state').and.returnValue(state.promise);
      await open();

      expect(camera.start).toHaveBeenCalledTimes(1);

      state.resolve('on');
      await settle();
      expect(nfc.reading).toBeTrue();
    });

    it('reads once and says nothing when the plugin replays the NFC state on opening', async () => {
      const watch = nfc.onStateChange.bind(nfc);
      spyOn(nfc, 'onStateChange').and.callFake((listener) => {
        const stop = watch(listener);
        // Capacitor hands a retained event to the first listener at once.
        void Promise.resolve().then(() => listener('on'));
        return stop;
      });
      const read = spyOn(nfc, 'read').and.callThrough();
      await open();

      expect(read).toHaveBeenCalledTimes(1);
      expect(said()).not.toContain([
        'NFC: hold your phone to the tin',
        'polite',
      ]);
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

      button('Open settings, NFC').click();
      await settle();
      expect(nfc.settingsOpened).toBe(1);

      nfc.switchState('on');
      await settle();
      expect(text('.nfc-text')).toBe(
        'NFC: hold your phone to the tin. Ready, reading along',
      );
      expect(nfc.reading).toBeTrue();
      expect(said()).toContain(['NFC: hold your phone to the tin', 'polite']);

      nfc.switchState('off');
      await settle();
      expect(nfc.reading).toBeFalse();
    });

    it('moves focus to the row once NFC is on and its button is gone', async () => {
      await open();
      focus(button('Open settings, NFC'));
      button('Open settings, NFC').click();
      await settle();

      nfc.switchState('on');
      await settle();

      expect(document.activeElement).toBe(element().querySelector('.nfc-text'));
    });

    it('tells the two "Open settings" apart in their names', async () => {
      camera.permission = 'denied';
      await open();

      // The text stays as shown; the name on the button in Ionic's shadow root
      // begins with it and says the part. Hidden text in the slot gave Chromium
      // "Open settings , NFC".
      const names = [...element().querySelectorAll<HTMLElement>('ion-button')]
        .filter((candidate) => candidate.textContent.trim() === 'Open settings')
        .map((candidate) =>
          candidate.shadowRoot
            ?.querySelector('button')
            ?.getAttribute('aria-label'),
        );
      expect(names).toEqual(['Open settings, camera', 'Open settings, NFC']);
      expect(element().querySelector('[aria-describedby]')).toBeNull();
    });

    it('does not read while "Enter code" is open, only after', async () => {
      const asked = later<string | undefined>();
      spyOn(BeanScanCodeSheetComponent, 'ask').and.returnValue(asked.promise);
      await open();
      button('Enter code').click();
      await settle();

      nfc.switchState('on');
      await settle();
      expect(nfc.reading).toBeFalse();

      asked.resolve(undefined);
      await settle();
      expect(nfc.reading).toBeTrue();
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
      expect(text('.nfc-text')).toBe('Reading the NFC tag …');
      expect(
        element().querySelector('.nfc app-busy-mark[data-size="text"]'),
      ).not.toBeNull();
      // The camera does nothing meanwhile.
      expect(element().querySelector('.finder app-busy-mark')).toBeNull();
      expect(text('.aim')).toBe('Camera paused while NFC is reading.');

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

    it('hides "Read NFC" while the sheet reads and gives it focus after', async () => {
      await open();
      const read = button('Read NFC');
      focus(read);
      read.click();
      await settle();
      expect(button('Read NFC')).toBeUndefined();

      nfc.end('cancelled');
      await settle();

      expect(document.activeElement).toBe(button('Read NFC'));
    });

    it('gives focus back to "Read NFC" after a foreign tag', async () => {
      await open();
      button('Read NFC').click();
      await settle();
      (document.activeElement as HTMLElement | null)?.blur();

      nfc.present({ ndefMessage: [] });
      await settle();

      expect(document.activeElement).toBe(button('Read NFC'));
    });

    it('tells when the sheet could not read the tag', async () => {
      await open();
      button('Read NFC').click();
      await settle();

      nfc.end('failed');
      await settle();

      expect(text('.nfc-text')).toBe(
        'NFC tag not read. Hold your phone still on it for 1–2 seconds.',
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
      expect(text('.nfc-text')).toBe('Not an NFC tag of BeanConqueror');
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

    it('gives focus back to "Read NFC" when the sheet fails to open late', async () => {
      await open();
      const started = later<{ ok: false; error: string }>();
      spyOn(nfc, 'read').and.returnValue(started.promise);
      const read = button('Read NFC');
      focus(read);
      read.click();
      await settle();
      expect(button('Read NFC')).toBeUndefined();

      started.resolve({ ok: false, error: 'busy' });
      await settle();

      expect(document.activeElement).toBe(button('Read NFC'));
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
      button('Open settings, camera').click();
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

    it('starts the camera once when the answer and the return to the app come together', async () => {
      camera.permission = 'denied';
      await open();
      camera.requestPermissions.and.callFake(() => {
        camera.permission = 'granted';
        // Android resumes the app when its permission dialog closes.
        resume.next();
        return Promise.resolve({ camera: 'granted' });
      });

      button('Open settings, camera').click();
      await settle();

      expect(camera.start).toHaveBeenCalledTimes(1);
    });

    it('moves focus to the title once the camera is allowed', async () => {
      camera.permission = 'denied';
      await open();
      camera.requestPermissions.and.callFake(() => {
        camera.permission = 'granted';
        return Promise.resolve({ camera: 'granted' });
      });
      focus(button('Open settings, camera'));

      button('Open settings, camera').click();
      await settle();

      expect(document.activeElement).toBe(
        element().querySelector('#bean-scan-title'),
      );
    });

    it('stops a camera whose start failed when the page closes', async () => {
      camera.start.and.rejectWith(new Error('Camera is already running'));
      await open();

      button('Close').click();
      await settle();

      expect(camera.stop).toHaveBeenCalledTimes(1);
    });

    it('stops the camera for good, so a stop the plugin defers does not block the next start', async () => {
      camera.start.and.rejectWith(new Error('Camera start failed'));
      await open();

      button('Close').click();
      await settle();

      expect(camera.stop).toHaveBeenCalledOnceWith({ force: true });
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

    describe('reading errors', () => {
      beforeEach(() => {
        jasmine.clock().install();
        jasmine.clock().mockDate(new Date(2026, 11, 7));
      });
      afterEach(() => jasmine.clock().uninstall());

      function errorsFor(ms: number): void {
        for (let at = 0; at <= ms; at += 300) {
          camera.emit('barcodeScanError', { message: 'Module unavailable' });
          jasmine.clock().tick(300);
        }
      }

      it('tells when the camera cannot read codes on this device, in place of the finder', async () => {
        await open();
        const guide = element().querySelector('.aim');

        errorsFor(6_000);
        await settle();

        expect(text('.hint')).toBe(
          'The camera cannot read codes on this device. Enter the code instead.',
        );
        expect(element().querySelector('.hint')).toBe(guide);
        expect(element().querySelector('.finder')).toBeNull();
      });

      it('lets a short burst of errors pass', async () => {
        await open();

        errorsFor(900);
        await settle();

        expect(element().querySelector('.hint')).toBeNull();
        expect(element().querySelector('.finder')).not.toBeNull();
      });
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
      expect(element().querySelector('.hint')).toBe(
        element().querySelector('.aim'),
      );
      expect(said().filter(([message]) => message === hint).length).toBe(1);
    });

    it('shows the short sentence instead of the finder at large text sizes', async () => {
      document.documentElement.style.fontSize = '200%';
      await open();
      expect(element().querySelector('.finder.small')).not.toBeNull();
      expect(element().querySelector('.aim.visually-hidden')).not.toBeNull();
      const guide = element().querySelector('.aim');

      jasmine.clock().tick(NO_CODE_HINT_MS);
      await settle();

      expect(element().querySelector('.finder')).toBeNull();
      expect(text('.hint [aria-hidden="true"]')).toBe('No code in view yet.');
      expect(text('.hint .visually-hidden')).toContain('Turn on the light');
      expect(element().querySelector('.hint')).toBe(guide);
    });

    it('waits while the iPhone reads NFC in its sheet', async () => {
      platform = 'ios';
      await open();
      button('Read NFC').click();
      await settle();

      jasmine.clock().tick(NO_CODE_HINT_MS);
      await settle();
      expect(element().querySelector('.hint')).toBeNull();

      nfc.end('cancelled');
      await settle();
      jasmine.clock().tick(NO_CODE_HINT_MS);
      await settle();
      expect(element().querySelector('.hint')).not.toBeNull();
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
      expect(camera.stopBarcodeScanner).toHaveBeenCalled();
      expect(dismiss).toHaveBeenCalledOnceWith(
        { kind: 'typed', link: ROASTER_LINK, bean: ROASTER_BEAN },
        undefined,
        BeanScanComponent.COMPONENT_ID,
      );
    });

    it('takes no code from the camera while the sheet is open, and the typed one after', async () => {
      const asked = later<string | undefined>();
      spyOn(BeanScanCodeSheetComponent, 'ask').and.returnValue(asked.promise);
      await open();
      button('Enter code').click();
      await settle();

      camera.emit('barcodeScanned', {
        barcodes: [{ value: TAG_LINK, format: 'qr_code' }],
      });
      await settle();
      expect(dismiss).not.toHaveBeenCalled();

      asked.resolve(ROASTER_LINK);
      await settle();
      expect(dismiss).toHaveBeenCalledOnceWith(
        { kind: 'typed', link: ROASTER_LINK, bean: ROASTER_BEAN },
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

  describe('loading the roaster data', () => {
    /** As it is seen: of the element and all that it lies in. */
    function opacityOf(shown: Element | null): number {
      let opacity = 1;
      for (let at = shown; at; at = at.parentElement) {
        opacity *= Number(getComputedStyle(at).opacity);
      }
      return opacity;
    }

    function scan(value: string): void {
      camera.emit('barcodeScanned', {
        barcodes: [{ value, format: 'qr_code' }],
      });
    }

    it('stays open while it loads, with the camera paused and "Cancel" focused', async () => {
      const loaded = later<BeanLoad>();
      loadRoasterBean.and.returnValue(loaded.promise);
      await open();

      scan(ROASTER_LINK);
      await settle();

      expect(dismiss).not.toHaveBeenCalled();
      expect(text('[role="heading"]')).toBe('Loading');
      expect(text('.aim')).toBe('Code found. Loading roaster data …');
      expect(element().querySelector('.nfc')).toBeNull();
      expect(button('Turn on light')).toBeUndefined();
      expect(button('Cancel loading')).toBeDefined();
      expect(nfc.reading).toBeFalse();
      expect(camera.stopBarcodeScanner).toHaveBeenCalledTimes(1);
      expect(document.activeElement).toBe(button('Cancel'));
      const mark = element().querySelector(
        '.finder app-busy-mark[data-size="large"]',
      );
      expect(mark).not.toBeNull();
      // Only the corners of the finder are dimmed, not the bean in it.
      expect(opacityOf(mark)).toBe(1);
      expect(opacityOf(element().querySelector('.finder > i'))).toBeLessThan(1);

      loaded.resolve({ ok: true, bean: ROASTER_BEAN });
      await settle();
      expect(dismiss).toHaveBeenCalledOnceWith(
        { kind: 'scanned', link: ROASTER_LINK, bean: ROASTER_BEAN },
        undefined,
        BeanScanComponent.COMPONENT_ID,
      );
    });

    it('puts the title in the middle as soon as the camera rests, where it may wrap', async () => {
      const loaded = later<BeanLoad>();
      loadRoasterBean.and.returnValue(loaded.promise);
      await open();
      const centred = () =>
        element()
          .querySelector('#bean-scan-title')
          ?.closest('.bq-form-title')
          ?.classList.contains('centred');
      expect(centred()).toBeFalse();

      scan(ROASTER_LINK);
      await settle();
      expect(centred()).toBeTrue();

      loaded.resolve({ ok: false, reason: 'offline' });
      await settle();
      expect(text('[role="heading"]')).toBe('No connection');
      expect(centred()).toBeTrue();
    });

    it('drops the answer once loading was cancelled', async () => {
      const loaded = later<BeanLoad>();
      loadRoasterBean.and.returnValue(loaded.promise);
      await open();
      scan(ROASTER_LINK);
      await settle();

      button('Cancel').click();
      await settle();
      loaded.resolve({ ok: true, bean: ROASTER_BEAN });
      await settle();

      expect(dismiss).toHaveBeenCalledOnceWith(
        undefined,
        undefined,
        BeanScanComponent.COMPONENT_ID,
      );
    });

    it('offers to try again without a connection, and "Later" closes', async () => {
      loadRoasterBean.and.resolveTo({ ok: false, reason: 'offline' });
      await open();
      scan(ROASTER_LINK);
      await settle();

      expect(dismiss).not.toHaveBeenCalled();
      expect(text('[role="heading"]')).toBe('No connection');
      expect(document.activeElement?.id).toBe('bean-scan-title');
      expect(element().querySelector('.nfc')).toBeNull();
      const card = element().querySelector('.bq-card');
      expect(card?.querySelector('.picture ion-icon')).not.toBeNull();
      expect(
        [...(card?.querySelectorAll('ion-button') ?? [])].map((key) => [
          key.textContent?.trim(),
          key.classList.contains('bq-primary') ? 'main' : 'second',
        ]),
      ).toEqual([
        ['Try again', 'main'],
        ['Later', 'second'],
      ]);

      loadRoasterBean.and.resolveTo({ ok: true, bean: ROASTER_BEAN });
      button('Try again').click();
      await settle();
      expect(loadRoasterBean).toHaveBeenCalledTimes(2);
      expect(dismiss).toHaveBeenCalledOnceWith(
        { kind: 'scanned', link: ROASTER_LINK, bean: ROASTER_BEAN },
        undefined,
        BeanScanComponent.COMPONENT_ID,
      );
    });

    it('closes with "Later" when there is no connection', async () => {
      loadRoasterBean.and.resolveTo({ ok: false, reason: 'offline' });
      await open();
      scan(ROASTER_LINK);
      await settle();

      button('Later').click();
      await settle();

      expect(dismiss).toHaveBeenCalledOnceWith(
        undefined,
        undefined,
        BeanScanComponent.COMPONENT_ID,
      );
    });

    it('offers to try again or add by hand when the server fails', async () => {
      loadRoasterBean.and.resolveTo({ ok: false, reason: 'failed' });
      await open();
      scan(ROASTER_LINK);
      await settle();

      expect(dismiss).not.toHaveBeenCalled();
      expect(text('[role="heading"]')).toBe('Could not load');
      expect(document.activeElement?.id).toBe('bean-scan-title');

      loadRoasterBean.and.resolveTo({ ok: true, bean: ROASTER_BEAN });
      button('Try again').click();
      await settle();
      expect(dismiss).toHaveBeenCalledOnceWith(
        { kind: 'scanned', link: ROASTER_LINK, bean: ROASTER_BEAN },
        undefined,
        BeanScanComponent.COMPONENT_ID,
      );
    });

    it('tells when the roaster has not approved the bean yet', async () => {
      loadRoasterBean.and.resolveTo({ ok: false, reason: 'notApproved' });
      await open();
      scan(ROASTER_LINK);
      await settle();

      expect(dismiss).not.toHaveBeenCalled();
      expect(text('[role="heading"]')).toBe('Not approved yet');
      button('Add by hand').click();
      await settle();
      expect(dismiss).toHaveBeenCalledOnceWith(
        { kind: 'manual' },
        undefined,
        BeanScanComponent.COMPONENT_ID,
      );
    });

    it('switches the light off while it loads', async () => {
      loadRoasterBean.and.returnValue(later<BeanLoad>().promise);
      await open();
      button('Turn on light').click();
      await settle();

      scan(ROASTER_LINK);
      await settle();

      expect(camera.setFlashMode.calls.mostRecent().args).toEqual([
        { flashMode: 'off' },
      ]);
    });
  });

  describe('a code that loads no bean', () => {
    function scan(value: string): void {
      camera.emit('barcodeScanned', {
        barcodes: [{ value, format: 'qr_code' }],
      });
    }

    for (const size of ['100%', '130%', '200%']) {
      it(`shows the title of a foreign code whole on a narrow phone at ${size}`, async () => {
        document.documentElement.style.fontSize = size;
        refreshTextScale(document);
        const translate = TestBed.inject(TranslateService);
        translate.setTranslation('de', de);
        translate.use('de');
        TestBed.createComponent(AppStylesComponent);
        await open();
        await document.fonts.load('600 1rem Inter');
        // 320 without the key to close, which takes its 58 only with the styles of Ionic.
        element().style.cssText =
          'display: block; width: 262px; font-family: Inter';

        scan('https://roaster.example/shop');
        await settle();

        const title = element().querySelector<HTMLElement>('#bean-scan-title');
        expect(title.textContent).toBe(de.SCAN_UNKNOWN_TITLE);
        expect(title.scrollHeight).toBeLessThanOrEqual(title.clientHeight);
        expect(title.scrollWidth).toBeLessThanOrEqual(title.clientWidth);
      });
    }

    it('shows what a foreign code holds and the ways on', async () => {
      await open();

      scan('https://roaster.example/shop');
      await settle();

      expect(dismiss).not.toHaveBeenCalled();
      expect(success).not.toHaveBeenCalled();
      expect(text('[role="heading"]')).toBe('Not a BeanConqueror code');
      expect(text('.problem p')).toBe(
        'The code contains a link: roaster.example/shop. No bean can be loaded from it.',
      );
      expect(document.activeElement?.id).toBe('bean-scan-title');
      expect(camera.stopBarcodeScanner).toHaveBeenCalledTimes(1);
      expect(nfc.reading).toBeFalse();

      button('Open link').click();
      expect(openExternalWebpage).toHaveBeenCalledOnceWith(
        'https://roaster.example/shop',
      );

      button('Scan again').click();
      await settle();
      expect(text('[role="heading"]')).toBe('Scan pack');
      expect(camera.startBarcodeScanner).toHaveBeenCalledTimes(1);
      expect(nfc.reading).toBeTrue();
      expect(document.activeElement?.id).toBe('bean-scan-title');
    });

    it('on the iPhone ends the NFC sheet when a tag leads to a problem', async () => {
      platform = 'ios';
      await open();
      button('Read NFC').click();
      await settle();
      expect(nfc.reading).toBeTrue();

      nfc.present({
        ndefMessage: [
          uriRecord('https://beanconqueror.com/app/nfc/#NOPE01/START_BREW'),
        ],
      });
      await settle();

      expect(dismiss).not.toHaveBeenCalled();
      expect(element().querySelector('.problem')).not.toBeNull();
      // The system sheet "Ready to scan" closes with the reading.
      expect(nfc.reading).toBeFalse();
    });

    it('calls a shop page a foreign code, also with "int/" in its path', async () => {
      await open();
      button('Turn on light').click();
      await settle();

      scan('https://roaster.example/print/flyer');
      await settle();

      expect(text('[role="heading"]')).toBe('Not a BeanConqueror code');
      expect(button('Open link')).toBeDefined();
      expect(camera.setFlashMode.calls.mostRecent().args).toEqual([
        { flashMode: 'off' },
      ]);
    });

    it('opens no link where the code holds none, and adds a bean by hand', async () => {
      await open();

      scan('hello');
      await settle();

      expect(button('Open link')).toBeUndefined();
      button('Add by hand').click();
      await settle();
      expect(dismiss).toHaveBeenCalledOnceWith(
        { kind: 'manual' },
        undefined,
        BeanScanComponent.COMPONENT_ID,
      );
    });

    it('tells when a tin code points to no bean on this device', async () => {
      await open();

      scan(UNKNOWN_BEAN_CODE);
      await settle();

      expect(dismiss).not.toHaveBeenCalled();
      expect(text('[role="heading"]')).toBe('Bean not found');
      // The problem follows the mode; only the camera stays dark.
      expect(element().classList).toContain('scan-problem');
      expect(text('.problem p')).toBe(
        'This tin code points to a bean that is no longer on this device.',
      );
      button('Close').click();
      await settle();
      expect(dismiss).toHaveBeenCalledOnceWith(
        undefined,
        undefined,
        BeanScanComponent.COMPONENT_ID,
      );
    });
  });

  describe('"AI import"', () => {
    const OUTCOME: AiImportOutcome = { kind: 'manual', photos: [] };

    /** What camera and NFC do while the import runs. */
    function whileImporting(): {
      stops: number;
      nfcReading: boolean;
      scanning: number;
    } {
      const seen = { stops: -1, nfcReading: true, scanning: -1 };
      runAiImport.and.callFake(() => {
        seen.stops = camera.stop.calls.count();
        seen.nfcReading = nfc.reading;
        seen.scanning = camera.startBarcodeScanner.calls.count();
        return Promise.resolve(undefined);
      });
      return seen;
    }

    it('shows only with a provider', async () => {
      await open(false);

      expect(button('AI import')).toBeUndefined();
    });

    it('opens the camera of the import at once, without a choice', async () => {
      runAiImport.and.resolveTo(OUTCOME);
      await open(true);

      button('AI import').click();
      await settle();

      expect(runAiImport).toHaveBeenCalledTimes(1);
      expect(dismiss).toHaveBeenCalledOnceWith(
        { kind: 'ai', outcome: OUTCOME },
        undefined,
        BeanScanComponent.COMPONENT_ID,
      );
    });

    it('on Android ends the camera and the NFC reader before the camera of the import', async () => {
      const seen = whileImporting();
      await open(true);
      expect(nfc.reading).toBeTrue();

      button('AI import').click();
      await settle();

      expect(seen.stops).toBe(1);
      expect(camera.stop).toHaveBeenCalledWith({ force: true });
      expect(seen.nfcReading).toBeFalse();
      expect(camera.stopBarcodeScanner).toHaveBeenCalled();
    });

    it('on the iPhone ends the reading of its sheet as well', async () => {
      platform = 'ios';
      const seen = whileImporting();
      await open(true);
      button('Read NFC').click();
      await settle();
      expect(nfc.reading).toBeTrue();

      // A screen reader can still reach the foot behind the system sheet.
      button('AI import').click();
      await settle();

      expect(seen.nfcReading).toBeFalse();
      expect(seen.stops).toBe(1);
      // The adapter ends the sheet without telling: the row is not left reading.
      expect(text('.nfc-text')).toBe('NFC: hold your phone to the tin');
      expect(button('Read NFC')).toBeDefined();
      expect(text('.aim')).toBe('Point the camera at the QR code on the pack.');
    });

    it('on the iPhone opens no NFC sheet while the import runs', async () => {
      platform = 'ios';
      let back: () => void = () => undefined;
      runAiImport.and.callFake(
        () =>
          new Promise((resolve) => {
            back = () => resolve(undefined);
          }),
      );
      await open(true);
      button('AI import').click();
      await settle();

      await (
        fixture.componentInstance as unknown as { readNfc(): Promise<void> }
      ).readNfc();

      expect(nfc.prompts).toEqual([]);
      back();
      await settle();
    });

    it('starts no import when the page is closed while the camera stops', async () => {
      const stopped = later<void>();
      camera.stop.and.returnValue(stopped.promise);
      await open(true);

      button('AI import').click();
      await settle();
      button('Close').click();
      stopped.resolve();
      await settle();

      expect(runAiImport).not.toHaveBeenCalled();
      expect(dismiss).toHaveBeenCalledOnceWith(
        undefined,
        undefined,
        BeanScanComponent.COMPONENT_ID,
      );
    });

    it('turns the light off first', async () => {
      await open(true);
      button('Turn on light').click();
      await settle();
      camera.setFlashMode.calls.reset();

      button('AI import').click();
      await settle();

      expect(camera.setFlashMode).toHaveBeenCalledWith({ flashMode: 'off' });
    });

    it('takes no code and no tag while the import runs', async () => {
      let read: () => void = () => undefined;
      runAiImport.and.callFake(
        () =>
          new Promise((resolve) => {
            read = () => resolve(undefined);
          }),
      );
      await open(true);

      button('AI import').click();
      await settle();
      camera.emit('barcodeScanned', {
        barcodes: [{ value: ROASTER_LINK, format: 'qr_code' }],
      });
      nfc.present({ ndefMessage: [uriRecord(TAG_LINK)] });
      nfc.switchState('off');
      nfc.switchState('on');
      resume.next();
      await settle();

      expect(dismiss).not.toHaveBeenCalled();
      expect(loadRoasterBean).not.toHaveBeenCalled();
      expect(nfc.reading).toBeFalse();
      expect(camera.start).toHaveBeenCalledTimes(1);
      read();
      await settle();
    });

    it('starts camera and NFC again when the import is cancelled, in the camera or on its page', async () => {
      await open(true);

      button('AI import').click();
      await settle();

      expect(dismiss).not.toHaveBeenCalled();
      expect(camera.start).toHaveBeenCalledTimes(2);
      expect(nfc.reading).toBeTrue();
      expect(
        document.documentElement.classList.contains(SCAN_OPEN_CLASS),
      ).toBeTrue();
      expect(text('.aim')).toBe('Point the camera at the QR code on the pack.');
    });

    it('starts the camera again after an import that failed to run', async () => {
      runAiImport.and.rejectWith(new Error('modal'));
      await open(true);

      button('AI import').click();
      await settle();

      expect(dismiss).not.toHaveBeenCalled();
      expect(camera.start).toHaveBeenCalledTimes(2);
    });

    it('does not start the camera again when the page was closed meanwhile', async () => {
      let back: () => void = () => undefined;
      runAiImport.and.callFake(
        () =>
          new Promise((resolve) => {
            back = () => resolve(undefined);
          }),
      );
      await open(true);
      button('AI import').click();
      await settle();

      fixture.destroy();
      back();
      await settle();

      expect(camera.start).toHaveBeenCalledTimes(1);
      expect(discardAiImport).not.toHaveBeenCalled();
    });

    it('deletes the photos of a result that comes after the page was closed', async () => {
      const outcome: AiImportOutcome = { kind: 'manual', photos: ['a.jpg'] };
      let back: () => void = () => undefined;
      runAiImport.and.callFake(
        () =>
          new Promise((resolve) => {
            back = () => resolve(outcome);
          }),
      );
      await open(true);
      button('AI import').click();
      await settle();

      fixture.destroy();
      back();
      await settle();

      expect(discardAiImport).toHaveBeenCalledOnceWith(outcome);
      expect(dismiss).not.toHaveBeenCalled();
    });
  });
});
