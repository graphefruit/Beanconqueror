import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  OnInit,
  output,
  signal,
  untracked,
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
  IonRadio,
  IonRadioGroup,
  IonTextarea,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  basketOutline,
  chevronDownOutline,
  closeOutline,
  documentTextOutline,
  listOutline,
} from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { OrderBrewParameter } from '../../../classes/parameter/orderBrewParameter';
import { Preparation } from '../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { storedOrReported } from '../../../classes/storedOrReported';
import { HeaderComponent } from '../../../components/header/header.component';
import { PhotoAddComponent } from '../../../components/photo-add/photo-add.component';
import { CellGridComponent } from '../../../components/ui/cell-grid/cell-grid.component';
import { largeTextOfApp } from '../../../components/ui/cell-grid/large-text';
import { CellComponent } from '../../../components/ui/cell/cell.component';
import {
  ChoiceMultiSheetComponent,
  MultiChoiceResult,
} from '../../../components/ui/choice-multi-sheet/choice-multi-sheet.component';
import { ChoiceRowComponent } from '../../../components/ui/choice-row/choice-row.component';
import {
  ChoiceOption,
  CHOSEN_ROLE,
  openChosen,
} from '../../../components/ui/choice-sheet/choice-sheet.component';
import { DetailHeadComponent } from '../../../components/ui/detail/detail-head.component';
import { HeadSaveComponent } from '../../../components/ui/head-save/head-save.component';
import { MultiChipGroupComponent } from '../../../components/ui/multi-chip-group/multi-chip-group.component';
import { NoteCardComponent } from '../../../components/ui/note-card/note-card.component';
import { QuestionSheetComponent } from '../../../components/ui/question-sheet/question-sheet.component';
import { ThumbComponent } from '../../../components/ui/thumb/thumb.component';
import PREPARATION_TRACKING from '../../../data/tracking/preparationTracking';
import TrackContentImpression from '../../../data/tracking/trackContentImpression/trackContentImpression';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import {
  focusWhenShown,
  keepInPlace,
} from '../../../services/a11y/focus-when-shown';
import {
  isBlank,
  RequiredFields,
} from '../../../services/a11y/required-fields.service';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIImage } from '../../../services/uiImage';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { UIToast } from '../../../services/uiToast';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../../stores/core/read-only';
import { PreparationCommands } from '../../../stores/preparations/preparation-commands';
import { ownFieldSummary } from '../../../stores/preparations/preparation-detail-rules';
import {
  archiveHint,
  CAPTURE_PRESETS,
  CapturePreset,
  changedTools,
  draftFieldSummary,
  newPreparationDraft,
  ownFieldsOf,
  prefilledText,
  PreparationDraft,
  preparationDraft,
  presetFieldSummary,
  savedPreparation,
  suggestionChips,
  suggestionsLabel,
  toggledTool,
  toolChips,
  toolLayout,
  toolSheet,
  toolSuggestions,
  toolSummaryTexts,
  withChosenTools,
  withOwnFields,
  withPreset,
  withStoredTools,
  withType,
} from '../../../stores/preparations/preparation-form-rules';
import { styleKey } from '../../../stores/preparations/preparation-list-rules';
import {
  preparationPicture,
  toolUses,
  toolUsesAcross,
} from '../../../stores/preparations/preparation-rules';
import {
  duplicatePreparation,
  machineLink,
  typeNameKey,
} from '../../../stores/preparations/preparation-type-rules';
import {
  PreparationStore,
  toLegacyPreparation,
} from '../../../stores/preparations/preparation.store';
import {
  differentRoles,
  readSetups,
  scaleFor,
  scaleTitle,
} from '../../../stores/settings/scale-role-rules';
import { SettingsStore } from '../../../stores/settings/settings.store';
import {
  injectEquipmentForm,
  openFormModal,
} from '../../equipment/equipment-form';
import { whenShown } from '../../settings/group/focus-setting';
import { openChoice } from '../../settings/group/open-choice';
import { PreparationAddComponent } from '../preparation-add/preparation-add.component';
import { PreparationToolsComponent } from '../preparation-tools/preparation-tools.component';

