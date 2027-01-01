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
  IonTextarea,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  beakerOutline,
  chevronDownOutline,
  chevronForwardOutline,
  closeOutline,
  documentTextOutline,
  informationCircleOutline,
} from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { storedOrReported } from '../../../../classes/storedOrReported';
import { Water } from '../../../../classes/water/water';
import { HeaderComponent } from '../../../../components/header/header.component';
import { BarTitleComponent } from '../../../../components/list-head/bar-title.component';
import { ListHeadComponent } from '../../../../components/list-head/list-head.component';
import { PhotoAddComponent } from '../../../../components/photo-add/photo-add.component';
import { CellGridComponent } from '../../../../components/ui/cell-grid/cell-grid.component';
import { largeTextOfApp } from '../../../../components/ui/cell-grid/large-text';
import { CellComponent } from '../../../../components/ui/cell/cell.component';
import { DetailHeadComponent } from '../../../../components/ui/detail/detail-head.component';
import { HeadTypingDirective } from '../../../../components/ui/detail/head-typing.directive';
import { EmptyStateComponent } from '../../../../components/ui/empty-state/empty-state.component';
import { GroupHeadComponent } from '../../../../components/ui/group-head/group-head.component';
import { HeadSaveComponent } from '../../../../components/ui/head-save/head-save.component';
import { ThumbComponent } from '../../../../components/ui/thumb/thumb.component';
import TrackContentImpression from '../../../../data/tracking/trackContentImpression/trackContentImpression';
import WATER_TRACKING from '../../../../data/tracking/waterTracking';
import { WATER_TYPES } from '../../../../enums/water/waterTypes';
import { IWater } from '../../../../interfaces/water/iWater';
import {
  announceHits,
  hitsText,
} from '../../../../services/a11y/announce-hits';
import { revealAfterRender } from '../../../../services/a11y/focus-when-shown';
import {
  isBlank,
  RequiredFields,
} from '../../../../services/a11y/required-fields.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIImage } from '../../../../services/uiImage';
import { UIToast } from '../../../../services/uiToast';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { changedFields } from '../../../../stores/core/changed-fields';
import { listPicture } from '../../../../stores/core/list-picture';
import { nameMatches } from '../../../../stores/core/name-match';
import { DeepReadonly } from '../../../../stores/core/read-only';
import {
  parseAmount,
  WATER_FIELD_LABELS,
  WATER_UNIT_KEYS,
  WaterField,
  waterPartText,
  waterSubline,
} from '../../../../stores/waters/water-card-rules';
import { WaterCommands } from '../../../../stores/waters/water-commands';
import {
  amountTyped,
  newWaterUnits,
  savedWater,
  sharedUnit,
  WaterDraft,
  waterDraft,
} from '../../../../stores/waters/water-form-rules';
import { hardnessFromIons } from '../../../../stores/waters/water-hardness-rules';
import {
  presetFields,
  WATER_PRESETS,
  WaterPreset,
} from '../../../../stores/waters/water-presets';
import { waterPicture } from '../../../../stores/waters/water-rules';
import {
  Conversions,
  numbersToBringBack,
  withUnit,
} from '../../../../stores/waters/water-unit-rules';
import {
  injectEquipmentForm,
  openFormModal,
} from '../../../equipment/equipment-form';
import { focusControl, whenShown } from '../../../settings/group/focus-setting';
import { openChoice } from '../../../settings/group/open-choice';
import { WaterWording } from '../water-wording';
import { AmountRow, GROUPS, UnitGroup } from './water-form-groups';

/** A profile to start a new water from. */
interface PresetRow {
  readonly type: WATER_TYPES;
  readonly group: 'tww' | 'more';
  /** Within its group, without the maker. */
  readonly name: string;
  readonly lines: readonly string[];
  /** Name and values in words, without "·" (Plan 2.19). */
  readonly said: string;
  readonly icon: string;
  readonly image?: string;
}

/** Id of the title of the form, which names its column beside the list. */
export const WATER_FORM_TITLE = 'water-form-title';

