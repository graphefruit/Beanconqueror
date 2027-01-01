import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  linkedSignal,
  signal,
} from '@angular/core';

import {
  IonButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonInput,
  IonToggle,
  IonToolbar,
  ModalController,
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  cameraOutline,
  closeOutline,
  imagesOutline,
  trashOutline,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { errorSummary } from '../../../classes/log/logSummary';
import { AsyncImageComponent } from '../../../components/async-image/async-image.component';
import { BusyMarkComponent } from '../../../components/ui/busy-mark/busy-mark.component';
import { largeTextOf } from '../../../components/ui/cell-grid/large-text';
import { EmptyStateComponent } from '../../../components/ui/empty-state/empty-state.component';
import { StepListComponent } from '../../../components/ui/step-list/step-list.component';
import BEAN_TRACKING from '../../../data/tracking/beanTracking';
import { IBean } from '../../../interfaces/bean/iBean';
import { Announcer } from '../../../services/a11y/announcer.service';
import { focusAfterRender } from '../../../services/a11y/focus-when-shown';
import { CloudAIBeanImportService } from '../../../services/aiBeanImport/cloud-ai-bean-import.service';
import { OnDeviceAIBeanImportService } from '../../../services/aiBeanImport/on-device-ai-bean-import.service';
import { dismissOnHardwareBack } from '../../../services/discardGuard/dismiss-on-hardware-back';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIImage } from '../../../services/uiImage';
import { UILog } from '../../../services/uiLog';
import { UIToast } from '../../../services/uiToast';
import {
  AI_IMPORT_MAX_PHOTOS,
  aiImportProblem,
  aiImportProblemView,
  AiImportSetting,
  AiImportStage,
  aiImportSteps,
  aiProviderNameKey,
  ProductPageResult,
} from '../../../stores/beans/bean-ai-import-rules';
import { productPageUrl } from '../../../stores/beans/product-page-rules';
import { numberText } from '../../../stores/core/number-text';
import { isCloudAiProvider } from '../../../stores/settings/ai-provider-rules';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { AiImportProblemSheetComponent } from './ai-import-problem-sheet.component';

/** What the AI import ended with; nothing when it was cancelled. */
export type AiImportOutcome =
  | {
      readonly kind: 'bean';
      readonly bean: IBean;
      /** The photos to attach; none when they are not kept. */
      readonly photos: readonly string[];
      /** How many photos the bean was read from; 0 where the page alone gave it. */
      readonly photoCount: number;
      /** What came of the product page, where one was given. */
      readonly page?: ProductPageResult;
    }
  /** "Fill in by hand": an empty form with the photos to attach. */
  | {
      readonly kind: 'manual';
      readonly photos: readonly string[];
      /** The product page typed for the import. */
      readonly url?: string;
    }
  /** The settings of the import, at the setting to fix. */
  | { readonly kind: 'settings'; readonly setting: AiImportSetting };

/** The bean read, by the cloud with what came of the product page. */
interface ImportAnswer {
  readonly bean: IBean;
  readonly page?: ProductPageResult;
  readonly pageOnly?: boolean;
}

/**
 * The photos of an AI import: the label in two columns, each photo with
 * its own "Remove", up to four; "Start analysis" waits on the page with its
 * steps and can be cancelled; a failure shows its cause in a sheet, and the
 * photos stay. Photos that leave with no bean are deleted when it closes.
 */
@Component({
  selector: 'app-ai-import',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page', '[class.bq-large]': 'large()' },
  imports: [
    TranslatePipe,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonButton,
    IonIcon,
    IonInput,
    IonContent,
    IonFooter,
    BusyMarkComponent,
    IonToggle,
    AsyncImageComponent,
    EmptyStateComponent,
    StepListComponent,
  ],
  templateUrl: './ai-import.page.html',
  styleUrl: './ai-import.page.scss',
})
export class AiImportPage {
  public static readonly COMPONENT_ID = 'ai-import';

  private readonly modalController = inject(ModalController);
  private readonly uiImage = inject(UIImage);
  private readonly uiToast = inject(UIToast);
  private readonly uiLog = inject(UILog);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly announcer = inject(Announcer);
  private readonly settings = inject(SettingsStore).settings;
  private readonly cloudImport = inject(CloudAIBeanImportService);
  private readonly deviceImport = inject(OnDeviceAIBeanImportService);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly text = appText();
  private readonly language = appLanguage();