const STYLES: readonly PREPARATION_STYLE_TYPE[] = [
  PREPARATION_STYLE_TYPE.POUR_OVER,
  PREPARATION_STYLE_TYPE.FULL_IMMERSION,
  PREPARATION_STYLE_TYPE.ESPRESSO,
  PREPARATION_STYLE_TYPE.PERCOLATION,
];

/** Id of the title of the form, which names its column beside the list. */
export const PREPARATION_FORM_TITLE = 'preparation-form-title';

/** Key of the message that an accessory is archived on "Save". */
const ARCHIVE_HINT = 'preparation-form-archived';

/** The names of the fields, as the brew form shows them. */
const FIELD_LABELS = new OrderBrewParameter();

/**
 * One form for adding, editing and duplicating a preparation method,
 * with Signal Forms. Adding starts from a type of the type grid and
 * asks once what the method records; a copy (`copyOf`) starts from the
 * method it copies, without its machine and photos. Closing with changes
 * asks first (DiscardGuard); nothing is written before "Save", which writes
 * once, except accessories added before their page opens. A machine type
 * goes on with connecting it.
 */
@Component({
  selector: 'app-preparation-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'bq-page',
    '[class.bq-large]': 'large()',
    '(window:pointerup)': 'released()',
    '(window:pointercancel)': 'released()',
  },
  providers: [
    provideSignalFormsConfig({
      classes: {
        'ng-invalid': (field) => field.state().invalid(),
        'ng-touched': (field) => field.state().touched(),
      },
    }),
  ],
  imports: [
    NgTemplateOutlet,
    TranslatePipe,
    HeaderComponent,
    HeadSaveComponent,
    FormField,
    PhotoAddComponent,
    MultiChipGroupComponent,
    CellComponent,
    CellGridComponent,
    ChoiceRowComponent,
    DetailHeadComponent,
    NoteCardComponent,
    ThumbComponent,
    IonButton,
    IonContent,
    IonHeader,
    IonIcon,
    IonItem,
    IonRadio,
    IonRadioGroup,
    IonTextarea,
  ],
  templateUrl: './preparation-form.component.html',
  styleUrl: './preparation-form.component.scss',
})
export class PreparationFormComponent implements OnInit {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly modalController = inject(ModalController);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly t = appText();
  private readonly language = appLanguage();
  private readonly choose = openChoice();
  private readonly requiredFields = inject(RequiredFields);
  private readonly preparations = inject(PreparationStore);
  private readonly preparationCommands = inject(PreparationCommands);
  private readonly settings = inject(SettingsStore);
  private readonly usage = inject(BrewUsageStore);
  private readonly uiPreparationHelper = inject(UIPreparationHelper);
  private readonly uiImage = inject(UIImage);
  private readonly uiToast = inject(UIToast);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiAnalytics = inject(UIAnalytics);

  public static readonly COMPONENT_ID = 'preparation-form';

  /** The form as a full screen modal; resolves once it closes. */
  public static async open(
    modalController: ModalController,
    props: {
      preparation?: DeepReadonly<IPreparation>;
      copyOf?: DeepReadonly<IPreparation>;
    },
  ): Promise<void> {
    await openFormModal(modalController, PreparationFormComponent, props);
  }

  /** The method to edit. */
  public readonly preparation = input<DeepReadonly<IPreparation> | undefined>(
    undefined,
  );
  /** The method a new one copies. */
  public readonly copyOf = input<DeepReadonly<IPreparation> | undefined>(
    undefined,
  );
  /** The type of a new method, from the type grid. */
  public readonly type = input<PREPARATION_TYPES>(
    PREPARATION_TYPES.CUSTOM_PREPARATION,
  );
  /** The welcome screen says itself that the method was added. */
  public readonly hideToastMessage = input(false);
  /** The form is done, `true` when it saved. */
  public readonly closed = output<boolean>();
  protected readonly titleId = PREPARATION_FORM_TITLE;

