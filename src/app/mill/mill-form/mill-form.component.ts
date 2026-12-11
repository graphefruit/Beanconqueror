import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  OnInit,
  output,
  signal,
  viewChild,
} from '@angular/core';
import {
  form,
  FormField,
  provideSignalFormsConfig,
  requiredError,
  validate,
} from '@angular/forms/signals';

import {
  IonButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonModalToken,
  IonTextarea,
  IonTitle,
  IonToggle,
  IonToolbar,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronDownOutline, closeOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { Mill } from '../../../classes/mill/mill';
import { storedOrReported } from '../../../classes/storedOrReported';
import { PhotoAddComponent } from '../../../components/photo-add/photo-add.component';
import { CHOSEN_ROLE } from '../../../components/ui/choice-sheet/choice-sheet.component';
import { StepperComponent } from '../../../components/ui/stepper/stepper.component';
import MILL_TRACKING from '../../../data/tracking/millTracking';
import TrackContentImpression from '../../../data/tracking/trackContentImpression/trackContentImpression';
import { IGrindScale, IMill, IMillBurr } from '../../../interfaces/mill/iMill';
import { Announcer } from '../../../services/a11y/announcer.service';
import {
  isBlank,
  RequiredFields,
} from '../../../services/a11y/required-fields.service';
import { injectDiscardGuard } from '../../../services/discardGuard/discard-guard';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIImage } from '../../../services/uiImage';
import { UIToast } from '../../../services/uiToast';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../../stores/core/read-only';
import {
  burrUses,
  installedBurr,
  NewBurr,
  scaleChangeQuestion,
} from '../../../stores/mills/burr-rules';
import { grindScaleOf } from '../../../stores/mills/grind-scale';
import { MillCommands } from '../../../stores/mills/mill-commands';
import {
  millDraft,
  savedMill,
  scaleSummary,
  withModel,
} from '../../../stores/mills/mill-form-rules';
import { modelPreset } from '../../../stores/mills/mill-models';
import { scaleFit } from '../../../stores/mills/mill-rules';
import { focusSetting, whenShown } from '../../settings/group/focus-setting';
import { announceStep } from '../../settings/group/open-choice';
import { MillBurrsComponent } from './mill-burrs.component';
import {
  MillModelSheetComponent,
  OTHER_MODEL,
} from './mill-model-sheet.component';
import {
  ANSWERED_ROLE,
  MillRebuiltSheetComponent,
  RebuiltChoice,
} from './mill-rebuilt-sheet.component';
import { MillScaleComponent } from './mill-scale.component';

const MODEL_ROW_ID = 'mill-form-model';

/**
 * The field a value of the grinder detail opens the form at: the scale, the
 * speed or timer switch, or the row of burrs `burr:<uuid>`.
 */
export type MillFormFocus = 'scale' | 'speed' | 'timer' | `burr:${string}`;

/**
 * New grinder and edit grinder in one form, the pilot of Signal
 * Forms. It is the same form in a modal on a phone and beside the list on a
 * wide tablet: in a modal it closes the modal, elsewhere it says `closed`.
 * Closing with changes asks first (DiscardGuard). Nothing is written before
 * "Save", which writes once; when the app pauses, the draft stays in the
 * form and nothing is written (R9).
 */
@Component({
  selector: 'app-mill-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  providers: [
    // Ionic copies the ng- classes of a field into the ion- classes that show
    // its error text, and drops ion- classes it did not copy.
    provideSignalFormsConfig({
      classes: {
        'ng-invalid': (field) => field.state().invalid(),
        'ng-touched': (field) => field.state().touched(),
      },
    }),
  ],
  imports: [
    TranslatePipe,
    FormField,
    PhotoAddComponent,
    StepperComponent,
    MillScaleComponent,
    MillBurrsComponent,
    IonButton,
    IonButtons,
    IonContent,
    IonFooter,
    IonHeader,
    IonIcon,
    IonInput,
    IonItem,
    IonLabel,
    IonList,
    IonTextarea,
    IonTitle,
    IonToggle,
    IonToolbar,
  ],
  styleUrl: './mill-form.component.scss',
  templateUrl: './mill-form.component.html',
})
export class MillFormComponent implements OnInit {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  // Not `modal`: Ionic reserves that name on the component of a modal.
  private readonly hostModal = inject(IonModalToken, { optional: true });
  private readonly modalController = inject(ModalController);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly translate = inject(TranslateService);
  private readonly announcer = inject(Announcer);
  private readonly requiredFields = inject(RequiredFields);
  private readonly millCommands = inject(MillCommands);
  private readonly usage = inject(BrewUsageStore);
  private readonly uiImage = inject(UIImage);
  private readonly uiToast = inject(UIToast);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiAnalytics = inject(UIAnalytics);
  protected readonly announce = announceStep();