  /** The photos taken or chosen on the page, up to four. */
  protected readonly shots = signal<readonly string[]>([]);
  protected readonly attach = signal(true);
  /** The address of the product page as typed; only the cloud reads it. */
  protected readonly pageTyped = signal('');
  /** An analysis was started with an address that is none. */
  protected readonly pageRefused = signal(false);
  /** The step under way while the page waits; none while it shows the photos. */
  protected readonly stage = signal<AiImportStage | undefined>(undefined);
  protected readonly large = largeTextOf(() => this.host.nativeElement);

  protected readonly cloud = computed(() =>
    isCloudAiProvider(this.settings().ai_provider),
  );
  private readonly pageUrl = computed(() =>
    this.cloud() ? productPageUrl(this.pageTyped()) : undefined,
  );
  protected readonly tiles = computed(() => {
    const count = this.number(this.shots().length);
    return this.shots().map((path, index) => ({
      path,
      index,
      params: { n: this.number(index + 1), count },
    }));
  });
  protected readonly empty = computed(() => this.shots().length === 0);
  protected readonly canStart = computed(
    () => !this.empty() || (this.cloud() && this.pageTyped().trim() !== ''),
  );
  /** What is still missing to start. */
  protected readonly startReason = computed(() =>
    this.cloud() ? 'AI_IMPORT_NEED_PHOTO_OR_PAGE' : 'AI_IMPORT_NEED_PHOTO',
  );
  /** It was tapped without that; until something is there. */
  protected readonly reasonShown = linkedSignal({
    source: this.canStart,
    computation: () => false,
  });
  protected readonly leadKey = computed(() =>
    this.cloud() ? 'AI_IMPORT_LEAD_CLOUD' : 'AI_IMPORT_LEAD',
  );
  protected readonly full = computed(
    () => this.shots().length >= AI_IMPORT_MAX_PHOTOS,
  );
  protected readonly counted = computed(() => ({
    n: this.number(this.shots().length),
    max: this.number(AI_IMPORT_MAX_PHOTOS),
  }));
  protected readonly steps = computed(() => {
    const stage = this.stage();
    return stage
      ? aiImportSteps(!this.cloud(), stage, !!this.pageUrl(), !this.empty())
      : [];
  });
  protected readonly waitHint = computed(() =>
    this.cloud() ? 'AI_IMPORT_WAIT_CLOUD_HINT' : 'AI_IMPORT_WAIT_DEVICE_HINT',
  );

  /** Counts the analyses; one that is not the last one started was cancelled. */
  private runs = 0;
  private abort: AbortController | undefined;
  /** The model on the device runs to its end; the next analysis waits for it. */
  private deviceRun: Promise<unknown> = Promise.resolve();
  /** The photos handed on with the result; the others are deleted at the end. */
  private kept: readonly string[] = [];
  /** Android back cancels the analysis, else closes the page. */
  private readonly releaseBack = dismissOnHardwareBack(
    inject(Platform),
    this.destroyRef,
    this.host.nativeElement,
    () => (this.stage() ? this.cancelAnalysis() : this.close()),
  );

  public constructor() {
    addIcons({ cameraOutline, closeOutline, imagesOutline, trashOutline });
    this.destroyRef.onDestroy(() => {
      this.runs++;
      this.abort?.abort();
      const left = this.shots().filter((path) => !this.kept.includes(path));
      void this.deletePhotos(left);
    });
  }

  /** Opens the page without a photo; resolves how it ended. */
  public static async open(
    modalController: ModalController,
  ): Promise<AiImportOutcome | undefined> {
    const modal = await modalController.create({
      component: AiImportPage,
      id: AiImportPage.COMPONENT_ID,
      // Back and a tap beside it go through the page, which may be waiting.
      backdropDismiss: false,
    });
    await modal.present();
    const { data } = await modal.onWillDismiss<AiImportOutcome>();
    return data;
  }

  /** The photo heading after a photo came, else the title, once the page is in. */
  public ionViewDidEnter(): void {
    this.focus(this.empty() ? '#ai-import-title' : '#ai-import-photos');
  }

  protected close(): void {
    this.releaseBack();
    void this.modalController.dismiss(
      undefined,
      'cancel',
      AiImportPage.COMPONENT_ID,
    );
  }

  /** "Take photo" of the empty page, and "New photo" of a sheet; whether one came. */
  protected async take(): Promise<boolean> {
    try {
      return this.added([await this.uiImage.takePhoto()]);
    } catch (error) {
      this.uiImage.reportPhotoNotAdded(error);
      return false;
    }
  }