  protected readonly mode = computed<'new' | 'edit' | 'copy'>(() =>
    this.copyOf() ? 'copy' : this.preparation() ? 'edit' : 'new',
  );

  /** What "Save" writes onto: the stored method, the copy or a new one. */
  private readonly base = computed<DeepReadonly<IPreparation>>(() => {
    const source = this.copyOf();
    if (source) {
      return duplicatePreparation(
        source,
        this.translate.instant('PREPARATION_FORM_COPY_NAME', {
          name: source.name,
        }) as string,
        () => crypto.randomUUID(),
      );
    }
    return (
      this.preparation() ??
      (JSON.parse(JSON.stringify(new Preparation())) as IPreparation)
    );
  });

  private readonly initialDraft = computed(() =>
    this.mode() === 'new'
      ? newPreparationDraft(
          this.type(),
          this.type() === PREPARATION_TYPES.CUSTOM_PREPARATION
            ? ''
            : (this.translate.instant(typeNameKey(this.type())) as string),
        )
      : preparationDraft(this.base()),
  );
  protected readonly draft = linkedSignal(() => this.initialDraft());
  protected readonly prepForm = form(this.draft, (path) => {
    required(path.name);
    validate(path.name, ({ value }) =>
      isBlank(value()) ? requiredError() : undefined,
    );
  });
  /**
   * The photo field puts its photos on this entry. With the id of the stored
   * method it leaves the files of removed photos to the save.
   */
  protected readonly photos = linkedSignal(() => {
    const entry = new Preparation();
    entry.config.uuid = this.preparation()?.config.uuid ?? '';
    entry.attachments = [...(this.preparation()?.attachments ?? [])];
    return entry;
  });

  /** The stored method as it is now; the fields dialog writes it directly. */
  private readonly stored = computed(() => {
    const uuid = this.preparation()?.config.uuid;
    return uuid
      ? this.preparations.entries().find((entry) => entry.config.uuid === uuid)
      : undefined;
  });
  private readonly storedIds = computed(
    () => new Set((this.stored()?.tools ?? []).map((tool) => tool.config.uuid)),
  );
  /** The other methods and, by tool, the brews made with it. */
  private readonly others = computed(() => {
    const uuid = this.preparation()?.config.uuid;
    const methods = this.preparations
      .entries()
      .filter((entry) => entry.config.uuid !== uuid);
    const uses = toolUsesAcross(methods, (method) =>
      this.usage.storedBrewsOf('method_of_preparation', method),
    );
    return { methods, uses };
  });
  private readonly suggestions = computed(() =>
    toolSuggestions(
      this.draft().style_type,
      this.others().methods,
      this.draft().tools,
      this.others().uses,
    ),
  );
  protected readonly chips = computed(() => toolChips(this.draft().tools));
  protected readonly suggestedTools = computed(() =>
    suggestionChips(this.suggestions(), this.t),
  );
  protected readonly suggestedToolsLabel = computed(() =>
    suggestionsLabel(this.draft().name, this.typeName(), this.t),
  );
  protected readonly toolsAsRow = computed(
    () => toolLayout(this.chips().length) === 'row',
  );
  protected readonly toolTexts = computed(() =>
    toolSummaryTexts(this.draft().tools, this.suggestions(), this.t),
  );
  protected readonly noTools = computed(
    () => !this.chips().some((chip) => chip.pressed),
  );
  /** How high the section of accessories stays at least, in px. */
  protected readonly toolsFloor = signal(0);
  /** By tool of the stored method, the brews made with it. */
  private readonly storedUses = computed(() => {
    const stored = this.stored();
    return stored
      ? toolUses(
          stored,
          this.usage.storedBrewsOf('method_of_preparation', stored.config.uuid),
        )
      : new Map<string, number>();
  });