  public static readonly COMPONENT_ID = 'mill-form';

  /**
   * The form as a full screen modal; it guards its own closing. Resolves
   * once it closes.
   */
  public static async open(
    modalController: ModalController,
    props: {
      mill?: DeepReadonly<IMill>;
      focus?: MillFormFocus;
      hideToastMessage?: boolean;
    },
  ): Promise<void> {
    const modal = await modalController.create({
      component: MillFormComponent,
      id: MillFormComponent.COMPONENT_ID,
      componentProps: props,
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  /** The grinder to edit; none for a new one. */
  public readonly mill = input<DeepReadonly<IMill> | undefined>(undefined);
  /** The field that takes focus once the form is shown. */
  public readonly focus = input<MillFormFocus | undefined>(undefined);
  /** The welcome screen says itself that the grinder was added. */
  public readonly hideToastMessage = input(false);
  /** The form is done, `true` when it saved. */
  public readonly closed = output<boolean>();

  protected readonly modelRowId = MODEL_ROW_ID;
  /** Beside the list, below the title of the page. */
  protected readonly headingLevel = this.hostModal ? 1 : 2;
  protected readonly draft = linkedSignal(() => millDraft(this.mill()));
  protected readonly millForm = form(this.draft, (path) => {
    // Only spaces are no name either.
    validate(path.name, ({ value }) =>
      isBlank(value()) ? requiredError() : undefined,
    );
  });
  /**
   * The photo field puts its photos on this entry. With the id of the stored
   * grinder it leaves the files of removed photos to the save, so a cancelled
   * form keeps them.
   */
  protected readonly photos = linkedSignal(() => {
    const entry = new Mill();
    entry.config.uuid = this.mill()?.config.uuid ?? '';
    entry.attachments = [...(this.mill()?.attachments ?? [])];
    return entry;
  });
  protected readonly modelTaken = signal(false);

  private readonly scaleSection = viewChild<MillScaleComponent>('scale');

  /** The stored brews of the grinder, from the index of the brews. */
  private readonly millBrews = computed(() => {
    const uuid = this.mill()?.config.uuid;
    return uuid ? this.usage.storedBrewsOf('mill', uuid) : [];
  });
  protected readonly hasBrews = computed(() => this.millBrews().length > 0);
  protected readonly storedIds = computed(
    () => new Set((this.mill()?.burrs ?? []).map((burr) => burr.config.uuid)),
  );
  protected readonly burrMill = computed(() => {
    const draft = this.draft();
    return {
      grind_scale: draft.grind_scale,
      burrs: draft.burrs,
      config: this.mill()?.config ?? { uuid: '', unix_timestamp: 0 },
    };
  });
  protected readonly uses = computed(() =>
    burrUses(this.millBrews(), this.burrMill()),
  );
  protected readonly installed = computed(
    () => installedBurr(this.burrMill(), this.uses())?.config.uuid,
  );
  /** How the old grind sizes, of all burrs, fit the scale. */
  protected readonly fit = computed(() =>
    this.hasBrews()
      ? scaleFit(this.millBrews(), this.draft().grind_scale)
      : null,
  );
  /** "More fields" was opened, so a grinder without burrs can get some. */
  private readonly moreShown = signal(false);
  protected readonly showBurrs = computed(
    () => this.draft().burrs.length > 0 || this.moreShown(),
  );
  /** The model of the grinder with its scale, for the scale section. */
  protected readonly model = computed(() => {
    const preset = modelPreset(this.draft().model);
    return preset
      ? { name: preset.name, scale: preset.grind_scale }
      : undefined;
  });
  protected readonly storedKind = computed(() => {
    const mill = this.mill();
    return mill ? grindScaleOf(mill).kind : undefined;
  });
  protected readonly modelName = computed(
    () =>
      modelPreset(this.draft().model)?.name ??
      (this.translate.instant('MILL_MODEL_OTHER_GRINDER') as string),
  );
  private readonly initial = computed(() => ({
    draft: JSON.stringify(millDraft(this.mill())),
    photos: JSON.stringify(this.mill()?.attachments ?? []),
  }));
  private readonly guard = injectDiscardGuard({
    question: 'PAGE_MILL_DISCARD_CONFIRM',
    changed: () =>
      JSON.stringify(this.draft()) !== this.initial().draft ||
      JSON.stringify(this.photos().attachments) !== this.initial().photos,
    close: () => this.leave(false),
  });

  protected readonly openedBurr = computed(() => {
    const focus = this.focus();
    return focus?.startsWith('burr:') ? focus.slice(5) : undefined;
  });

  public constructor() {
    addIcons({ chevronDownOutline, closeOutline });
    // Only when the form goes away or takes another grinder: beside the list
    // it stays on a tab change even after "discard", and may still be saved.
    // A saved photo is kept, as a stored entry refers to it.
    effect((onCleanup) => {
      const photos = this.photos();
      onCleanup(() => void this.uiImage.deleteAddedPhotos(photos));
    });
    // In a modal, Ionic moves the focus to the modal once it is presented
    // (ionViewDidEnter); beside the list nothing does.
    afterNextRender(() => {
      if (!this.hostModal) {
        void this.focusField();
      }
    });
  }

  public ionViewDidEnter(): void {
    void this.focusField();
  }

  public ngOnInit(): void {
    this.uiAnalytics.trackEvent(
      MILL_TRACKING.TITLE,
      this.mill() ? MILL_TRACKING.ACTIONS.EDIT : MILL_TRACKING.ACTIONS.ADD,
    );
  }

  /**
   * Puts focus on the field `focus` names; beside the list without one on
   * the title, so the form that took the place of the detail is read.
   */
  private async focusField(): Promise<void> {
    const focus = this.focus();
    if (!focus && !this.hostModal) {
      const title =
        this.host.nativeElement.querySelector<HTMLElement>('#mill-form-title');
      if (title) {
        await whenShown(title);
        title.focus();
      }
    } else if (focus === 'scale') {
      this.scaleSection()?.focus();
    } else if (focus) {
      const id = this.openedBurr()
        ? `mill-burr-${this.openedBurr()}`
        : `mill-form-${focus}`;
      await focusSetting(this.host.nativeElement, id);
    }
  }

  /** "×", Android back and Escape: asks first when something changed. */
  public close(): Promise<void> {
    return this.guard.confirmDismiss();
  }

  /** Beside the list: whether another grinder may replace the form. */
  public confirmLeave(): Promise<boolean> {
    return this.guard.confirmLeave();
  }

  protected setScale(grind_scale: IGrindScale): void {
    this.draft.update((draft) => ({ ...draft, grind_scale }));
  }

  protected setSpeed(key: 'min' | 'max', value: number | null): void {
    if (value !== null) {
      this.draft.update((draft) => ({
        ...draft,
        speed_range: { ...draft.speed_range, [key]: value },
      }));
    }
  }

  /** "More fields": the row gives way to the burrs, which take the focus. */
  protected showMore(): void {
    this.moreShown.set(true);
    afterNextRender(
      () =>
        this.host.nativeElement
          .querySelector<HTMLElement>('#mill-burrs-title')
          ?.focus(),
      { injector: this.injector },
    );
  }

  protected setBurrs(burrs: IMillBurr[]): void {
    this.draft.update((draft) => ({ ...draft, burrs }));
  }

  /**
   * The brews whose grind size does not fit the scale being set, over the
   * form, which stays with its changes; they are changed one by one there
   * (V4 K10 §4).
   */
  protected async showUnfit(): Promise<void> {
    const mill = this.mill();
    if (!mill) {
      return;
    }
    // Loaded here: the brew helper leads back to this form through the brew
    // form, a cycle a static import would close at start.
    const { UIBrewHelper } = await import('../../../services/uiBrewHelper');
    await this.injector
      .get(UIBrewHelper)
      .showAssociatedBrews(mill.config.uuid, 'mill', {
        narrowing: { unfitting: this.draft().grind_scale },
        label: `${mill.name} · ${this.translate.instant('MILL_SCALE_UNFIT_FILTER') as string}`,
      });
  }

  protected async chooseModel(): Promise<void> {
    const sheet = await this.modalController.create({
      component: MillModelSheetComponent,
      cssClass: 'bq-sheet',
      ...(this.tabletLayout.tablet()
        ? {}
        : { breakpoints: [0, 1], initialBreakpoint: 1 }),
      componentProps: { value: this.draft().model },
    });
    await sheet.present();
    const { data, role } = await sheet.onWillDismiss<string>();
    if (role === CHOSEN_ROLE && data !== undefined) {
      this.draft.update((draft) =>
        withModel(draft, data === OTHER_MODEL ? undefined : data),
      );
      this.modelTaken.set(data !== OTHER_MODEL);
      if (data !== OTHER_MODEL) {
        this.announcer.announce(
          this.translate.instant('MILL_MODEL_TAKEN') as string,
        );
      }
    }
    this.host.nativeElement
      .querySelector<HTMLElement>(`#${MODEL_ROW_ID}`)
      ?.focus();
  }

  protected async save(): Promise<void> {
    if (
      this.millForm.name().invalid() ||
      this.draft().burrs.some((burr) => isBlank(burr.name))
    ) {
      this.millForm.name().markAsTouched();
      await this.requiredFields.report(this.host.nativeElement);
      return;
    }
    const stored = this.mill();
    const rebuilt = stored ? await this.askRebuilt(stored) : null;
    if (rebuilt === undefined) {
      this.scaleSection()?.focus();
      return;
    }
    const fields = savedMill(this.draft(), stored, rebuilt ?? undefined);
    const attachments = [...this.photos().attachments];
    const saved = await storedOrReported(this.uiAlert, () =>
      stored
        ? this.millCommands.edit({
            ...(structuredClone(stored) as IMill),
            ...fields,
            attachments,
          })
        : this.millCommands.add(
            Object.assign(new Mill(), fields, { attachments }),
          ),
    );
    if (!saved) {
      return;
    }
    if (stored) {
      await this.uiImage.deleteRemovedPhotos(this.photos());
      void this.uiToast.showInfoToast('TOAST_MILL_EDITED_SUCCESSFULLY');
      this.uiAnalytics.trackEvent(
        MILL_TRACKING.TITLE,
        MILL_TRACKING.ACTIONS.EDIT_FINISH,
      );
    } else {
      this.uiAnalytics.trackContentImpression(
        TrackContentImpression.STATISTICS_GRINDER_NAME,
        fields.name,
      );
      this.uiAnalytics.trackEvent(
        MILL_TRACKING.TITLE,
        MILL_TRACKING.ACTIONS.ADD_FINISH,
        fields.name,
      );
      if (!this.hideToastMessage()) {
        void this.uiToast.showInfoToast('TOAST_MILL_ADDED_SUCCESSFULLY');
      }
    }
    await this.leave(true);
  }

  /**
   * "Rebuilt?" when the scale changed with brews made in it: the new burrs,
   * or null for none; undefined when it was cancelled, and nothing is saved.
   */
  private async askRebuilt(
    stored: DeepReadonly<IMill>,
  ): Promise<NewBurr | null | undefined> {
    const question = scaleChangeQuestion(
      this.millBrews(),
      stored,
      this.draft().grind_scale,
    );
    if (!question.ask) {
      return null;
    }
    const old = scaleSummary(
      grindScaleOf(stored),
      this.translate.getCurrentLang() ?? 'en',
    );
    const sheet = await this.modalController.create({
      component: MillRebuiltSheetComponent,
      cssClass: 'bq-sheet',
      ...(this.tabletLayout.tablet()
        ? {}
        : { breakpoints: [0, 1], initialBreakpoint: 1 }),
      componentProps: {
        brews: question.brews,
        unfitting: question.unfitting,
        oldScale: this.translate.instant(old.key, old.params) as string,
        askBaseName: this.draft().burrs.length === 0,
      },
    });
    await sheet.present();
    // After Ionic has given the focus back, so the scale can take it.
    const { data, role } = await sheet.onDidDismiss<RebuiltChoice>();
    if (role !== ANSWERED_ROLE || !data) {
      return undefined;
    }
    return data.rebuilt
      ? {
          uuid: crypto.randomUUID(),
          name: data.name,
          baseName: data.baseName,
          now: Math.floor(Date.now() / 1000),
        }
      : null;
  }

  private async leave(saved: boolean): Promise<void> {
    this.closed.emit(saved);
    await this.hostModal?.dismiss(undefined, saved ? 'saved' : 'closed');
  }
}