  /** "Choose from photos" of the empty page. */
  protected async choose(): Promise<void> {
    try {
      const paths: unknown[] = await this.uiImage.choosePhoto();
      this.added(paths.map(String));
    } catch (error) {
      this.uiImage.reportPhotoNotAdded(error);
    }
  }

  /** "Clipboard" of the empty page; without an image in it, it says so itself. */
  protected async paste(): Promise<void> {
    try {
      this.added(await this.uiImage.photoFromClipboard());
    } catch (error) {
      this.uiImage.reportPhotoNotAdded(error);
    }
  }

  /** "Add photo": the same choice as the photos of a form. */
  protected async add(): Promise<void> {
    this.added(await this.uiImage.pickPhotos());
  }

  /** Takes a photo off at once and offers to put it back. */
  protected async remove(index: number): Promise<void> {
    const path = this.shots()[index];
    this.shots.update((shots) => shots.filter((one) => one !== path));
    this.focus(() => this.removeButton(index) ?? this.takeButton());
    const undone = await this.uiToast.showUndoToast(
      'PHOTO_REMOVED_UNDO',
      undefined,
      { until: this.destroyRef },
    );
    if (undone && !this.full() && !this.stage()) {
      this.shots.update((shots) => [
        ...shots.slice(0, index),
        path,
        ...shots.slice(index),
      ]);
      this.uiToast.announceUndone();
      this.focus(() => this.removeButton(index));
      return;
    }
    await this.deletePhotos([path]);
  }

  protected typePage(typed: string | null | undefined): void {
    this.pageTyped.set(typed ?? '');
    this.pageRefused.set(false);
  }

  /** Closes the keyboard; the analysis costs money and starts by its button only. */
  protected leavePage(event: Event): void {
    (event.target as HTMLElement).blur();
  }

  /** "Start analysis": the page waits with its steps until the bean is read. */
  protected async analyse(): Promise<void> {
    const photos = this.shots();
    if (!this.canStart()) {
      // The button is only marked off, so it can say why.
      this.reasonShown.set(true);
      this.announcer.announce(this.text(this.startReason()));
      return;
    }
    if (this.stage()) {
      return;
    }
    if (this.refusesPage()) {
      return;
    }
    const run = ++this.runs;
    const abort = new AbortController();
    this.abort = abort;
    const cloud = this.cloud();
    const progress = (stage: AiImportStage) => {
      if (run === this.runs) {
        this.stage.set(stage);
      }
    };
    progress(photos.length > 0 ? 'read' : 'page');
    this.announcer.announce(this.text('AI_IMPORT_WAIT_TITLE'));
    this.focus('#ai-import-wait');
    try {
      const answer = await this.read(photos, progress, run, abort);
      if (run !== this.runs) {
        // Cancelled: the answer of the device is dropped.
        return;
      }
      this.track(
        cloud
          ? BEAN_TRACKING.ACTIONS.AI_IMPORT_CLOUD_SUCCESS
          : BEAN_TRACKING.ACTIONS.AI_IMPORT_SUCCESS,
      );
      const kept = this.attach() ? photos : [];
      this.end({
        kind: 'bean',
        bean: answer.bean,
        photos: kept,
        photoCount: answer.pageOnly ? 0 : photos.length,
        ...(answer.page ? { page: answer.page } : {}),
      });
    } catch (error) {
      if (run !== this.runs) {
        return;
      }
      this.failed(error, cloud);
      await this.showProblem(error);
    }
  }

  /** An address that is none: said at the field, nothing starts. */
  private refusesPage(): boolean {
    if (!this.cloud() || this.pageTyped().trim() === '' || this.pageUrl()) {
      return false;
    }
    this.pageRefused.set(true);
    this.announcer.announce(this.text('AI_IMPORT_PAGE_INVALID'));
    this.focus('#ai-import-page input');
    return true;
  }

  private async read(
    photos: readonly string[],
    progress: (stage: AiImportStage) => void,
    run: number,
    abort: AbortController,
  ): Promise<ImportAnswer> {
    if (!this.cloud()) {
      return { bean: await this.onDevice(photos, progress, run) };
    }
    const pageUrl = this.pageUrl();
    const answer = await this.cloudImport.extractBeanDataFromImages(
      [...photos],
      progress,
      abort.signal,
      pageUrl,
    );
    if (pageUrl) {
      answer.bean.url = pageUrl;
    }
    return answer;
  }

  private failed(error: unknown, cloud: boolean): void {
    this.stage.set(undefined);
    // The message can quote the answer of the provider.
    this.uiLog.warn(
      'AI bean import failed',
      errorSummary(
        (error as { originalError?: unknown } | undefined)?.originalError ??
          error,
      ),
    );
    this.track(
      cloud
        ? BEAN_TRACKING.ACTIONS.AI_IMPORT_CLOUD_FAILED
        : BEAN_TRACKING.ACTIONS.AI_IMPORT_FAILED,
    );
  }