  protected readonly large = largeTextOfApp();
  protected readonly head = viewChild.required(DetailHeadComponent);
  private readonly content = viewChild.required(IonContent);
  /** A field of words has the focus: the name in the head keeps to one line. */
  protected readonly inWords = signal(false);
  protected readonly pressed = signal(false);
  /**
   * The name unfolds once the finger that has left the field is up again, as it moves the
   * key below it.
   */
  protected readonly typing = linkedSignal<boolean, boolean>({
    source: () => this.inWords() || this.pressed(),
    computation: (held, before) =>
      held && (untracked(this.inWords) || !!before?.value),
  });
  protected readonly name = computed(() => this.draft().name.trim());
  /** The first photo, which the photo field tells of as it changes. */
  protected readonly cover = linkedSignal<string | undefined>(
    () => this.photos().attachments[0],
  );
  protected readonly picture = computed(() => ({
    ...preparationPicture(this.draft().type),
    photo: this.cover(),
  }));
  /** "V60 · Pour-over", without the type where the name says it. */
  protected readonly headLines = computed(() => [
    [
      ...(['', this.typeName()].includes(this.name()) ? [] : [this.typeName()]),
      this.styleName(),
    ],
  ]);
  protected readonly nameMissing = computed(() => {
    const name = this.prepForm.name();
    return name.touched() && name.invalid();
  });
  protected readonly typeName = computed(
    () => this.translate.instant(typeNameKey(this.draft().type)) as string,
  );
  protected readonly styleName = computed(
    () => this.translate.instant(styleKey(this.draft().style_type)) as string,
  );
  /**
   * With two scales by brewing style, the scale the style takes, so that
   * e.g. "Own method = espresso" shows already when the method is made.
   */
  protected readonly styleScale = computed(() => {
    const settings = this.settings.settings();
    const setups = readSetups(settings);
    const setup = differentRoles(setups)
      ? scaleFor(this.draft().style_type, setups)
      : undefined;
    return setup ? scaleTitle(settings, setup.id) : '';
  });
  /** "Preparation style, Espresso, Scale Bookoo Themis". */
  protected readonly styleLabel = computed(() => {
    const scaleName = this.styleScale();
    return this.t(
      scaleName === ''
        ? 'PREPARATION_FORM_STYLE_SCREEN_READER'
        : 'PREPARATION_FORM_STYLE_SCALE_SCREEN_READER',
      { styleName: this.styleName(), scaleName },
    );
  });
  protected readonly title = computed(() =>
    this.mode() === 'new' ? 'ADD_PREPARATION' : 'PREPARATION_FORM_EDIT_TITLE',
  );

  /** The rows of "What do you record?": each preset with its fields. */
  protected readonly presets = computed(() => {
    const { style_type, preset: chosen, fields } = this.draft();
    const template = this.settings.settings();
    return CAPTURE_PRESETS.map((preset) => {
      const name = this.t(`PREPARATION_FORM_PRESET_${preset.toUpperCase()}`);
      const adjusted = preset === chosen && fields !== undefined;
      const { inForm } = adjusted
        ? this.ofDraft()
        : presetFieldSummary(preset, style_type, template);
      return {
        value: preset,
        title: adjusted
          ? this.t('PREPARATION_FORM_PRESET_ADJUSTED', { preset: name })
          : name,
        count: this.t('PREPARATION_FORM_PRESET_COUNT', { count: inForm }),
        say: this.t(
          adjusted
            ? 'PREPARATION_FORM_PRESET_ADJUSTED_SCREEN_READER'
            : 'PREPARATION_FORM_PRESET_SCREEN_READER',
          { presetName: name, fieldCount: inForm },
        ),
      };
    });
  });

  /** What the new method records as it stands. */
  private readonly ofDraft = computed(() =>
    draftFieldSummary(this.draft(), this.settings.settings()),
  );
  /** Below the presets: what of it a new brew takes over. */
  protected readonly prefilled = computed(() =>
    prefilledText(
      this.ofDraft().prefilled.map((key) => this.t(FIELD_LABELS.getLabel(key))),
      this.t,
    ),
  );

