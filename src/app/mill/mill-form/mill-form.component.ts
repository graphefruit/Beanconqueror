import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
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
  required,
  requiredError,
  validate,
} from '@angular/forms/signals';

import {
  IonButton,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonTextarea,
  IonToggle,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  chevronDownOutline,
  closeOutline,
  documentTextOutline,
} from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { Mill } from '../../../classes/mill/mill';
import { storedOrReported } from '../../../classes/storedOrReported';
import { HeaderComponent } from '../../../components/header/header.component';
import { PhotoAddComponent } from '../../../components/photo-add/photo-add.component';
import { largeTextOfApp } from '../../../components/ui/cell-grid/large-text';
import { CellComponent } from '../../../components/ui/cell/cell.component';
import { CHOSEN_ROLE } from '../../../components/ui/choice-sheet/choice-sheet.component';
import { DetailHeadComponent } from '../../../components/ui/detail/detail-head.component';
import { HeadTypingDirective } from '../../../components/ui/detail/head-typing.directive';
import { HeadSaveComponent } from '../../../components/ui/head-save/head-save.component';
import { MoreRowComponent } from '../../../components/ui/more-row/more-row.component';
import { sheetFrame } from '../../../components/ui/sheet/open-sheet';
import { StepperComponent } from '../../../components/ui/stepper/stepper.component';
import { ThumbComponent } from '../../../components/ui/thumb/thumb.component';
import MILL_TRACKING from '../../../data/tracking/millTracking';
import TrackContentImpression from '../../../data/tracking/trackContentImpression/trackContentImpression';
import { IGrindScale, IMill, IMillBurr } from '../../../interfaces/mill/iMill';
import { Announcer } from '../../../services/a11y/announcer.service';
import {
  isBlank,
  RequiredFields,
} from '../../../services/a11y/required-fields.service';
import { appText } from '../../../services/i18n/app-language';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIImage } from '../../../services/uiImage';
import { UIToast } from '../../../services/uiToast';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { changedFields } from '../../../stores/core/changed-fields';
import { DeepReadonly } from '../../../stores/core/read-only';
import { burrUses } from '../../../stores/mills/burr-rules';
import { hasGrinderModel } from '../../../stores/mills/grinder-view-rules';
import {
  millFormFacts,
  millFormLine,
  millIllustration,
  millKind,
} from '../../../stores/mills/mill-card-rules';
import { MillCommands } from '../../../stores/mills/mill-commands';
import {
  millDraft,
  savedMill,
  withModel,
} from '../../../stores/mills/mill-form-rules';
import { modelPreset } from '../../../stores/mills/mill-models';
import { hasAdjustableFeed, scaleFit } from '../../../stores/mills/mill-rules';
import {
  injectEquipmentForm,
  openFormModal,
} from '../../equipment/equipment-form';
import { focusSetting, whenShown } from '../../settings/group/focus-setting';
import { announceStep } from '../../settings/group/open-choice';
import { askRebuilt } from './ask-rebuilt';
import { MillBurrsComponent } from './mill-burrs.component';
import {
  MillModelSheetComponent,
  OTHER_MODEL,
} from './mill-model-sheet.component';
import { MillScaleComponent } from './mill-scale.component';

const MODEL_ROW_ID = 'mill-form-model';
/** Rounds per minute a grinder can be set to. */
const MAX_SPEED = 5000;

/**
 * The field a value of the grinder detail opens the form at: the scale, the
 * speed, bean feed or timer switch, or the row of burrs `burr:<uuid>`.
 */