/**
 * New water, copy of a water and edit water in one form, in a modal
 * on a phone and beside the list on a wide tablet: in a modal it closes the
 * modal, elsewhere it says `closed`. A new water starts with the choice of a
 * profile, whose values it fills in; a custom one with the units of the
 * language. One field chooses the unit of the hardness. Closing with
 * changes asks first (DiscardGuard). Nothing is written before "Save", which
 * writes once and rewrites only the values that were changed.
 */
@Component({
  selector: 'app-water-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page', '[class.bq-large]': 'large()' },
  providers: [
    // Ionic copies the ng- classes of a field into the ion- classes that show
    // its error text.
    provideSignalFormsConfig({
      classes: {
        'ng-invalid': (field) => field.state().invalid(),
        'ng-touched': (field) => field.state().touched(),
      },
    }),
  ],
  imports: [
    TranslatePipe,
    BarTitleComponent,
    CellComponent,
    CellGridComponent,
    DetailHeadComponent,
    EmptyStateComponent,
    FormField,
    GroupHeadComponent,
    HeaderComponent,
    HeadSaveComponent,
    HeadTypingDirective,
    ListHeadComponent,
    PhotoAddComponent,
    ThumbComponent,
    IonButton,
    IonContent,
    IonHeader,
    IonIcon,
    IonTextarea,
  ],
  styleUrl: './water-form.component.scss',
  templateUrl: './water-form.component.html',
})
export class WaterFormComponent implements OnInit {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly words = inject(WaterWording);
  private readonly requiredFields = inject(RequiredFields);
  private readonly waterCommands = inject(WaterCommands);
  private readonly uiImage = inject(UIImage);
  private readonly uiToast = inject(UIToast);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly usage = inject(BrewUsageStore);
  private readonly translate = inject(TranslateService);
  private readonly chooseUnitOf = openChoice();

  public static readonly COMPONENT_ID = 'water-form';
  private static instances = 0;
  /** Ties names to fields, unique even with a second form on the page. */
  protected readonly uid = `water-form-${++WaterFormComponent.instances}`;
  protected readonly khHintId = `${this.uid}-kh-hint`;
  protected readonly titleId = WATER_FORM_TITLE;

  /** The form as a full screen modal, which guards its own closing. */
  public static async open(
    modalController: ModalController,
    props: {
      water?: DeepReadonly<IWater>;
      copyOf?: DeepReadonly<IWater>;
    },
  ): Promise<void> {
    await openFormModal(modalController, WaterFormComponent, props);
  }

  /** The water to edit; none for a new one. */
  public readonly water = input<DeepReadonly<IWater> | undefined>(undefined);
  /** A new water that starts as a copy of this one, without its photos. */
  public readonly copyOf = input<DeepReadonly<IWater> | undefined>(undefined);
  /** The form is done, `true` when it saved. */
  public readonly closed = output<boolean>();

  protected readonly mode = computed<'new' | 'edit' | 'copy'>(() =>
    this.water() ? 'edit' : this.copyOf() ? 'copy' : 'new',
  );
  /** The profile a new water starts from; null for a custom water. */
  protected readonly preset = signal<WaterPreset | null | undefined>(undefined);
  /** A new water first chooses its profile. */
  protected readonly picking = computed(
    () => this.mode() === 'new' && this.preset() === undefined,
  );