  /** "14 of 25 in the form", or "As template". */
  protected readonly fieldsValue = computed(() => {
    const { fields, style_type } = this.draft();
    const method = {
      ...(this.stored() ?? this.base()),
      // Of a copy, as changed on their page.
      ...fields,
      style_type,
    };
    const summary = ownFieldSummary(method, this.settings.settings());
    return summary === undefined
      ? (this.translate.instant('PREPARATION_FORM_FIELDS_TEMPLATE') as string)
      : (this.translate.instant('PREPARATION_FORM_FIELDS_COUNT', {
          count: summary.inForm,
          total: summary.total,
        }) as string);
  });

  /** How a new machine is reached; the form then goes on with connecting it. */
  protected readonly link = computed(() =>
    this.mode() === 'new' ? machineLink(this.draft().type) : undefined,
  );
  /** Text key of what follows "Save" for that machine. */
  protected readonly linkHint = computed(() => {
    const link = this.link();
    return link ? `PREPARATION_FORM_MACHINE_NEXT_${link.toUpperCase()}` : '';
  });
  /** The machine the copied method keeps. */
  protected readonly copiedMachine = computed(() => {
    const type = this.copyOf()?.connectedPreparationDevice?.type;
    return type && type !== PreparationDeviceType.NONE
      ? (this.translate.instant(`PREPARATION_TYPE_${type}`) as string)
      : undefined;
  });
  protected readonly intro = computed(() => {
    const source = this.copyOf();
    if (!source) {
      return '';
    }
    return this.translate.instant(
      (source.note ?? '').trim() === ''
        ? 'PREPARATION_FORM_COPY_INTRO_NO_NOTE'
        : 'PREPARATION_FORM_COPY_INTRO',
      { name: source.name },
    ) as string;
  });

