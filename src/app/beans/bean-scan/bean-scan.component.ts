import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import {
  IonButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonTitle,
  IonToolbar,
  ModalController,
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  cameraOutline,
  closeOutline,
  flash,
  flashOutline,
} from 'ionicons/icons';

import type { PluginListenerHandle } from '@capacitor/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import {
  ActionsPopoverComponent,
  popoverAction,
} from '../../../components/actions-popover/actions-popover.component';
import { Announcer } from '../../../services/a11y/announcer.service';
import { HapticService } from '../../../services/hapticService/haptic.service';
import { NFC_PORT, NfcState, NfcTag } from '../../../services/ports/nfc-port';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UILog } from '../../../services/uiLog';
import {
  NfcPlatform,
  NfcReaderEvent,
  nfcRow,
  noCodeHint,
  tagOutcome,
} from '../../../stores/beans/bean-scan-rules';
import { BeanScanCodeSheetComponent } from './bean-scan-code-sheet.component';
import { SCAN_PLUGINS } from './scan-plugins';

/** What "Scan pack" ended with; the caller carries it on as before. */
export type BeanScanResult =
  | { readonly kind: 'scanned' | 'typed' | 'tag'; readonly link: string }
  | { readonly kind: 'ai' | 'aiMulti' };

/** The camera behind the page: starting, showing, refused or failed. */
type CameraState = 'starting' | 'running' | 'denied' | 'failed';

/** Class on the document element while the camera shows through the page. */
export const SCAN_OPEN_CLASS = 'bq-scan-open';
/** The polite hint comes after this long without a code. */
export const NO_CODE_HINT_MS = 10_000;
/** Barcode errors in a row after which the camera counts as unable to read codes. */
const READ_ERRORS_TO_GIVE_UP = 3;
/** From this root font size (150 %) the finder shrinks and long sentences stay for the screen reader. */
const LARGE_TEXT_PX = 24;

/**
 * "Scan pack" (K12): the camera reads QR codes at once; below it the NFC row
 * (Android reads along, the iPhone with "Read NFC", none without NFC) and
 * "Enter code". The page stays dark like the system camera. It closes with
 * what was recognised; Close only closes.
 */
