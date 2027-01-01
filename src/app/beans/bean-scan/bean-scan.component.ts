import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  ElementRef,
  inject,
  Injector,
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
  alertCircleOutline,
  cameraOutline,
  closeOutline,
  cloudOfflineOutline,
  flash,
  flashOutline,
  lockClosedOutline,
  qrCodeOutline,
} from 'ionicons/icons';

import type { PluginListenerHandle } from '@capacitor/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { BusyMarkComponent } from '../../../components/ui/busy-mark/busy-mark.component';
import { largeTextOfApp } from '../../../components/ui/cell-grid/large-text';
import { ServerBean } from '../../../models/bean/serverBean';
import { Announcer } from '../../../services/a11y/announcer.service';
import { HapticService } from '../../../services/hapticService/haptic.service';
import { appText } from '../../../services/i18n/app-language';
import { IntentHandlerService } from '../../../services/intentHandler/intent-handler.service';
import { NFC_PORT, NfcState, NfcTag } from '../../../services/ports/nfc-port';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIHelper } from '../../../services/uiHelper';
import { UILog } from '../../../services/uiLog';
import {
  cannotReadCodes,
  classifyCode,
  codeFound,
  NfcPlatform,
  NfcReaderEvent,
  nfcRow,
  noCodeHint,
  ReadErrors,
  readErrorsAt,
  ScanProblem,
  ScanProblemAction,
  scanProblemView,
  tagOutcome,
} from '../../../stores/beans/bean-scan-rules';
import { BeanStore } from '../../../stores/beans/bean.store';
import { AiImportFlow } from '../ai-import/ai-import-flow';
import type { AiImportOutcome } from '../ai-import/ai-import.page';
import { BeanScanCodeSheetComponent } from './bean-scan-code-sheet.component';
import { SCAN_PLUGINS } from './scan-plugins';

/** What "Scan pack" ended with; the caller carries it on as before. */
export type BeanScanResult =
  | {
      readonly kind: 'scanned' | 'typed' | 'tag';
      readonly link: string;
      /** The roaster's bean, loaded already. */
      readonly bean?: ServerBean;
    }
  | { readonly kind: 'ai'; readonly outcome: AiImportOutcome }
  | { readonly kind: 'manual' };

type RecognisedCode = Extract<BeanScanResult, { link: string }>;

const ACTION_LABELS: Record<ScanProblemAction, string> = {
  retry: 'SCAN_RETRY',
  later: 'SCAN_LATER',
  rescan: 'SCAN_RESCAN',
  openLink: 'SCAN_OPEN_LINK',
  manual: 'SCAN_MANUAL',
  close: 'CLOSE',
};

/** The camera behind the page: starting, showing, refused or failed. */
type CameraState = 'starting' | 'running' | 'denied' | 'failed';

/** Class on the document element while the camera shows through the page. */
export const SCAN_OPEN_CLASS = 'bq-scan-open';
/** The polite hint comes after this long without a code. */
export const NO_CODE_HINT_MS = 10_000;
/** From this root font size (150 %) the finder shrinks and long sentences stay for the screen reader. */
const LARGE_TEXT_PX = 24;

/**
 * "Scan pack": the camera reads QR codes at once; below it the NFC row
 * (Android reads along, the iPhone with "Read NFC", none without NFC) and
 * "Enter code". The page stays dark like the system camera. It closes with
 * what was recognised; Close only closes.
 */