  /**
   * The tools as stored, which the page of accessories changes: what it
   * stored is no change of the form.
   */
  private readonly storedTools = linkedSignal(() => this.initialDraft().tools);
  private readonly managing = signal(false);
  private readonly equipment = injectEquipmentForm({
    initial: () => ({
      draft: { ...this.initialDraft(), tools: this.storedTools() },
      photos: this.preparation()?.attachments ?? [],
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

  public constructor() {
    addIcons({
      basketOutline,
      chevronDownOutline,
      closeOutline,
      documentTextOutline,
      listOutline,
    });
    // In place of the type grid or beside the list the form is no modal of
    // its own, so nothing moves the focus to it.
    afterNextRender(() => {
      if (this.mode() === 'new' || this.inPane) {
        this.focusStart();
      }
    });
  }

  public ionViewDidEnter(): void {
    this.focusStart();
  }

  public ngOnInit(): void {
    const A = PREPARATION_TRACKING.ACTIONS;
    this.uiAnalytics.trackEvent(
      PREPARATION_TRACKING.TITLE,
      { new: A.ADD_TYPE, edit: A.EDIT, copy: A.REPEAT }[this.mode()],
    );
  }

  /** The title; a copy selects its whole name, to be typed over. */
  private focusStart(): void {
    if (this.mode() === 'copy') {
      const field = this.host.nativeElement.querySelector<HTMLTextAreaElement>(
        '#preparation-form-name textarea',
      );
      field?.select();
      // Beside the list it is still hidden until Ionic has drawn it.
      focusWhenShown(field);
      return;
    }
    // In place of the type grid it is still hidden until Ionic has drawn its head.
    focusWhenShown(
      this.host.nativeElement.querySelector<HTMLElement>(
        `#${PREPARATION_FORM_TITLE}`,
      ),
    );
  }

  /** "×", Android back and Escape: asks first when something changed. */
  public close(): Promise<void> {
    return this.equipment.guard.confirmDismiss();
  }

  /** Beside the list: whether another method may replace the form. */
  public confirmLeave(): Promise<boolean> {
    return this.equipment.guard.confirmLeave();
  }

  protected toTop(): void {
    void this.content().scrollToTop(300);
  }

  protected followTyping({ target }: FocusEvent): void {
    this.inWords.set((target as Element).matches('textarea'));
  }

  /** After the click, whose target would move before it. */
  protected released(): void {
    setTimeout(() => this.pressed.set(false));
  }

  protected toggleTool(name: string): void {
    this.holdBelowTools();
    this.changeTools((draft) =>
      toggledTool(draft, name, this.storedIds(), newConfig),
    );
  }

  /**
   * The sentence about accessories goes with the first one and comes back with none. What
   * is below stays where it is: the page scrolls by that, and near its start, where it
   * cannot scroll as far, the section stays as high as it takes.
   */
  private holdBelowTools(): void {
    const find = (selector: string) =>
      this.host.nativeElement.querySelector<HTMLElement>(selector);
    const top = (selector: string) =>
      find(selector)?.getBoundingClientRect().top ?? 0;
    const scrolled = top('ion-content') - top('app-detail-head');
    const height =
      find('[aria-labelledby=preparation-form-tools-title]')?.offsetHeight ?? 0;
    this.toolsFloor.set(Math.max(0, height - scrolled));
    keepInPlace(
      find('#preparation-form-presets-title, #preparation-form-fields'),
    );
  }

  /**
   * Changes the tools. When the chips give way to one row, the chip that had
   * the focus is gone, so the row takes it. A stored tool taken off is
   * archived, not removed, on "Save": a hint says so. Several taken off in
   * the sheet get one hint; each hint replaces the one before and closes
   * with the form.
   */
  private changeTools(
    change: (draft: PreparationDraft) => PreparationDraft,
  ): void {
    const wasRow = this.toolsAsRow();
    const before = this.draft().tools;
    this.draft.update(change);
    const hint = archiveHint(
      before,
      this.draft().tools,
      this.storedUses,
      this.language(),
      this.t,
    );
    if (hint) {
      void this.uiToast.showNoteToast(hint, false, {
        key: ARCHIVE_HINT,
        until: this.destroyRef,
      });
    }
    if (!wasRow && this.toolsAsRow()) {
      afterNextRender(() => void this.focusToolsRow(), {
        injector: this.injector,
      });
    }
  }

  /** The new row takes focus once Ionic has rendered its item. */
  private async focusToolsRow(): Promise<void> {
    const row = this.host.nativeElement.querySelector<HTMLElement>(
      '#preparation-form-tools',
    );
    if (row) {
      await whenShown(row);
      row.focus();
    }
  }

  /** Fields changed on their page are replaced only on "Replace". */
  protected async setPreset(preset: CapturePreset): Promise<void> {
    if (this.draft().fields) {
      const answer = await QuestionSheetComponent.ask(
        this.modalController,
        {
          title: this.t('PREPARATION_FORM_PRESET_REPLACE_TITLE'),
          text: this.t('PREPARATION_FORM_PRESET_REPLACE_FIELDS'),
          answers: [
            { answer: 'keep', text: this.t('CANCEL') },
            {
              answer: 'replace',
              text: this.t('PREPARATION_FORM_PRESET_REPLACE'),
            },
          ],
        },
        { tablet: this.tabletLayout.tablet() },
      );
      if (answer !== 'replace') {
        // The radio the user tapped is checked already.
        const group =
          this.host.nativeElement.querySelector<HTMLIonRadioGroupElement>(
            '#preparation-form-presets',
          );
        if (group) {
          group.value = this.draft().preset;
        }
        return;
      }
    }
    this.draft.update((draft) => withPreset(draft, preset));
  }

  protected async changeType(): Promise<void> {
    const modal = await this.modalController.create({
      component: PreparationAddComponent,
      componentProps: {
        current: this.draft().type,
        methodName: this.draft().name,
      },
    });
    await modal.present();
    const { data, role } = await modal.onWillDismiss<PREPARATION_TYPES>();
    if (role === CHOSEN_ROLE && data) {
      this.draft.update((draft) => withType(draft, data));
    }
    this.focusRow('preparation-form-type');
  }

  protected async chooseStyle(): Promise<void> {
    const options: ChoiceOption<PREPARATION_STYLE_TYPE>[] = STYLES.map(
      (style) => ({ value: style, label: styleKey(style) }),
    );
    const style = await this.choose(
      this.translate.instant('PREPARATION_TYPE_STYLE') as string,
      options,
      this.draft().style_type,
    );
    if (style !== undefined) {
      this.draft.update((draft) => ({
        ...draft,
        style_type: style,
        ownStyle: true,
      }));
    }
    this.focusRow('preparation-form-style');
  }

  /** The sheet of all accessories: chosen, last used and all others. */
  protected async chooseTools(): Promise<void> {
    const result = await openChosen<MultiChoiceResult>(
      this.modalController,
      this.tabletLayout.tablet(),
      ChoiceMultiSheetComponent,
      toolSheet(
        this.draft().tools,
        this.suggestions(),
        this.storedUses(),
        this.t,
      ),
    );
    if (result) {
      this.changeTools((draft) =>
        withChosenTools(draft, result.chosen, this.storedIds(), newConfig),
      );
    }
  }

  /**
   * The page of accessories of a stored method, which stores its changes
   * itself; the form takes them over and keeps its own. The accessories
   * added, taken off or chosen again in the form are stored first, as the
   * page shows the stored state; the other input of the form stays unsaved.
   */
  protected async manageTools(): Promise<void> {
    const uuid = this.preparation()?.config.uuid;
    // A second tap while storing or while the page is open does nothing.
    if (!uuid || this.managing()) {
      return;
    }
    this.managing.set(true);
    try {
      if (await this.storeChangedTools(uuid)) {
        // They are archived now, no longer "when you save".
        this.uiToast.closeToast(ARCHIVE_HINT);
        await this.openToolsPage(uuid);
      }
    } finally {
      this.managing.set(false);
    }
  }

  /**
   * Stores the tools the form changed, with one save, and counts them as
   * stored, so that closing neither asks about them nor undoes them. False
   * when they could not be stored; the user has been told.
   */
  private async storeChangedTools(uuid: string): Promise<boolean> {
    const stored = this.stored();
    if (stored) {
      // One deleted since their page was open is gone, not added by the form.
      this.draft.set(this.withToolsNow(stored));
      this.storedTools.set(preparationDraft(stored).tools);
    }
    const changed = changedTools(this.draft().tools, stored?.tools ?? []);
    if (changed.length === 0) {
      return true;
    }
    if (
      !(await storedOrReported(this.uiAlert, () =>
        this.preparationCommands.saveTool(uuid, ...changed),
      ))
    ) {
      return false;
    }
    this.storedTools.set(structuredClone(this.draft().tools));
    return true;
  }

  private async openToolsPage(uuid: string): Promise<void> {
    const before = this.stored()?.tools ?? [];
    const modal = await this.modalController.create({
      component: PreparationToolsComponent,
      id: PreparationToolsComponent.COMPONENT_ID,
      componentProps: { uuid },
    });
    await modal.present();
    await modal.onWillDismiss();
    const after = this.stored()?.tools ?? [];
    this.draft.update((draft) => withStoredTools(draft, before, after));
    this.storedTools.update(
      (tools) =>
        withStoredTools({ ...this.draft(), tools }, before, after).tools,
    );
    this.focusRow('preparation-form-tools-manage');
  }

  /**
   * The fields of a stored method, whose dialog saves them itself; while
   * adding or copying, those of the new method, which the dialog changes in
   * place and "Save" stores.
   */
  protected async editFields(): Promise<void> {
    if (this.mode() !== 'edit') {
      const adding = toLegacyPreparation(
        savedPreparation(this.draft(), this.base(), this.settings.settings()),
      );
      const opened = ownFieldsOf(adding);
      await this.uiPreparationHelper.editCustomParameters(adding, adding);
      this.draft.update((draft) => withOwnFields(draft, adding, opened));
      this.focusRow(
        this.mode() === 'new'
          ? 'preparation-form-overview'
          : 'preparation-form-fields',
      );
      return;
    }
    const stored = this.stored();
    if (!stored) {
      return;
    }
    await this.uiPreparationHelper.editCustomParameters(stored);
    this.focusRow('preparation-form-fields');
  }

  protected save(): Promise<void> {
    return this.equipment.run(() => this.store(false));
  }

  /** "Connect machine" of a copy: saves it and connects it. */
  protected connect(): Promise<void> {
    return this.equipment.run(() => this.store(true));
  }

  private async store(connect: boolean): Promise<void> {
    if (this.prepForm.name().invalid()) {
      this.prepForm.name().markAsTouched();
      await this.requiredFields.report(this.host.nativeElement);
      return;
    }
    const template = this.settings.settings();
    const attachments = [...this.photos().attachments];
    const stored = this.stored() ?? this.preparation();
    if (stored) {
      // As stored now: the fields and the accessories store themselves.
      const saved = {
        ...savedPreparation(this.withToolsNow(stored), stored, template),
        attachments,
      };
      if (
        !(await storedOrReported(this.uiAlert, () =>
          this.preparationCommands.edit(saved),
        ))
      ) {
        return;
      }
      await this.uiImage.deleteRemovedPhotos(this.photos());
      void this.uiToast.showInfoToast('TOAST_PREPARATION_EDITED_SUCCESSFULLY');
      this.uiAnalytics.trackEvent(
        PREPARATION_TRACKING.TITLE,
        PREPARATION_TRACKING.ACTIONS.EDIT_FINISH,
      );
      await this.equipment.leave(true);
      return;
    }
    const added = {
      ...savedPreparation(this.draft(), this.base(), template),
      attachments,
    };
    let uuid: string | undefined;
    if (
      !(await storedOrReported(this.uiAlert, async () => {
        uuid = await this.preparationCommands.add(added);
        return uuid !== undefined;
      }))
    ) {
      return;
    }
    this.trackAdded(added);
    if (!this.hideToastMessage()) {
      void this.uiToast.showInfoToast(
        this.mode() === 'copy'
          ? 'TOAST_PREPARATION_METHOD_REPEATED_SUCCESSFULLY'
          : 'TOAST_PREPARATION_ADDED_SUCCESSFULLY',
      );
    }
    await this.equipment.leave(true);
    const entry = this.preparations
      .entries()
      .find((preparation) => preparation.config.uuid === uuid);
    if (entry && (connect || this.link() !== undefined)) {
      await this.uiPreparationHelper.connectDevice(entry);
    }
  }

  /**
   * The draft with the accessories as stored now: one may have been deleted
   * since the page of accessories closed, once its Undo was gone.
   */
  private withToolsNow(stored: DeepReadonly<IPreparation>): PreparationDraft {
    return withStoredTools(this.draft(), this.storedTools(), stored.tools);
  }

  private trackAdded(added: IPreparation): void {
    if (this.mode() !== 'new') {
      return;
    }
    const { TITLE, ACTIONS } = PREPARATION_TRACKING;
    this.uiAnalytics.trackContentImpression(
      TrackContentImpression.STATISTICS_PREPARATION_NAME,
      added.name,
    );
    this.uiAnalytics.trackEvent(TITLE, ACTIONS.ADD_TYPE_FINISH, added.type);
    this.uiAnalytics.trackEvent(
      TITLE,
      ACTIONS.ADD_STYLE_FINISH,
      added.style_type,
    );
    this.uiAnalytics.trackEvent(TITLE, ACTIONS.ADD_FINISH);
  }

  private focusRow(id: string): void {
    this.host.nativeElement.querySelector<HTMLElement>(`#${id}`)?.focus();
  }
}

function newConfig(): { uuid: string; unix_timestamp: number } {
  return {
    uuid: crypto.randomUUID(),
    unix_timestamp: Math.floor(Date.now() / 1000),
  };
}