@Component({
  selector: 'app-bean-scan',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonButton,
    IonIcon,
    IonTitle,
    IonContent,
    IonFooter,
  ],
  templateUrl: './bean-scan.component.html',
  styleUrl: './bean-scan.component.scss',
})
export class BeanScanComponent {
  private readonly plugins = inject(SCAN_PLUGINS);
  private readonly nfc = inject(NFC_PORT);
  private readonly platform = inject(Platform);
  private readonly modalController = inject(ModalController);
  private readonly announcer = inject(Announcer);
  private readonly translate = inject(TranslateService);
  private readonly haptics = inject(HapticService);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly uiLog = inject(UILog);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);

  public static readonly COMPONENT_ID = 'bean-scan';

  /** Shows "AI-based import" beside "Enter code" (only with a provider). */
  public readonly aiImport = input(false);

  protected readonly nfcPlatform: NfcPlatform = this.platform.is('ios')
    ? 'ios'
    : 'android';
  protected readonly nfcState = signal<NfcState>('none');
  protected readonly nfcEvent = signal<NfcReaderEvent>('idle');
  protected readonly camera = signal<CameraState>('starting');
  /** The camera runs but cannot read codes, e.g. Android without Google Play services. */
  protected readonly cannotRead = signal(false);
  protected readonly torch = signal(false);
  protected readonly torchOn = signal(false);
  protected readonly noCode = signal(false);
  protected readonly large =
    Number.parseFloat(
      this.document.defaultView?.getComputedStyle(this.document.documentElement)
        .fontSize ?? '',
    ) >= LARGE_TEXT_PX;

  protected readonly row = computed(() =>
    nfcRow(this.nfcState(), this.nfcPlatform, this.nfcEvent()),
  );
  protected readonly hint = computed(() =>
    noCodeHint(this.nfcState(), this.nfcPlatform, this.torch()),
  );
  /** Large text with the hint: the hint replaces the finder, so nothing hides under the NFC row. */
  protected readonly finderShown = computed(
    () => !(this.large && this.noCode()),
  );

  private listeners: Promise<PluginListenerHandle>[] = [];
  private stopReading: (() => Promise<void>) | undefined;
  private noCodeTimer: ReturnType<typeof setTimeout> | undefined;
  private readErrors = 0;
  private sheetOpen = false;
  private finished = false;

  public constructor() {
    addIcons({ closeOutline, cameraOutline, flash, flashOutline });
    this.document.documentElement.classList.add(SCAN_OPEN_CLASS);
    this.destroyRef.onDestroy(() => void this.shutDown());
    const stopWatching = this.nfc.onStateChange((state) =>
      this.nfcSwitched(state),
    );
    this.destroyRef.onDestroy(stopWatching);
    // Back from the system settings: the camera may be allowed now.
    this.platform.resume
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => void this.cameraAllowedSince());
    void this.start();
  }

  /** Opens the page and resolves what it recognised; nothing when it was closed. */
  public static async open(
    modalController: ModalController,
    props: { aiImport: boolean },
  ): Promise<BeanScanResult | undefined> {
    const modal = await modalController.create({
      component: BeanScanComponent,
      id: BeanScanComponent.COMPONENT_ID,
      cssClass: 'bq-scan-modal',
      componentProps: props,
    });
    await modal.present();
    modal.querySelector<HTMLElement>('#bean-scan-title')?.focus();
    const { data } = await modal.onWillDismiss<BeanScanResult>();
    return data;
  }

  protected close(): void {
    void this.finish(undefined);
  }

  /** "AI-based import": one photo or several; the camera of the page ends first. */
  protected async chooseAi(event: Event): Promise<void> {
    this.sheetOpen = true;
    // Called at once: the menu takes its name from the button of the event.
    const picked = ActionsPopoverComponent.pick(this.modalController, {
      id: 'bean-scan-ai-import',
      openedBy: event,
      items: [
        popoverAction({
          role: 'ai',
          translationKey: 'AI_BEAN_IMPORT',
          icon: 'camera-outline',
        }),
        popoverAction({
          role: 'aiMulti',
          translationKey: 'AI_BEAN_IMPORT_MULTI',
          subtitleTranslationKey: 'AI_BEAN_IMPORT_MULTI_HINT',
          icon: 'images-outline',
        }),
      ],
      breakpoints: [0, 0.45],
      initialBreakpoint: 0.45,
    });
    await this.pauseReading();
    const role = await picked;
    this.sheetOpen = false;
    if (role === 'ai' || role === 'aiMulti') {
      void this.finish({ kind: role });
      return;
    }
    await this.resumeReading();
  }

  protected async enterCode(): Promise<void> {
    this.sheetOpen = true;
    await this.pauseReading();
    const link = await BeanScanCodeSheetComponent.ask(
      this.modalController,
      this.translate,
      this.tabletLayout.tablet(),
    );
    this.sheetOpen = false;
    if (link !== undefined) {
      void this.finish({ kind: 'typed', link });
      return;
    }
    await this.resumeReading();
  }

  protected async toggleTorch(): Promise<void> {
    const on = !this.torchOn();
    try {
      await this.plugins.camera.setFlashMode({
        flashMode: on ? 'torch' : 'off',
      });
      this.torchOn.set(on);
    } catch (error) {
      this.uiLog.warn('Torch could not be switched', error);
    }
  }

  /** "Open settings" where the camera is not allowed: asks again, else leads to the settings. */
  protected async allowCamera(): Promise<void> {
    try {
      const { camera } = await this.plugins.camera.requestPermissions({
        disableAudio: true,
        showSettingsAlert: true,
        title: this.text('SCAN_CAMERA_SETTINGS_TITLE'),
        message: this.text('SCAN_CAMERA_SETTINGS_MESSAGE'),
        openSettingsButtonTitle: this.text('SCAN_OPEN_SETTINGS'),
        cancelButtonTitle: this.text('CANCEL'),
      });
      if (camera === 'granted') {
        await this.startCamera();
      }
    } catch (error) {
      this.uiLog.warn('Camera permission could not be requested', error);
    }
  }

  /** iPhone: "Read NFC" opens the system sheet; the camera pauses meanwhile. */
  protected async readNfc(): Promise<void> {
    await this.stopBarcodes();
    this.nfcEvent.set('reading');
    await this.startReading();
  }

  protected async openNfcSettings(): Promise<void> {
    const opened = await this.nfc.openSettings();
    if (opened.ok === false) {
      this.uiLog.warn('NFC settings could not be opened', opened.error);
    }
  }

  private async start(): Promise<void> {
    const state = await this.nfc.state();
    this.nfcState.set(state);
    if (state === 'on' && this.nfcPlatform === 'android') {
      await this.startReading();
    }
    await this.startCamera();
  }

  private async startCamera(): Promise<void> {
    if (this.finished) {
      return;
    }
    try {
      let { camera } = await this.plugins.camera.checkPermissions({
        disableAudio: true,
      });
      if (camera !== 'granted' && camera !== 'denied') {
        ({ camera } = await this.plugins.camera.requestPermissions({
          disableAudio: true,
        }));
      }
      if (camera !== 'granted') {
        this.camera.set('denied');
        this.say('SCAN_CAMERA_DENIED');
        return;
      }
      await this.listenToBarcodes();
      await this.plugins.camera.start({
        position: 'rear',
        toBack: true,
        disableAudio: true,
        barcodeScanner: { formats: ['qr_code'], detectionInterval: 300 },
      });
      if (this.finished) {
        // Closed while the camera started.
        await this.dropListeners();
        await this.plugins.camera.stop();
        return;
      }
    } catch (error) {
      this.uiLog.error('Camera for scanning could not be started', error);
      this.camera.set('failed');
      this.say('SCAN_CAMERA_FAILED');
      return;
    }
    this.camera.set('running');
    this.say('SCAN_CAMERA_STARTS');
    this.armNoCodeHint();
    try {
      const { result } = await this.plugins.camera.getSupportedFlashModes();
      this.torch.set(result.includes('torch'));
    } catch {
      // Without an answer the page offers no light.
    }
  }

  private async cameraAllowedSince(): Promise<void> {
    if (this.camera() !== 'denied') {
      return;
    }
    const { camera } = await this.plugins.camera
      .checkPermissions({ disableAudio: true })
      .catch(() => ({ camera: 'denied' as const }));
    if (camera === 'granted') {
      await this.startCamera();
    }
  }

  private async listenToBarcodes(): Promise<void> {
    if (this.listeners.length > 0) {
      return;
    }
    this.listeners = [
      this.plugins.camera.addListener('barcodeScanned', ({ barcodes }) => {
        const value = barcodes.find((code) => code.value)?.value;
        if (value) {
          this.recognised({ kind: 'scanned', link: value });
        }
      }),
      this.plugins.camera.addListener('barcodeScanError', ({ message }) => {
        this.readErrors++;
        if (this.readErrors === READ_ERRORS_TO_GIVE_UP) {
          this.uiLog.warn('Camera cannot read codes', message);
          this.cannotRead.set(true);
          this.say('SCAN_CAMERA_CANNOT_READ');
        }
      }),
    ];
    await Promise.all(this.listeners);
  }

  private armNoCodeHint(): void {
    clearTimeout(this.noCodeTimer);
    if (this.noCode()) {
      return;
    }
    this.noCodeTimer = setTimeout(() => {
      if (this.sheetOpen || this.finished || this.camera() !== 'running') {
        return;
      }
      this.noCode.set(true);
      this.say(this.hint());
    }, NO_CODE_HINT_MS);
  }

  private async startReading(): Promise<void> {
    if (this.stopReading || this.finished) {
      return;
    }
    const read = await this.nfc.read(this.text('SCAN_NFC_IOS_PROMPT'), {
      onTag: (tag) => void this.tagRead(tag),
      onEnd: (reason) => {
        this.stopReading = undefined;
        this.nfcEvent.set(reason === 'failed' ? 'notRead' : 'idle');
        if (reason === 'failed') {
          this.sayRow();
        }
        void this.startBarcodes();
      },
    });
    if (read.ok && this.finished) {
      await read.value();
      return;
    }
    if (read.ok === false) {
      this.uiLog.warn('NFC reading could not be started', read.error);
      this.nfcEvent.set('idle');
      this.nfcState.set(await this.nfc.state());
      void this.startBarcodes();
      return;
    }
    this.stopReading = read.value;
  }

  private async tagRead(tag: NfcTag): Promise<void> {
    // The tag carries its serial number; its link is logged when it is opened.
    this.uiLog.log('We read NFC-Tag');
    const outcome = tagOutcome(tag);
    if (typeof outcome === 'object') {
      this.recognised({ kind: 'tag', link: outcome.link });
      return;
    }
    if (this.nfcPlatform === 'ios') {
      // The sheet closes after one tag; the camera reads again.
      await this.stopNfc();
      void this.startBarcodes();
    }
    this.nfcEvent.set(outcome);
    this.sayRow();
  }

  private nfcSwitched(state: NfcState): void {
    if (state === this.nfcState()) {
      return;
    }
    this.nfcState.set(state);
    this.nfcEvent.set('idle');
    this.sayRow();
    if (this.nfcPlatform !== 'android') {
      return;
    }
    if (state === 'on') {
      void this.startReading();
    } else {
      void this.stopNfc();
    }
  }

  private recognised(result: BeanScanResult): void {
    if (this.finished) {
      return;
    }
    void this.haptics.success();
    this.say('SCAN_CODE_FOUND', 'assertive');
    void this.finish(result);
  }

  private async pauseReading(): Promise<void> {
    clearTimeout(this.noCodeTimer);
    await this.stopBarcodes();
    if (this.nfcPlatform === 'android') {
      await this.stopNfc();
    }
  }

  private async resumeReading(): Promise<void> {
    await this.startBarcodes();
    if (this.nfcPlatform === 'android' && this.nfcState() === 'on') {
      await this.startReading();
    }
    this.armNoCodeHint();
  }

  private async startBarcodes(): Promise<void> {
    if (this.camera() !== 'running' || this.finished) {
      return;
    }
    await this.plugins.camera
      .startBarcodeScanner({ formats: ['qr_code'], detectionInterval: 300 })
      .catch((error: unknown) =>
        this.uiLog.warn('Barcode scanner could not be started', error),
      );
  }

  private async stopBarcodes(): Promise<void> {
    if (this.camera() !== 'running') {
      return;
    }
    await this.plugins.camera.stopBarcodeScanner().catch(() => undefined);
  }

  private async stopNfc(): Promise<void> {
    const stop = this.stopReading;
    this.stopReading = undefined;
    await stop?.();
  }

  /** Ends camera, light, NFC and timer before the result is handled; again on destroy. */
  private async finish(result: BeanScanResult | undefined): Promise<void> {
    if (this.finished) {
      return;
    }
    await this.shutDown();
    await this.modalController.dismiss(
      result,
      undefined,
      BeanScanComponent.COMPONENT_ID,
    );
  }

  private async shutDown(): Promise<void> {
    const first = !this.finished;
    this.finished = true;
    clearTimeout(this.noCodeTimer);
    this.document.documentElement.classList.remove(SCAN_OPEN_CLASS);
    if (!first) {
      return;
    }
    await Promise.allSettled([this.stopNfc(), this.dropListeners()]);
    if (this.camera() === 'running') {
      await this.plugins.camera
        .stop()
        .catch((error: unknown) =>
          this.uiLog.warn('Camera could not be stopped', error),
        );
    }
  }

  private async dropListeners(): Promise<void> {
    const listeners = this.listeners;
    this.listeners = [];
    await Promise.allSettled(
      listeners.map(async (handle) => (await handle).remove()),
    );
  }

  private sayRow(): void {
    const row = this.row();
    if (row) {
      this.say(row.text, row.politeness);
    }
  }

  private say(key: string, politeness: 'polite' | 'assertive' = 'polite') {
    this.announcer.announce(this.text(key), politeness);
  }

  private text(key: string): string {
    return this.translate.instant(key) as string;
  }
}