  /** What "Save" writes onto: the stored water, the copy or a new one. */
  protected readonly base = computed((): DeepReadonly<IWater> | undefined => {
    const stored = this.water();
    if (stored) {
      return stored;
    }
    const source = this.copyOf();
    if (source) {
      return {
        ...source,
        name: this.words.t('PREPARATION_FORM_COPY_NAME', { name: source.name }),
      };
    }
    const preset = this.preset();
    return preset
      ? Object.assign(new Water(), presetFields(preset), {
          name: this.words.t(`WATER_TYPE_${preset.type}`),
        })
      : undefined;
  });
  private readonly initialDraft = computed(() => {
    const base = this.base();
    return base
      ? waterDraft(base, this.words.language())
      : { ...waterDraft(undefined), ...newWaterUnits(this.words.language()) };
  });
  protected readonly draft = linkedSignal(() => this.initialDraft());
  /** What the last change of the unit wrote, per value. */
  private readonly conversions = linkedSignal((): Conversions => {
    this.initialDraft();
    return {};
  });
  protected readonly waterForm = form(this.draft, (path) => {
    required(path.name);
    // Only spaces are no name either.
    validate(path.name, ({ value }) =>
      isBlank(value()) ? requiredError() : undefined,
    );
  });
  /**
   * The photo field puts its photos on this entry. With the id of the stored
   * water it leaves the files of removed photos to the save, so a cancelled
   * form keeps them; a copy starts without photos, whose files are the
   * original's.
   */
  protected readonly photos = linkedSignal(() => {
    const entry = new Water();
    entry.config.uuid = this.water()?.config.uuid ?? '';
    entry.attachments = [...(this.water()?.attachments ?? [])];
    return entry;
  });

