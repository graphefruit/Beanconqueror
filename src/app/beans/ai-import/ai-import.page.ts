import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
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
  IonSpinner,
  IonToggle,
  IonToolbar,
  ModalController,
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { cameraOutline, closeOutline, trashOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { errorSummary } from '../../../classes/log/logSummary';
import { AsyncImageComponent } from '../../../components/async-image/async-image.component';
import { largeTextOf } from '../../../components/ui/cell-grid/large-text';
import { EmptyStateComponent } from '../../../components/ui/empty-state/empty-state.component';
import { SaveLineComponent } from '../../../components/ui/save-line/save-line.component';
import BEAN_TRACKING from '../../../data/tracking/beanTracking';
import { IBean } from '../../../interfaces/bean/iBean';
import { Announcer } from '../../../services/a11y/announcer.service';
import { focusAfterRender } from '../../../services/a11y/focus-when-shown';
import { CameraOcrService } from '../../../services/aiBeanImport/camera-ocr.service';
import { CloudAIBeanImportService } from '../../../services/aiBeanImport/cloud-ai-bean-import.service';
import { OnDeviceAIBeanImportService } from '../../../services/aiBeanImport/on-device-ai-bean-import.service';
import { dismissOnHardwareBack } from '../../../services/discardGuard/dismiss-on-hardware-back';
import { appText } from '../../../services/i18n/app-language';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIImage } from '../../../services/uiImage';
import { UILog } from '../../../services/uiLog';
import { UIToast } from '../../../services/uiToast';
import {
  AI_IMPORT_MAX_PHOTOS,
  aiImportProblem,
  aiImportProblemView,
  AiImportStage,
  aiImportSteps,
  aiProviderNameKey,
} from '../../../stores/beans/bean-ai-import-rules';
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
      readonly photoCount: number;
    }
  /** "Fill in by hand": an empty form with the photos to attach. */
  | { readonly kind: 'manual'; readonly photos: readonly string[] }
  /** The settings of the import, at the setting to fix. */
  | { readonly kind: 'settings'; readonly setting: string };

/**
 * The photos of an AI import (V8): the label in two columns, each photo with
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
    IonContent,
    IonFooter,
    IonSpinner,
    IonToggle,
    AsyncImageComponent,
    EmptyStateComponent,
    SaveLineComponent,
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
  private readonly cameraOcr = inject(CameraOcrService);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly text = appText();

  /** The photo the camera took on the way in; none when it was closed. */
  public readonly photos = input<readonly string[]>([]);

  protected readonly shots = linkedSignal(() => [...this.photos()]);
  protected readonly attach = signal(true);
  /** The step under way while the page waits; none while it shows the photos. */
  protected readonly stage = signal<AiImportStage | undefined>(undefined);
  protected readonly large = largeTextOf(() => this.host.nativeElement);

  private readonly cloud = computed(() =>
    isCloudAiProvider(this.settings().ai_provider),
  );
  protected readonly tiles = computed(() => {
    const count = this.shots().length;
    return this.shots().map((path, index) => ({
      path,
      index,
      params: { n: index + 1, count },
    }));
  });
  protected readonly empty = computed(() => this.shots().length === 0);
  protected readonly full = computed(
    () => this.shots().length >= AI_IMPORT_MAX_PHOTOS,
  );
  protected readonly counted = computed(() => ({
    n: this.shots().length,
    max: AI_IMPORT_MAX_PHOTOS,
  }));
  protected readonly steps = computed(() => {
    const stage = this.stage();
    return stage ? aiImportSteps(!this.cloud(), stage) : [];
  });
  protected readonly waitHint = computed(() =>
    this.cloud() ? 'AI_IMPORT_WAIT_CLOUD_HINT' : 'AI_IMPORT_WAIT_DEVICE_HINT',
  );

  /** Counts the analyses; one that is not the last one started was cancelled. */
  private runs = 0;
  private abort: AbortController | undefined;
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
    addIcons({ cameraOutline, closeOutline, trashOutline });
    this.destroyRef.onDestroy(() => {
      this.runs++;
      this.abort?.abort();
      const left = this.shots().filter((path) => !this.kept.includes(path));
      if (left.length > 0) {
        void this.cameraOcr.cleanupPhotos(left);
      }
    });
  }

  /** Opens the page with the photo taken on the way in; resolves how it ended. */
  public static async open(
    modalController: ModalController,
    photos: readonly string[],
  ): Promise<AiImportOutcome | undefined> {
    const modal = await modalController.create({
      component: AiImportPage,
      id: AiImportPage.COMPONENT_ID,
      componentProps: { photos },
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

  /** "Take photo" of the empty page, and "New photo" of a sheet. */
  protected async take(): Promise<void> {
    try {
      this.added([await this.uiImage.takePhoto()]);
    } catch (error) {
      this.uiImage.reportPhotoNotAdded(error);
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

  /** The tile "Add photo": the same choice as the photos of a form. */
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
      {
        until: this.destroyRef,
        above:
          this.host.nativeElement.querySelector<HTMLElement>('ion-footer') ??
          undefined,
      },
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
    await this.cameraOcr.cleanupPhotos([path]);
  }

  /** "Start analysis": the page waits with its steps until the bean is read. */
  protected async analyse(): Promise<void> {
    const photos = this.shots();
    if (photos.length === 0 || this.stage()) {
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
    progress('read');
    this.announcer.announce(this.text('AI_IMPORT_WAIT_TITLE'));
    this.focus('#ai-import-wait');
    try {
      const bean = cloud
        ? await this.cloudImport.extractBeanDataFromImages(
            [...photos],
            progress,
            abort.signal,
          )
        : await this.deviceImport.extractBeanDataFromImages(
            [...photos],
            progress,
          );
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
      this.end({ kind: 'bean', bean, photos: kept, photoCount: photos.length });
    } catch (error) {
      if (run !== this.runs) {
        return;
      }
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
      await this.showProblem(error);
    }
  }

  /** "Cancel" while waiting: back to the photos, which stay. */
  protected cancelAnalysis(): void {
    this.runs++;
    this.abort?.abort();
    this.stage.set(undefined);
    this.announcer.announce(this.text('AI_IMPORT_CANCELLED'));
    this.focus(() => this.startButton());
  }

  /** The cause in a sheet above the photos, with the way on it offers. */
  private async showProblem(error: unknown): Promise<void> {
    const view = aiImportProblemView(aiImportProblem(error));
    const settings = this.settings();
    const action = await AiImportProblemSheetComponent.ask(
      this.modalController,
      this.tabletLayout.tablet(),
      view,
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
        if (!this.full()) {
          await this.take();
          return;
        }
        break;
      case 'manual':
        this.end({ kind: 'manual', photos: this.attach() ? this.shots() : [] });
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

  /** New photos up to four; files beyond are deleted again. */
  private added(paths: readonly string[]): void {
    const room = AI_IMPORT_MAX_PHOTOS - this.shots().length;
    const taken = paths.slice(0, Math.max(room, 0));
    const over = paths.slice(taken.length);
    if (over.length > 0) {
      void this.cameraOcr.cleanupPhotos([...over]);
    }
    if (taken.length === 0) {
      return;
    }
    this.shots.update((shots) => [...shots, ...taken]);
    this.announcer.announce(
      this.text('AI_IMPORT_PHOTO_ADDED', { n: this.shots().length }),
    );
    this.focus('#ai-import-photos');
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
      'app-save-line ion-button',
    );
  }
}