export type MillFormFocus =
  'scale' | 'speed' | 'feed' | 'timer' | `burr:${string}`;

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
  host: { class: 'bq-page', '[class.bq-large]': 'large()' },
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
    HeaderComponent,
    HeadSaveComponent,
    HeadTypingDirective,
    DetailHeadComponent,
    CellComponent,
    ThumbComponent,
    FormField,
    PhotoAddComponent,
    StepperComponent,
    MillScaleComponent,
    MillBurrsComponent,
    MoreRowComponent,
    IonButton,
    IonContent,
    IonHeader,
    IonIcon,
    IonItem,
    IonTextarea,
    IonToggle,
  ],
  styleUrl: './mill-form.component.scss',
  templateUrl: './mill-form.component.html',
})
export class MillFormComponent implements OnInit {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly modalController = inject(ModalController);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly translate = inject(TranslateService);
  private readonly t = appText();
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
   * once it closes, with the uuid of a grinder that was added.
   */
  public static async open(
    modalController: ModalController,
    props: {
      mill?: DeepReadonly<IMill>;
      focus?: MillFormFocus;
      hideToastMessage?: boolean;
    },
  ): Promise<string | undefined> {
    const { data } = await openFormModal<string>(
      modalController,
      MillFormComponent,
      props,
    );
    return data;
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
  protected readonly maxSpeed = MAX_SPEED;
  protected readonly draft = linkedSignal(() => millDraft(this.mill()));
  protected readonly millForm = form(this.draft, (path) => {
    required(path.name);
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
  /** What came from the model; only some have a bean feed. */
  protected readonly takenText = computed(() =>
    hasAdjustableFeed(modelPreset(this.draft().model))
      ? 'MILL_MODEL_TAKEN_FEED'
      : 'MILL_MODEL_TAKEN',
  );

  protected readonly large = largeTextOfApp();
  protected readonly head = viewChild.required(DetailHeadComponent);
  private readonly content = viewChild.required(IonContent);
  protected readonly title = computed(() =>
    this.mill() ? 'EDIT_MILL' : 'ADD_MILL',
  );
  protected readonly name = computed(() => this.draft().name.trim());
  /** The first photo, which the photo field tells of as it changes. */
  protected readonly cover = linkedSignal<string | undefined>(
    () => this.photos().attachments[0],
  );
  protected readonly drawing = computed(() =>
    millIllustration(millKind(this.draft().model)),
  );
  protected readonly headLines = computed(() => [
    millFormLine(this.draft(), this.t),
  ]);
  /** What the line can say, whose room is kept while the name is typed. */
  protected readonly headRoom = computed(() =>
    millFormFacts(this.draft().model, this.t),
  );
  protected readonly nameMissing = computed(() => {
    const name = this.millForm.name();
    return name.touched() && name.invalid();
  });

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
  protected readonly modelName = computed(
    () =>
      modelPreset(this.draft().model)?.name ??
      this.t('MILL_MODEL_OTHER_GRINDER'),
  );
  private readonly equipment = injectEquipmentForm({
    initial: () => ({
      draft: millDraft(this.mill()),
      photos: this.mill()?.attachments ?? [],
    }),
    current: () => ({
      draft: this.draft(),
      photos: this.photos().attachments,
    }),
    closed: this.closed,
    photos: () => this.photos(),
  });
  /** Beside the list: its title and headings are a level lower. */
  protected readonly inPane = !this.equipment.hostModal;
  protected readonly sectionLevel = this.inPane ? 3 : null;
  protected readonly saving = this.equipment.saving;
  protected readonly saved = this.equipment.saved;

  protected readonly openedBurr = computed(() => {
    const focus = this.focus();
    return focus?.startsWith('burr:') ? focus.slice(5) : undefined;
  });

  public constructor() {
    addIcons({ chevronDownOutline, closeOutline, documentTextOutline });
    // In a modal, Ionic moves the focus to the modal once it is presented
    // (ionViewDidEnter); beside the list nothing does.
    afterNextRender(() => {
      if (this.inPane) {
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
    if (!focus && this.inPane) {
      const title =
        this.host.nativeElement.querySelector<HTMLElement>('#mill-form-title');
      if (title) {
        await whenShown(title);
        title.focus();
      }
    } else if (focus === 'scale') {
      const section = this.host.nativeElement.querySelector<HTMLElement>(
        'app-mill-scale section',
      );
      if (section) {
        await whenShown(section);
      }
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
    return this.equipment.guard.confirmDismiss();
  }

  /** Beside the list: whether another grinder may replace the form. */
  public confirmLeave(): Promise<boolean> {
    return this.equipment.guard.confirmLeave();
  }

  protected toTop(): void {
    void this.content().scrollToTop(300);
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
   * form, which stays with its changes; they are changed one by one there.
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
      ...sheetFrame(this.tabletLayout.tablet()),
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
          this.translate.instant(this.takenText()) as string,
        );
      }
    }
    this.host.nativeElement
      .querySelector<HTMLElement>(`#${MODEL_ROW_ID}`)
      ?.focus();
  }

  protected save(): Promise<void> {
    return this.equipment.run(() => this.store());
  }

  private async store(): Promise<void> {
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
    let added: string | undefined;
    const saved = await storedOrReported(this.uiAlert, async () => {
      if (stored) {
        return this.millCommands.edit(
          stored.config.uuid,
          changedFields<Partial<IMill>>(stored as IMill, {
            ...fields,
            attachments,
          }),
        );
      }
      added = await this.millCommands.add({ ...fields, attachments });
      return added !== undefined;
    });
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
      // The wizard for its Bluetooth grinder follows, and ends with a message of its own.
      if (!this.hideToastMessage() && !hasGrinderModel(fields)) {
        void this.uiToast.showInfoToast('TOAST_MILL_ADDED_SUCCESSFULLY');
      }
    }
    await this.equipment.leave(true, added);
  }

  private askRebuilt(stored: DeepReadonly<IMill>) {
    return askRebuilt(
      this.modalController,
      {
        tablet: this.tabletLayout.tablet(),
        language: this.translate.getCurrentLang() ?? 'en',
        text: (key, params) => this.translate.instant(key, params) as string,
      },
      {
        mill: stored,
        brews: this.millBrews(),
        scale: this.draft().grind_scale,
        hasBurrs: this.draft().burrs.length > 0,
      },
    );
  }
}