@Component({
  selector: 'app-bean-scan',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page', '[class.scan-problem]': 'problem() !== undefined' },
  imports: [
    TranslatePipe,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonButton,
    IonIcon,
    BusyMarkComponent,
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
  private readonly text = appText();
  private readonly haptics = inject(HapticService);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly uiLog = inject(UILog);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly beans = inject(BeanStore);
  private readonly intents = inject(IntentHandlerService);
  private readonly uiHelper = inject(UIHelper);
  private readonly aiImportFlow = inject(AiImportFlow);

  public static readonly COMPONENT_ID = 'bean-scan';

  /** Shows "AI import" beside "Enter code" (only with a provider). */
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
  /** The roaster data of a code are loading; camera and NFC pause. */
  protected readonly loading = signal(false);
  /** A code that does not go on; it takes the place of the camera. */
  protected readonly problem = signal<ScanProblem | undefined>(undefined);
  protected readonly problemView = computed(() => {
    const problem = this.problem();
    if (problem === undefined) {
      return undefined;
    }
    const view = scanProblemView(problem);
    return {
      ...view,
      actions: view.actions.map((action) => ({
        action,
        label: ACTION_LABELS[action],
      })),
    };
  });
  protected readonly title = computed(() =>
    this.loading()
      ? 'SCAN_LOAD_TITLE'
      : (this.problemView()?.title ?? 'SCAN_PACK'),
  );
  /** The iPhone reads NFC in its system sheet and the camera waits. */
  protected readonly paused = computed(
    () => this.nfcPlatform === 'ios' && this.nfcEvent() === 'reading',
  );
  protected readonly large =
    Number.parseFloat(
      this.document.defaultView?.getComputedStyle(this.document.documentElement)
        .fontSize ?? '',
    ) >= LARGE_TEXT_PX;

  /** A problem shows no picture then. */
  protected readonly largeText = largeTextOfApp();

  protected readonly row = computed(() =>
    nfcRow(this.nfcState(), this.nfcPlatform, this.nfcEvent()),
  );
  protected readonly hint = computed(() =>
    noCodeHint(this.nfcState(), this.nfcPlatform, this.torch()),
  );
  /** The camera reads no codes, or the hint at large text: the sentence takes the place of the finder. */
  protected readonly finderShown = computed(
    () => !(this.cannotRead() || (this.large && this.noCode())),
  );
  /** Loading or the sheet of the iPhone: the finder dims and its sentence says why. */
  protected readonly dimmed = computed(() => this.loading() || this.paused());
  /** A warning replaced the sentence on aiming. */
  protected readonly warned = computed(
    () => this.cannotRead() || this.noCode(),
  );
  /** The sentence below the finder; one element, so the screen reader keeps its place when it changes. */
  protected readonly guide = computed(() => {
    if (this.loading()) {
      return 'SCAN_LOADING';
    }
    if (this.paused()) {
      return 'SCAN_CAMERA_PAUSED';
    }
    if (this.cannotRead()) {
      return 'SCAN_CAMERA_CANNOT_READ';
    }
    return this.noCode() ? this.hint() : 'SCAN_AIM';
  });
  /** Large text shows the short hint; the whole one stays for the screen reader. */
  protected readonly shortGuide = computed(() =>
    this.large && this.warned() && !this.cannotRead() && !this.dimmed()
      ? 'SCAN_NO_CODE_SHORT'
      : undefined,
  );

  private listeners: Promise<PluginListenerHandle>[] = [];
  private stopReading: (() => Promise<void>) | undefined;
  /** The start of a reading under way; a second start waits for it. */
  private readingStart: Promise<void> | undefined;
  /** The start of the camera under way; a second start joins it. */
  private cameraStart: Promise<void> | undefined;
  /** The camera was asked to start, so it is stopped when the page ends. */
  private cameraStarted = false;
  /** NFC states before the first answer of `state()` are replays of the plugin. */
  private nfcKnown = false;
  private noCodeTimer: ReturnType<typeof setTimeout> | undefined;
  private readErrors: ReadErrors | undefined;
  private sheetOpen = false;
  private finished = false;
  /** The code whose roaster data load, kept for "Try again". */
  private loadingCode:
    { readonly result: RecognisedCode; readonly id: string | null } | undefined;

  public constructor() {
    addIcons({
      alertCircleOutline,
      closeOutline,
      cameraOutline,
      cloudOfflineOutline,
      flash,
      flashOutline,
      lockClosedOutline,
      qrCodeOutline,
    });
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

  /**
   * "AI import": camera, light and NFC of the page end before the system
   * camera opens, so neither holds the camera nor reads a tag meanwhile.
   * The page closes with the result; cancelled, it reads again.
   */
  protected async startAiImport(): Promise<void> {
    if (this.away() || this.finished) {
      return;
    }
    this.sheetOpen = true;
    await this.lightOff();
    await this.pauseReading();
    await this.cameraStart;
    await this.stopCamera();
    if (this.finished) {
      // Closed while the camera stopped: the import does not start.
      return;
    }
    const outcome = await this.aiImportFlow.run().catch((error: unknown) => {
      this.uiLog.error('AI import could not be run', error);
      return undefined;
    });
    this.sheetOpen = false;
    if (this.finished) {
      // Nobody takes the result any more; its photos go.
      if (outcome !== undefined) {
        await this.aiImportFlow.discard(outcome);
      }
      return;
    }
    if (outcome !== undefined) {
      await this.finish({ kind: 'ai', outcome });
      return;
    }
    this.focusAfterRender(() =>
      this.host.nativeElement.querySelector('#bean-scan-title'),
    );
    // Starting the camera starts reading codes with it.
    await this.startCamera();
    if (this.nfcPlatform === 'android' && this.nfcState() === 'on') {
      await this.startReading();
    }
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
      this.recognised({ kind: 'typed', link });
      return;
    }
    await this.resumeReading();
  }

  /** A way on from a code that does not go on. */
  protected async onProblem(action: ScanProblemAction): Promise<void> {
    const problem = this.problem();
    switch (action) {
      case 'retry':
        if (this.loadingCode) {
          await this.load(this.loadingCode.result, this.loadingCode.id);
        }
        return;
      case 'rescan':
        this.problem.set(undefined);
        this.noCode.set(false);
        this.focusAfterRender(() =>
          this.host.nativeElement.querySelector('#bean-scan-title'),
        );
        await this.resumeReading();
        return;
      case 'openLink':
        if (problem?.kind === 'unknown') {
          this.uiHelper.openExternalWebpage(problem.content);
        }
        return;
      case 'manual':
        await this.finish({ kind: 'manual' });
        return;
      default:
        await this.finish(undefined);
    }
  }

  /** Loading and problems hide the light's button; the light goes off with it. */
  private async lightOff(): Promise<void> {
    if (!this.torchOn()) {
      return;
    }
    this.torchOn.set(false);
    await this.plugins.camera
      .setFlashMode({ flashMode: 'off' })
      .catch((error: unknown) =>
        this.uiLog.warn('Torch could not be switched', error),
      );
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
      // The return to the app may have started it already.
      if (camera === 'granted' && this.camera() === 'denied') {
        await this.startCamera();
      }
    } catch (error) {
      this.uiLog.warn('Camera permission could not be requested', error);
    }
  }

  /** iPhone: "Read NFC" opens the system sheet; the camera and its hint pause meanwhile. */
  protected async readNfc(): Promise<void> {
    if (this.nfcEvent() === 'reading' || this.away()) {
      return;
    }
    clearTimeout(this.noCodeTimer);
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

  /** Camera and NFC start side by side; neither waits for the other. */
  private async start(): Promise<void> {
    await Promise.all([this.startNfc(), this.startCamera()]);
  }

  private async startNfc(): Promise<void> {
    const state = await this.nfc.state();
    this.nfcKnown = true;
    this.nfcState.set(state);
    if (state === 'on' && this.nfcPlatform === 'android') {
      await this.startReading();
    }
  }

  /** Starts the camera once; a start under way is joined, not repeated. */
  private startCamera(): Promise<void> {
    this.cameraStart ??= this.doStartCamera().finally(
      () => (this.cameraStart = undefined),
    );
    return this.cameraStart;
  }

  private async doStartCamera(): Promise<void> {
    if (this.finished) {
      return;
    }
    if (this.camera() === 'denied') {
      // "Open settings" leaves with the refusal; focus goes to the title.
      this.focusWhenLost(() =>
        this.host.nativeElement.querySelector('#bean-scan-title'),
      );
    }
    this.camera.set('starting');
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
      this.cameraStarted = true;
      await this.plugins.camera.start({
        position: 'rear',
        toBack: true,
        disableAudio: true,
        barcodeScanner: { formats: ['qr_code'], detectionInterval: 300 },
      });
    } catch (error) {
      if (!this.finished) {
        this.uiLog.error('Camera for scanning could not be started', error);
        this.camera.set('failed');
        this.say('SCAN_CAMERA_FAILED');
      }
      return;
    }
    if (this.finished) {
      // Closed while the camera started: shutDown stops it once this start is over.
      return;
    }
    this.readErrors = undefined;
    this.cannotRead.set(false);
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
    // Back from the system camera of the AI import, which may have asked.
    if (this.camera() !== 'denied' || this.away()) {
      return;
    }
    const { camera } = await this.plugins.camera
      .checkPermissions({ disableAudio: true })
      .catch(() => ({ camera: 'denied' as const }));
    // "Open settings" may have started it while the answer came.
    if (camera === 'granted' && this.camera() === 'denied') {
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
        this.readErrors = readErrorsAt(this.readErrors, Date.now());
        if (!this.cannotRead() && cannotReadCodes(this.readErrors)) {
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
      if (
        this.away() ||
        this.finished ||
        this.camera() !== 'running' ||
        this.nfcEvent() === 'reading'
      ) {
        return;
      }
      this.noCode.set(true);
      this.say(this.hint());
    }, NO_CODE_HINT_MS);
  }

  /** Starts reading once; a second start waits for the one under way. */
  private startReading(): Promise<void> {
    this.readingStart ??= this.doStartReading().finally(
      () => (this.readingStart = undefined),
    );
    return this.readingStart;
  }

  private async doStartReading(): Promise<void> {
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
        this.backFromSystemSheet();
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
      // "Read NFC" left while the sheet was asked for.
      this.focusWhenLost(() => this.nfcButton());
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
    this.nfcEvent.set(outcome);
    this.sayRow();
    if (this.nfcPlatform === 'ios') {
      // The sheet closes after one tag; the camera reads again.
      await this.stopNfc();
      this.backFromSystemSheet();
    }
  }

  /** iPhone: the system sheet closed; camera, hint and focus come back. */
  private backFromSystemSheet(): void {
    if (this.away()) {
      // The AI import ended the reading; it starts the camera itself.
      return;
    }
    void this.startBarcodes();
    this.armNoCodeHint();
    this.focusAfterRender(() => this.nfcButton());
  }

  private nfcSwitched(state: NfcState): void {
    if (!this.nfcKnown || state === this.nfcState()) {
      // A replay of the plugin before the page asked; start() reads the state itself.
      return;
    }
    const before = this.nfcState();
    this.nfcState.set(state);
    this.nfcEvent.set('idle');
    this.sayRow();
    if (before === 'off') {
      // "Open settings" of the row is gone; focus goes to the row.
      this.focusWhenLost(() =>
        this.host.nativeElement.querySelector('.nfc-text'),
      );
    }
    if (this.nfcPlatform !== 'android') {
      return;
    }
    if (state !== 'on') {
      void this.stopNfc();
    } else if (!this.away()) {
      // With a sheet, loading or a problem, resumeReading starts it afterwards.
      void this.startReading();
    }
  }

  /** A code was read: it goes on, loads its roaster data first, or shows why it cannot. */
  private recognised(result: RecognisedCode): void {
    // A sheet above the page owns the moment; what is read meanwhile is left.
    if (this.finished || this.away()) {
      return;
    }
    const code = classifyCode(result.link);
    if (code.kind === 'unknown') {
      void this.showProblem({ kind: 'unknown', content: result.link });
      return;
    }
    if (
      code.kind === 'beanCode' &&
      (code.link === undefined || this.beanName(code.link.code) === undefined)
    ) {
      void this.showProblem({ kind: 'gone' });
      return;
    }
    void this.haptics.success();
    const found = codeFound(result.link, (id) => this.beanName(id));
    this.announcer.announce(
      this.translate.instant(found.key, { name: found.name }) as string,
      'assertive',
    );
    if (code.kind === 'roasterBean') {
      void this.load(result, code.id);
      return;
    }
    void this.finish(result);
  }

  /** Loads the roaster data on the page; it closes with them, or offers to try again. */
  private async load(result: RecognisedCode, id: string | null): Promise<void> {
    this.loadingCode = { result, id };
    this.problem.set(undefined);
    this.loading.set(true);
    this.focusAfterRender(() => this.footButton());
    await this.lightOff();
    await this.pauseReading();
    const loaded = await this.intents.loadRoasterBean(id);
    if (this.finished) {
      // Cancelled meanwhile: the answer is dropped.
      return;
    }
    this.loading.set(false);
    if (loaded.ok === false) {
      await this.showProblem({ kind: loaded.reason });
      return;
    }
    await this.finish({ ...result, bean: loaded.bean });
  }

  /** The problem takes the place of the camera; reading pauses and focus goes to its title. */
  private async showProblem(problem: ScanProblem): Promise<void> {
    clearTimeout(this.noCodeTimer);
    this.problem.set(problem);
    this.focusAfterRender(() =>
      this.host.nativeElement.querySelector('#bean-scan-title'),
    );
    await this.lightOff();
    await this.pauseReading();
  }

  private beanName(code: string): string | undefined {
    return this.beans
      .entries()
      .find((bean) => bean.internal_share_code === code)?.name;
  }

  /**
   * Codes and tags pause. The iPhone's system sheet ends with its reading, so
   * it does not stay open over a problem or the import; the adapter ends it
   * without telling, so its row reads as idle again here.
   */
  private async pauseReading(): Promise<void> {
    clearTimeout(this.noCodeTimer);
    await this.stopBarcodes();
    await this.stopNfc();
    if (this.nfcEvent() === 'reading') {
      this.nfcEvent.set('idle');
    }
  }

  private async resumeReading(): Promise<void> {
    this.readErrors = undefined;
    this.cannotRead.set(false);
    await this.startBarcodes();
    if (this.nfcPlatform === 'android' && this.nfcState() === 'on') {
      await this.startReading();
    }
    this.armNoCodeHint();
  }

  private async startBarcodes(): Promise<void> {
    if (this.camera() !== 'running' || this.finished || this.away()) {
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
    // A reading that is still starting is stopped once it runs.
    await this.readingStart;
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
    // A start under way is not waited for, so Close closes at once.
    if (this.cameraStart !== undefined) {
      void this.cameraStart.then(() => this.stopCamera());
    } else {
      await this.stopCamera();
    }
  }

  /** Stops whatever the camera was asked to start, also after a start that failed half-way. */
  private async stopCamera(): Promise<void> {
    await this.dropListeners();
    if (!this.cameraStarted) {
      return;
    }
    this.cameraStarted = false;
    // Without force the plugin keeps a stop it defers, e.g. after a failed start,
    // and answers every later start with "Camera is already running".
    await this.plugins.camera
      .stop({ force: true })
      .catch((error: unknown) =>
        this.uiLog.warn('Camera could not be stopped', error),
      );
  }

  private async dropListeners(): Promise<void> {
    const listeners = this.listeners;
    this.listeners = [];
    await Promise.allSettled(
      listeners.map(async (handle) => (await handle).remove()),
    );
  }

  /** A sheet, loading or a problem holds the page; camera and NFC do not read. */
  private away(): boolean {
    return this.sheetOpen || this.loading() || this.problem() !== undefined;
  }

  /** The first button of the foot, "Cancel" while loading. */
  private footButton(): HTMLElement | null {
    return this.host.nativeElement.querySelector('.foot ion-button');
  }

  /** "Read NFC" of the row. */
  private nfcButton(): HTMLElement | null {
    return this.host.nativeElement.querySelector('.nfc .read');
  }

  /** Focuses `target` once drawn, if the focused button went away with the change. */
  private focusWhenLost(target: () => Element | null): void {
    this.focusAfterRender(target, true);
  }

  private focusAfterRender(target: () => Element | null, onlyWhenLost = false) {
    afterNextRender(() => void this.focusDrawn(target, onlyWhenLost), {
      injector: this.injector,
    });
  }

  private async focusDrawn(
    target: () => Element | null,
    onlyWhenLost: boolean,
  ): Promise<void> {
    const active = this.document.activeElement;
    const lost =
      !active || active === this.document.body || !active.isConnected;
    if (this.finished || (onlyWhenLost && !lost)) {
      return;
    }
    // A new ion-button takes focus on the button in its shadow root, once drawn.
    const element = target() as
      (HTMLElement & { componentOnReady?: () => Promise<unknown> }) | null;
    await element?.componentOnReady?.();
    (element?.shadowRoot?.querySelector('button') ?? element)?.focus();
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
}