  private readonly equipment = injectEquipmentForm({
    initial: () => ({
      draft: this.initialDraft(),
      photos: this.water()?.attachments ?? [],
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

  protected readonly title = computed(() =>
    this.mode() === 'edit' ? 'WATER_FORM_EDIT' : 'ADD_WATER',
  );

  protected readonly large = largeTextOfApp();
  protected readonly head = viewChild(DetailHeadComponent);
  private readonly listHead = viewChild(ListHeadComponent);
  private readonly content = viewChild.required(IonContent);
  protected readonly name = computed(() => this.draft().name.trim());
  /** The first photo, which the photo field tells of as it changes. */
  protected readonly cover = linkedSignal<string | undefined>(
    () => this.photos().attachments[0],
  );
  protected readonly picture = computed(() => {
    const cover = this.cover();
    return listPicture(waterPicture(this.base()?.type), {
      attachments: cover ? [cover] : [],
    });
  });
  /** Where the values come from, or how many brews a change touches. */
  protected readonly headLines = computed(() => {
    const stored = this.water();
    if (stored) {
      const use = this.usage.byWater().get(stored.config.uuid);
      return [[this.words.brews(use?.brews ?? 0)]];
    }
    return this.preset() ? [[this.words.t('WATER_FORM_FROM_PROFILE')]] : [];
  });
  protected readonly nameMissing = computed(() => {
    const name = this.waterForm.name();
    return name.touched() && name.invalid();
  });

  /** The search of the profiles. */
  protected readonly query = signal('');
  protected readonly presetCount = WATER_PRESETS.length;
  private readonly presetRows = computed((): PresetRow[] =>
    WATER_PRESETS.map((preset) => {
      const fields = Object.assign(new Water(), presetFields(preset));
      const tds = { value: preset.tds, unit: 'TDS' };
      const name = this.words.t(
        preset.group === 'tww'
          ? `WATER_TYPE_SHORT_${preset.type}`
          : `WATER_TYPE_${preset.type}`,
      );
      return {
        type: preset.type,
        group: preset.group,
        name,
        lines: [
          waterSubline(fields, 0, this.words.shown())
            .map(waterPartText)
            .join(' · '),
          `${this.words.t(WATER_FIELD_LABELS.tds)} ${this.words.amount(tds)}`,
        ],
        said: [
          name,
          ...waterSubline(fields, 0, this.words.said()).map(waterPartText),
          `${this.words.t(WATER_FIELD_LABELS.tds)} ${this.words.amountSaid(tds)}`,
        ].join(', '),
        ...waterPicture(preset.type),
      };
    }),
  );
  /**
   * Third Wave Water, then the others, each with the profiles whose name
   * has a word starting with the search, and their number.
   */
  protected readonly presetGroups = computed(() => {
    const query = this.query();
    const found = this.presetRows().filter((row) =>
      nameMatches(this.words.t(`WATER_TYPE_${row.type}`), query),
    );
    return (['tww', 'more'] as const)
      .map((group) => {
        const rows = found.filter((row) => row.group === group);
        const title = this.words.t(
          group === 'tww'
            ? 'WATER_FORM_PROFILES_TWW'
            : 'WATER_FORM_PROFILES_MORE',
        );
        return {
          key: group,
          title,
          said: this.words.t('WATER_FORM_PROFILES_SAY', {
            group: title,
            count: rows.length,
          }),
          rows,
        };
      })
      .filter((group) => group.rows.length > 0);
  });

  /** The unit of `key` as shown: nothing while it is unknown. */
  private unitShown(key: string): string {
    return WATER_UNIT_KEYS.includes(key) || key === 'TDS'
      ? this.words.unit(key)
      : '';
  }

  /** The unit of `key` in words, "unknown" while it is not known. */
  private unitHeard(key: string): string {
    return WATER_UNIT_KEYS.includes(key) || key === 'TDS'
      ? this.words.t(`WATER_UNIT_SAY_${key}`)
      : this.words.t('WATER_SECTION.WATER.WATER_UNIT.UNKNOWN');
  }

  private amountRow(field: WaterField): AmountRow {
    const key = field === 'tds' ? 'TDS' : this.draft()[`${field}_type`];
    const unit = this.unitShown(key);
    return {
      field,
      id: `${this.uid}-${field}`,
      label: WATER_FIELD_LABELS[field],
      unit,
      unitSaid: unit ? this.unitHeard(key) : '',
    };
  }

  /** Where the alkalinity typed stands against the SCA recommendation. */
  protected readonly khHint = computed(() => {
    const { total_alkalinity, total_alkalinity_type: unit } = this.draft();
    return this.words.khHint({
      value: parseAmount(total_alkalinity, this.words.language()),
      unit: WATER_UNIT_KEYS.includes(unit) ? unit : undefined,
    });
  });

  /** The general hardness from calcium and magnesium, as the button names it. */
  protected readonly calculated = computed(() => {
    const amount = hardnessFromIons(
      this.draft(),
      this.words.language(),
      this.base()?.type,
    );
    if (!amount) {
      return undefined;
    }
    return {
      ...amount,
      shown: this.words.t('WATER_FORM_HARDNESS_CALC', {
        value: this.words.amount(amount),
      }),
      said: this.words.t('WATER_FORM_HARDNESS_CALC_SAY', {
        value: this.words.amountSaid(amount),
      }),
    };
  });

  /** Hardness and dissolved solids, then the minerals in mg/l. */
  protected readonly sections = computed((): UnitGroup[] =>
    GROUPS.map((group) => {
      const unit = sharedUnit(this.draft(), group.fields);
      const mixed = this.words.t('WATER_FORM_UNIT_MIXED');
      const title = this.words.t(group.title);
      return {
        key: group.key,
        icon: group.icon,
        titleId: `${this.uid}-${group.key}-title`,
        title:
          group.key === 'minerals'
            ? this.words.mineralsTitle(unit)
            : { shown: title, said: title },
        unitChoice: group.unitTitle !== '',
        fields: group.fields,
        unitTitle: group.unitTitle,
        unitId: `${this.uid}-${group.key}-unit`,
        unit:
          unit === undefined
            ? mixed
            : this.words.t(`WATER_SECTION.WATER.WATER_UNIT.${unit}`),
        unitSaid: group.unitTitle
          ? `${this.words.t(group.unitTitle)}, ${
              unit === undefined ? mixed : this.unitHeard(unit)
            }`
          : '',
        rows: group.rows.map((field) => this.amountRow(field)),
      };
    }),
  );

  public constructor() {
    addIcons({
      beakerOutline,
      chevronDownOutline,
      chevronForwardOutline,
      closeOutline,
      documentTextOutline,
      informationCircleOutline,
    });
    // That nothing is found is said by the empty state.
    announceHits(this.query, () => {
      const found = this.presetGroups().reduce(
        (sum, group) => sum + group.rows.length,
        0,
      );
      return this.picking() && this.query().trim() !== '' && found > 0
        ? hitsText(this.translate, found)
        : undefined;
    });
    // In a modal, Ionic moves the focus to the modal once it is presented;
    // beside the list nothing does, so the form that took the place of the
    // detail is read from its title.
    afterNextRender(() => {
      if (!this.equipment.hostModal) {
        void this.focusTitle();
      }
    });
  }

  public ngOnInit(): void {
    this.uiAnalytics.trackEvent(
      WATER_TRACKING.TITLE,
      this.water() ? WATER_TRACKING.ACTIONS.EDIT : WATER_TRACKING.ACTIONS.ADD,
    );
  }

  private async focusTitle(): Promise<void> {
    const title = this.host.nativeElement.querySelector<HTMLElement>(
      `#${WATER_FORM_TITLE}`,
    );
    if (title) {
      await whenShown(title);
      title.focus();
    }
  }

  /** "×", Android back and Escape: asks first when something changed. */
  public close(): Promise<void> {
    return this.equipment.guard.confirmDismiss();
  }

  /** Beside the list: whether another water may replace the form. */
  public confirmLeave(): Promise<boolean> {
    return this.equipment.guard.confirmLeave();
  }

  protected toTop(): void {
    void this.content().scrollToTop(300);
  }

  protected resetSearch(): void {
    this.query.set('');
    this.listHead()?.focusSearch();
  }

  /** A profile, or custom water (null): the form with its values. */
  protected pick(type: WATER_TYPES | null): void {
    this.preset.set(
      WATER_PRESETS.find((preset) => preset.type === type) ?? null,
    );
    afterNextRender(() => void this.focusTitle(), {
      injector: this.injector,
    });
  }

  /**
   * The unit of every value of `group`, chosen in a sheet that names each
   * unit in words, too. Values whose units differ keep theirs until one is
   * chosen, which converts each from its own; the numbers can be taken back.
   */
  protected async chooseUnit(group: UnitGroup): Promise<void> {
    const chosen = await this.chooseUnitOf(
      this.words.t(group.unitTitle),
      ['UNKNOWN', ...WATER_UNIT_KEYS].map((unit) => ({
        value: unit,
        label: this.words.t(`WATER_SECTION.WATER.WATER_UNIT.${unit}`),
        hint: unit === 'UNKNOWN' ? undefined : this.unitHeard(unit),
      })),
      sharedUnit(this.draft(), group.fields),
    );
    const before = this.draft();
    if (chosen !== undefined) {
      const { draft, conversions } = withUnit(
        before,
        group.fields,
        chosen,
        this.words.language(),
        this.conversions(),
      );
      this.draft.set(draft);
      this.conversions.set(conversions);
    }
    this.host.nativeElement
      .querySelector<HTMLElement>(`#${group.unitId}`)
      ?.focus();
    await this.offerUndoOfConversion(before, group);
  }

  /**
   * Tells the numbers a change of the unit converted, if any. "Undo" brings
   * back the numbers of `before` that were not typed over since and keeps the
   * new unit, which corrects a unit chosen wrongly.
   */
  private async offerUndoOfConversion(
    before: WaterDraft,
    { fields, unitId }: UnitGroup,
  ): Promise<void> {
    const after = this.draft();
    const changed = fields.filter((field) => after[field] !== before[field]);
    if (changed.length === 0) {
      return;
    }
    // With room below for the message (scroll margin). Then back to the chosen
    // unit, whose row has the focus: large text leaves no room for them all.
    const form = this.host.nativeElement;
    revealAfterRender(
      this.injector,
      () => form.querySelector(`#${this.uid}-${changed.at(-1)}`),
      () => form.querySelector(`#${unitId} .bq-pick-value`),
    );
    const numbers = changed.map((field) => {
      const value = parseAmount(after[field], this.words.language());
      const said = this.words.amountSaid({
        value,
        unit: after[`${field}_type`],
      });
      return `${this.words.t(WATER_FIELD_LABELS[field])} ${said}`;
    });
    const undone = await this.uiToast.showUndoToast(
      'WATER_FORM_CONVERTED',
      undefined,
      {
        until: this.destroyRef,
        said: [this.words.t('WATER_FORM_CONVERTED'), ...numbers].join(', '),
      },
    );
    const numbersBefore = numbersToBringBack(
      before,
      after,
      this.draft(),
      changed,
    );
    if (undone && Object.keys(numbersBefore).length > 0) {
      this.draft.update((draft) => ({ ...draft, ...numbersBefore }));
      this.uiToast.announceUndone();
    }
  }

  /**
   * Writes the calculated general hardness into its field, the only one it
   * changes, with mg/l where it had no unit, and offers to take both back.
   */
  protected async takeCalculated(): Promise<void> {
    const calc = this.calculated();
    if (!calc) {
      return;
    }
    const { general_hardness, general_hardness_type } = this.draft();
    const written = amountTyped(calc.value, this.words.language());
    this.draft.update((draft) => ({
      ...draft,
      general_hardness: written,
      general_hardness_type: calc.unit,
    }));
    // The button is gone; the field it wrote keeps the focus.
    afterNextRender(
      () => {
        const field = this.host.nativeElement.querySelector<HTMLElement>(
          `#${this.uid}-general_hardness`,
        );
        if (field) {
          void focusControl(field);
        }
      },
      { injector: this.injector },
    );
    const undone = await this.uiToast.showUndoToast(
      'WATER_FORM_HARDNESS_TAKEN',
      {
        value: this.words.amount(calc),
      },
      { until: this.destroyRef },
    );
    if (
      undone &&
      this.draft().general_hardness === written &&
      this.draft().general_hardness_type === calc.unit
    ) {
      this.draft.update((draft) => ({
        ...draft,
        general_hardness,
        general_hardness_type,
      }));
      this.uiToast.announceUndone();
    }
  }

  protected save(): Promise<void> {
    return this.equipment.run(() => this.store());
  }

  private async store(): Promise<void> {
    if (this.waterForm.name().invalid()) {
      this.waterForm.name().markAsTouched();
      await this.requiredFields.report(this.host.nativeElement);
      return;
    }
    const stored = this.water();
    const fields = savedWater(this.draft(), stored, this.words.language());
    const attachments = [...this.photos().attachments];
    const saved = await storedOrReported(this.uiAlert, () =>
      stored
        ? this.waterCommands.edit(
            stored.config.uuid,
            changedFields<Partial<IWater>>(stored as IWater, {
              ...fields,
              attachments,
            }),
          )
        : this.waterCommands.add(this.newWater(fields, attachments)),
    );
    if (!saved) {
      return;
    }
    if (stored) {
      await this.uiImage.deleteRemovedPhotos(this.photos());
      void this.uiToast.showInfoToast('TOAST_WATER_EDITED_SUCCESSFULLY');
      this.uiAnalytics.trackEvent(
        WATER_TRACKING.TITLE,
        WATER_TRACKING.ACTIONS.EDIT_FINISH,
      );
    } else {
      this.uiAnalytics.trackEvent(
        WATER_TRACKING.TITLE,
        WATER_TRACKING.ACTIONS.ADD_FINISH,
      );
      this.uiAnalytics.trackContentImpression(
        TrackContentImpression.STATISTICS_WATER_NAME,
        fields.name ?? '',
      );
      void this.uiToast.showInfoToast('TOAST_WATER_ADDED_SUCCESSFULLY');
    }
    await this.equipment.leave(true);
  }

  /** A new water: the profile or the copied water, with the form's fields. */
  private newWater(fields: Partial<IWater>, attachments: string[]): Water {
    const water = new Water();
    const source = this.base();
    if (source) {
      const values = structuredClone(source) as Partial<IWater>;
      delete values.config;
      Object.assign(water, values);
    }
    return Object.assign(water, fields, { attachments, finished: false });
  }
}