  /**
   * The model on the device cannot be stopped: a second analysis waits until
   * the cancelled one has ended, so the two never run side by side.
   */
  private async onDevice(
    photos: readonly string[],
    progress: (stage: AiImportStage) => void,
    run: number,
  ): Promise<IBean> {
    await this.deviceRun;
    if (run !== this.runs) {
      throw new Error('Cancelled while the model was busy');
    }
    const reading = this.deviceImport.extractBeanDataFromImages(
      [...photos],
      progress,
    );
    this.deviceRun = reading.catch(() => undefined);
    return reading;
  }

  /** "Cancel" while waiting: back to the photos, which stay, or the address. */
  protected cancelAnalysis(): void {
    this.runs++;
    this.abort?.abort();
    this.stage.set(undefined);
    this.announcer.announce(
      this.text(
        this.empty() ? 'AI_IMPORT_CANCELLED_NO_PHOTO' : 'AI_IMPORT_CANCELLED',
      ),
    );
    this.focus(() => this.startButton());
  }

  /** The cause in a sheet above the photos, with the way on it offers. */
  private async showProblem(error: unknown): Promise<void> {
    const view = aiImportProblemView(aiImportProblem(error));
    const settings = this.settings();
    const action = await AiImportProblemSheetComponent.ask(
      this.modalController,
      this.tabletLayout.tablet(),
      { ...view, kept: view.kept && !this.empty() },
      this.text(view.title),
      {
        provider: this.text(aiProviderNameKey(settings.ai_provider)),
        model: settings.cloud_ai_model,
      },
    );
    switch (action) {
      case 'retry':
        await this.analyse();
        return;
      case 'camera':
        if (!this.full() && (await this.take())) {
          return;
        }
        break;
      case 'manual':
        this.end({
          kind: 'manual',
          photos: this.attach() ? this.shots() : [],
          ...(this.pageUrl() ? { url: this.pageUrl() } : {}),
        });
        return;
      case 'settings':
        this.end({ kind: 'settings', setting: view.setting ?? 'ai.provider' });
        return;
    }
    this.focus(() => this.startButton());
  }

  private end(outcome: AiImportOutcome): void {
    this.kept = 'photos' in outcome ? outcome.photos : [];
    this.releaseBack();
    void this.modalController.dismiss(
      outcome,
      'done',
      AiImportPage.COMPONENT_ID,
    );
  }

  /** New photos up to four, whether any came; files beyond are deleted again. */
  private added(paths: readonly string[]): boolean {
    const room = AI_IMPORT_MAX_PHOTOS - this.shots().length;
    const taken = paths.slice(0, Math.max(room, 0));
    void this.deletePhotos(paths.slice(taken.length));
    if (taken.length === 0) {
      return false;
    }
    this.shots.update((shots) => [...shots, ...taken]);
    this.announcer.announce(
      this.text('AI_IMPORT_PHOTO_ADDED', {
        n: this.number(this.shots().length),
      }),
    );
    this.focus('#ai-import-photos');
    return true;
  }

  /** Through the photo service, which keeps a file a stored entry refers to. */
  private async deletePhotos(paths: readonly string[]): Promise<void> {
    for (const path of paths) {
      await this.uiImage.deletePhoto(this, path);
    }
  }

  private number(value: number): string {
    return numberText(value, this.language(), { max: 0 });
  }

  private track(action: string): void {
    this.uiAnalytics.trackEvent(BEAN_TRACKING.TITLE, action);
  }

  private focus(target: string | (() => HTMLElement | null)): void {
    const find =
      typeof target === 'string'
        ? () => this.host.nativeElement.querySelector<HTMLElement>(target)
        : target;
    focusAfterRender(this.injector, find);
  }

  private removeButton(index: number): HTMLElement | null {
    const buttons =
      this.host.nativeElement.querySelectorAll<HTMLElement>('button.remove');
    return buttons[Math.min(index, buttons.length - 1)] ?? null;
  }

  private takeButton(): HTMLElement | null {
    return this.host.nativeElement.querySelector<HTMLElement>(
      'app-empty-state ion-button, app-empty-state button',
    );
  }

  private startButton(): HTMLElement | null {
    return this.host.nativeElement.querySelector<HTMLElement>(
      'ion-footer ion-button.start',
    );
  }
}
