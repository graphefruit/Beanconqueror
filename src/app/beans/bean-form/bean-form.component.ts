import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
} from '@angular/core';

import {
  IonButton,
  IonContent,
  IonHeader,
  IonIcon,
  IonToggle,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  chevronDownOutline,
  chevronForwardOutline,
  closeOutline,
  pencilOutline,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { Bean } from '../../../classes/bean/bean';
import { GreenBean } from '../../../classes/green-bean/green-bean';
import { storedOrReported } from '../../../classes/storedOrReported';
import { HeaderComponent } from '../../../components/header/header.component';
import { PhotoAddComponent } from '../../../components/photo-add/photo-add.component';
import {
  CardValue,
  CardValuesComponent,
} from '../../../components/ui/card-values/card-values.component';
import { CellGridComponent } from '../../../components/ui/cell-grid/cell-grid.component';
import { largeTextOf } from '../../../components/ui/cell-grid/large-text';
import { CellComponent } from '../../../components/ui/cell/cell.component';
import {
  ChoiceOption,
  ChoiceSheetComponent,
  openChosen,
} from '../../../components/ui/choice-sheet/choice-sheet.component';
import { DetailHeadComponent } from '../../../components/ui/detail/detail-head.component';
import { HeadTypingDirective } from '../../../components/ui/detail/head-typing.directive';
import { FieldRowComponent } from '../../../components/ui/field-row/field-row.component';
import { HeadSaveComponent } from '../../../components/ui/head-save/head-save.component';
import { MoreRowComponent } from '../../../components/ui/more-row/more-row.component';
import { NoteCardComponent } from '../../../components/ui/note-card/note-card.component';
import { PiecesComponent } from '../../../components/ui/pieces/pieces.component';
import { RecognisedMarkComponent } from '../../../components/ui/recognised-mark/recognised-mark.component';
import { RoastSwatchesComponent } from '../../../components/ui/roast-swatches/roast-swatches.component';
import { SegmentComponent } from '../../../components/ui/segment/segment.component';
import { StarRatingComponent } from '../../../components/ui/star-rating/star-rating.component';
import { StepperComponent } from '../../../components/ui/stepper/stepper.component';
import { ThumbComponent } from '../../../components/ui/thumb/thumb.component';
import { BEAN_FREEZING_STORAGE_ENUM } from '../../../enums/beans/beanFreezingStorage';
import { ROASTS_ENUM } from '../../../enums/beans/roasts';
import { IBean } from '../../../interfaces/bean/iBean';
import { IBeanInformation } from '../../../interfaces/bean/iBeanInformation';
import { IGreenBean } from '../../../interfaces/green-bean/iGreenBean';
import { Suggest } from '../../../interfaces/suggestion/iSuggestion';
import { Announcer } from '../../../services/a11y/announcer.service';
import {
  focusAfterRender,
  revealAfterRender,
} from '../../../services/a11y/focus-when-shown';
import { suggestionCountAnnouncer } from '../../../services/a11y/suggestion-count';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { ScaleSwitch } from '../../../services/scale-switch.service';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIImage } from '../../../services/uiImage';
import type { ProductPageResult } from '../../../stores/beans/bean-ai-import-rules';
import {
  beanFormLayout,
  cellNumberText,
  costCell,
  greenBeanFormLayout,
  hasFrozenData,
  moreFilled,
} from '../../../stores/beans/bean-form-layout-rules';
import { hasBeanName } from '../../../stores/beans/bean-form-rules';
import {
  beanFormLine,
  dateShown,
  greenBeanStock,
  newBeanStart,
  newGreenBeanOrigins,
  recognisedFields,
  RoastValue,
  roastValues,
  storedText as textOf,
} from '../../../stores/beans/bean-page-rules';
import { roastDateAhead } from '../../../stores/beans/bean-rules';
import { beanRatingControl } from '../../../stores/beans/bean-sheet-rules';
import { BeanStore, ingestBean } from '../../../stores/beans/bean.store';
import {
  originPool,
  originSuggestions,
} from '../../../stores/beans/origin-suggestion-rules';
import { PacksDone } from '../../../stores/beans/pack-group-commands';
import { AppClock } from '../../../stores/core/app-clock';
import { changedFields } from '../../../stores/core/changed-fields';
import { countValues } from '../../../stores/core/count-values';
import {
  positiveDecimal,
  typedNumberText,
} from '../../../stores/core/number-text';
import { pluralKey } from '../../../stores/core/plural-key';
import { DeepReadonly } from '../../../stores/core/read-only';
import { DeviceState } from '../../../stores/devices/device-state';
import {
  repeatedGreenBean,
  roastUse,
} from '../../../stores/green-beans/green-bean-rules';
import {
  GreenBeanStore,
  ingestGreenBean,
} from '../../../stores/green-beans/green-bean.store';
import { RoastingMachineStore } from '../../../stores/roasting-machines/roasting-machine.store';
import { SettingsStore } from '../../../stores/settings/settings.store';
import {
  injectEquipmentForm,
  openFormModal,
} from '../../equipment/equipment-form';
import { RoastOpener } from '../../roasting-section/roast/roast-opener';
import { announceStep } from '../../settings/group/open-choice';
import { BeanDateRowComponent } from './bean-date-row.component';
import { beanBlocks, DATE_KEYS, wideDates } from './bean-form-blocks';
import { BeanFormSaving, RebuyTarget } from './bean-form-saving';
import { BeanOriginsComponent } from './bean-origins.component';
import { BeanQuickStartComponent } from './bean-quick-start.component';
import { OriginSuggestions } from './origin-suggestions';

/** What the page edits: the fields of a bean or of a green bean, as stored. */
export type BeanDraft = Partial<IBean> & Partial<IGreenBean>;

/** A cell of the page, everything it shows worked out. */
interface CellView {
  readonly label: string;
  readonly value: string;
  readonly kind: 'decimal' | 'text' | 'url';
  readonly multiline: boolean;
  readonly rows: number;
  readonly placeholder: string;
  readonly literal: boolean;
  readonly unit: string;
  readonly unitSaid: string;
  readonly required: boolean;
  readonly error: string;
  readonly recognised: boolean;
  readonly wide: boolean;
  readonly scale: string;
  readonly suggest: Suggest | undefined;
}

const UNITS: Readonly<Record<string, string>> = { weight: 'g' };
const SCALES: Readonly<Record<string, string>> = {
  weight: 'A11Y.SET_BEAN_WEIGHT_FROM_SCALE',
};
const NUMBER_KEYS: ReadonlySet<string> = new Set(['weight', 'cost', 'co2e_kg']);
/** Free text over several lines; every other text field is one line. */
const MULTILINE_KEYS: ReadonlySet<string> = new Set([
  'aromatics',
  'note',
  'frozenNote',
]);
/** Notes, which have room for some lines from the start. */
const NOTE_KEYS: ReadonlySet<string> = new Set(['note', 'frozenNote']);
const WIDE_KEYS: ReadonlySet<string> = new Set([
  'name',
  'aromatics',
  'cupping_points',
  'note',
  'frozenNote',
  'roast_custom',
  'url',
]);
const LABELS: Readonly<Record<string, string>> = {
  name: 'BEAN_DATA_NAME',
  roaster: 'BEAN_DATA_ROASTER',
  weight: 'BEAN_DATA_WEIGHT',
  cost: 'BEAN_DATA_COST',
  url: 'BEAN_DATA_URL',
  ean_article_number: 'BEAN_DATA_EAN',
  co2e_kg: 'BEAN_DATA_CO2E_KG',
  aromatics: 'BEAN_DATA_AROMATICS',
  cupping_points: 'BEAN_DATA_CUPPING_POINTS',
  roast_custom: 'BEAN_DATA_CUSTOM_ROAST_NAME',
  note: 'NOTES',
  frozenNote: 'BEAN_DATA_FROZEN_NOTE',
  roastingDate: 'BEAN_DATA_ROASTING_DATE',
  buyDate: 'BEAN_DATA_BUY_DATE',
  date: 'BEAN_DATA_BUY_DATE',
  openDate: 'BEAN_DATA_OPEN_DATE',
  bestDate: 'BEAN_DATA_BEST_DATE',
  frozenDate: 'BEAN_DATA_FROZEN_DATE',
  unfrozenDate: 'BEAN_DATA_UNFROZEN_DATE',
};

const PRODUCT_PAGE_TEXTS: Readonly<Record<ProductPageResult, string>> = {
  read: 'AI_IMPORT_PAGE_READ',
  unreadable: 'AI_IMPORT_PAGE_UNREADABLE',
};

const ROASTING_TYPES: readonly ChoiceOption<string>[] = [
  { value: 'FILTER', label: 'BEAN_ROASTING_TYPE_FILTER' },
  { value: 'ESPRESSO', label: 'BEAN_ROASTING_TYPE_ESPRESSO' },
  {
    value: 'OMNI',
    label: 'BEAN_ROASTING_TYPE_OMNI',
    hint: 'BEAN_PAGE_OMNI_HINT',
  },
];

/** "Unknown" first, then the roast types in the order of the app. */
const ROAST_TYPES: readonly ChoiceOption<string>[] = Object.keys(
  ROASTS_ENUM,
).map((key) => ({ value: key, label: `ROAST_TYPE_${key}` }));

const FREEZING_STORAGES: readonly ChoiceOption<string>[] = Object.keys(
  BEAN_FREEZING_STORAGE_ENUM,
).map((key) => ({ value: key, label: `BEAN_FREEZING_STORAGE_TYPE_${key}` }));

/**
 * Adding and editing a bean or a green bean on one page instead of tabs:
 * the bag, its roast, its origins and the tasting, each field where the
 * bean fields of the settings put it, the rest in "More fields". Closing
 * with changes asks first; "Save" writes the changed fields once, through
 * the commands of the beans.
 */
@Component({
  selector: 'app-bean-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page', '[class.bq-large]': 'large()' },
  providers: [OriginSuggestions],
  imports: [
    TranslatePipe,
    NgTemplateOutlet,
    PiecesComponent,
    BeanDateRowComponent,
    BeanOriginsComponent,
    BeanQuickStartComponent,
    CardValuesComponent,
    CellComponent,
    CellGridComponent,
    DetailHeadComponent,
    FieldRowComponent,
    HeaderComponent,
    HeadTypingDirective,
    MoreRowComponent,
    NoteCardComponent,
    PhotoAddComponent,
    RecognisedMarkComponent,
    RoastSwatchesComponent,
    HeadSaveComponent,
    SegmentComponent,
    StarRatingComponent,
    StepperComponent,
    ThumbComponent,
    IonButton,
    IonContent,
    IonHeader,
    IonIcon,
    IonToggle,
  ],
  styleUrl: './bean-form.component.scss',
  templateUrl: './bean-form.component.html',
})
export class BeanFormComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /** At large text every row stands below its label (as the field rows do). */
  protected readonly large = largeTextOf(() => this.host.nativeElement);
  private readonly injector = inject(Injector);
  private readonly modalController = inject(ModalController);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly announcer = inject(Announcer);
  private readonly settingsStore = inject(SettingsStore);
  private readonly beanStore = inject(BeanStore);
  private readonly greenBeanStore = inject(GreenBeanStore);
  private readonly machineStore = inject(RoastingMachineStore);
  private readonly devices = inject(DeviceState);
  private readonly clock = inject(AppClock);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiImage = inject(UIImage);
  private readonly roastOpener = inject(RoastOpener);
  private readonly saving = new BeanFormSaving();
  private readonly text = appText();
  protected readonly language = appLanguage();
  protected readonly announce = announceStep();
  protected readonly announceCount = suggestionCountAnnouncer();

  public static readonly COMPONENT_ID = 'bean-form';

  /** `green` adds or edits a green bean. */
  public readonly kind = input<'bean' | 'green'>('bean');
  /** The bean to edit; none for a new one. */
  public readonly bean = input<DeepReadonly<IBean> | undefined>(undefined);
  /** The green bean to edit. */
  public readonly greenBean = input<DeepReadonly<IGreenBean> | undefined>(
    undefined,
  );
  /** A bean to repeat, or one read from a code, a share or photos. */
  public readonly template = input<DeepReadonly<IBean> | undefined>(undefined);
  /** The day `template` was bought, where the sheet to buy it again knows it. */
  public readonly buyDate = input<string | undefined>(undefined);
  /** The bean to buy again, to which the new bag may belong. */
  public readonly rebuy = input<RebuyTarget | undefined>(undefined);
  /** A green bean to repeat. */
  public readonly greenTemplate = input<DeepReadonly<IGreenBean> | undefined>(
    undefined,
  );
  /** The page takes over the photos of the template instead of copying them. */
  public readonly reuseAttachments = input(false);
  /** The template came from photos of the pack: its fields are marked as recognised. */
  public readonly recognised = input(false);
  /** How many photos of the pack the import read; 0 where it is not known. */
  public readonly photoCount = input(0);
  /** What the import made of the product page, where one was given. */
  public readonly productPage = input<ProductPageResult | undefined>(undefined);
  /** "Scan · AI import" at the top of a new bean; `aiImport` where the import is offered. */
  public readonly quickStart = input(false);
  public readonly aiImport = input(false);
  /** The welcome screen says itself that the bean was added. */
  public readonly hideToastMessage = input(false);
  /** The page is done, `true` when it saved. */
  public readonly closed = output<boolean>();
  /** Closed beside a list for the scan or the import from photos; in a dialog its role says so. */
  public readonly startedFrom = output<string>();

  protected readonly green = computed(() => this.kind() === 'green');
  protected readonly editing = computed(
    () => !!(this.green() ? this.greenBean() : this.bean()),
  );
  protected readonly title = computed(() =>
    this.green()
      ? this.editing()
        ? 'BEAN_PAGE_EDIT_GREEN'
        : 'BEAN_PAGE_ADD_GREEN'
      : this.editing()
        ? 'BEAN_PAGE_EDIT'
        : 'ADD_BEAN',
  );
  protected readonly settings = this.settingsStore.settings;
  // Only the parts of the settings the page reads, so another setting
  // changes nothing here.
  protected readonly beanFields = computed(
    () => this.settings().bean_manage_parameters,
  );
  private readonly freezing = computed(
    () => this.settings().freeze_coffee_beans,
  );
  private readonly currency = computed(() => this.settings().currency);
  private readonly ratingScale = computed(
    () => ({
      scale: Number(this.settings().bean_rating) || 5,
      step: Number(this.settings().bean_rating_steps) || 1,
    }),
    { equal: (a, b) => a.scale === b.scale && a.step === b.step },
  );

  /** What the page started from, as it would be stored. */
  public readonly start = linkedSignal<BeanDraft>(() => this.opened());
  /** The fields as changed on the page; numbers as typed live in `typed`. */
  // From what opened, not from `start`: the photos of a template arrive
  // later and must not take back what was typed meanwhile.
  public readonly draft = linkedSignal<BeanDraft>(() =>
    structuredClone(this.opened()),
  );
  /** Reset with the draft: beside a list the form stays for the entry edited next. */
  private readonly typed = linkedSignal<ReadonlyMap<string, string>>(() => {
    this.opened();
    return new Map();
  });
  protected readonly nameMissing = signal(false);

  protected readonly frozenOpen = linkedSignal(() =>
    hasFrozenData(this.opened()),
  );
  protected readonly moreOpen = signal(false);

  /** The photo field puts its photos on this entry. */
  protected readonly photos = linkedSignal(() => {
    const entry = this.green() ? new GreenBean() : new Bean();
    entry.config.uuid = this.opened().config?.uuid ?? '';
    entry.attachments = [...(this.opened().attachments ?? [])];
    return entry;
  });

  private readonly equipment = injectEquipmentForm({
    initial: () => ({
      // What was changed before it opened is lost with it as well.
      fields: this.rebuy()?.changed ? undefined : this.start(),
      photos: this.start().attachments ?? [],
    }),
    current: () => ({
      fields: this.draft(),
      photos: this.photos().attachments,
    }),
    closed: this.closed,
    photos: () => this.photos(),
  });
  /** Beside the list: its title and headings are a level lower. */
  protected readonly inPane = !this.equipment.hostModal;
  protected readonly sectionLevel = this.inPane ? 3 : null;
  protected readonly busy = this.equipment.saving;
  protected readonly saved = this.equipment.saved;

  private readonly opened = computed<BeanDraft>(() => {
    if (this.green()) {
      const greenBean = this.greenBean();
      if (greenBean) {
        return structuredClone(greenBean) as BeanDraft;
      }
      const template = this.greenTemplate();
      const repeated = template ? repeatedGreenBean(template) : undefined;
      return ingestGreenBean(
        JSON.stringify({
          ...repeated,
          bean_information: newGreenBeanOrigins(repeated?.bean_information),
          attachments: [],
        }),
      );
    }
    const bean = this.bean();
    if (bean) {
      return structuredClone(bean) as BeanDraft;
    }
    return ingestBean(
      JSON.stringify({
        ...newBeanStart(this.template()),
        ...(this.buyDate() ? { buyDate: this.buyDate() } : {}),
      }),
    );
  });

  private readonly content = viewChild.required(IonContent);
  private readonly detailHead = viewChild(DetailHeadComponent);
  private readonly quickStartHead = viewChild(BeanQuickStartComponent);
  /** What the head has below its bar; a new green bean has nothing there. */
  protected readonly head = computed(
    () => this.detailHead() ?? this.quickStartHead(),
  );
  protected readonly name = computed(() => textOf(this.draft().name).trim());
  /** The first photo, which the photo field tells of as it changes. */
  protected readonly cover = linkedSignal<string | undefined>(
    () => this.photos().attachments[0],
  );
  /** The colour of the picture without a photo: half a degree of before is rounded up. */
  protected readonly roastStage = computed(() =>
    this.green() ? 0 : Math.ceil(this.degree()),
  );
  /** The first section and the sign it shares with the picture. */
  protected readonly section = computed(() =>
    this.green()
      ? { title: 'PROFILE_HUB.GREEN_BEANS', icon: 'beanconqueror-nodo-sack' }
      : {
          title: 'BEAN_FORM_SECTION_BEAN',
          icon: 'beanconqueror-nodo-coffee-bean',
        },
  );
  private readonly words = viewChild.required(HeadTypingDirective);
  /**
   * While words are typed it stays as it was: a longer roaster would take another line
   * and move the field it is typed in.
   */
  protected readonly headLines = linkedSignal<
    { line: ReturnType<typeof beanFormLine>; isHeld: boolean },
    ReturnType<typeof beanFormLine>[]
  >({
    source: () => ({
      line: this.green() ? [] : beanFormLine(this.draft(), this.text),
      isHeld: this.words().typing(),
    }),
    computation: ({ line, isHeld }, before) =>
      isHeld && before ? before.value : [line],
  });
  /** A word whose room is kept while there is no line yet. */
  protected readonly headRoom = computed(() =>
    this.green() ? [] : [this.text('BEAN_DATA_ROASTER')],
  );

  /** The places of the fields, from what the page opened with, so nothing jumps while typing. */
  protected readonly layout = computed(() =>
    this.green()
      ? greenBeanFormLayout(this.start())
      : beanFormLayout(this.beanFields(), this.start(), this.freezing()),
  );
  /** The folded fields that hold a value, named in "More fields". */
  protected readonly moreSummary = computed(() =>
    moreFilled(this.layout().more, this.draft()).map((label) =>
      this.text(label),
    ),
  );
  private readonly custom = computed(
    () =>
      this.draft().roast === ('CUSTOM_ROAST' as ROASTS_ENUM) ||
      positiveText(this.start().roast_custom),
  );
  protected readonly blocks = computed(() => {
    const { sections, more } = this.layout();
    const custom = this.custom();
    return {
      // The name stands beside the photo.
      bean: beanBlocks(
        sections.bean.filter((key) => key !== 'name'),
        false,
      ),
      roast: beanBlocks(sections.roast, custom),
      tasting: beanBlocks(sections.tasting, false),
      frozen: beanBlocks(this.layout().frozen, false),
      more: more.map((group) => ({
        label: group.label,
        blocks: beanBlocks(
          group.fields.map((field) => field.key),
          custom,
        ),
      })),
    };
  });
  protected readonly showOrigins = computed(
    () => this.layout().sections.origin.length > 0,
  );
  /** The mix and the origins have a switch each. */
  protected readonly originPart = computed(() => {
    const { origin } = this.layout().sections;
    if (!origin.includes('bean_information')) {
      return 'mix';
    }
    return origin.includes('beanMix') ? 'all' : 'origins';
  });
  protected readonly moreLabelled = computed(
    () => this.layout().more.length > 1,
  );

  protected readonly recognisedSet = computed<ReadonlySet<string>>(() => {
    const template = this.template();
    return this.recognised() && template
      ? recognisedFields(template)
      : new Set();
  });
  /** "From 2 photos recognised: 12 fields", without the photos where their count is unknown. */
  private readonly recognisedText = computed(() => {
    const count = this.recognisedSet().size;
    const photos = this.photoCount();
    const language = this.language();
    if (count === 0) {
      return '';
    }
    if (photos === 0) {
      return this.text(
        pluralKey('BEAN_PAGE_RECOGNISED_FIELDS', count, language),
        {
          count,
        },
      );
    }
    const from = this.text(
      pluralKey('BEAN_PAGE_FROM_PHOTOS', photos, language),
      {
        count: photos,
      },
    );
    const fields = this.text(
      pluralKey('BEAN_PAGE_RECOGNISED_COUNT', count, language),
      { count },
    );
    return `${from} ${fields}`;
  });

  private readonly productPageText = computed(() => {
    const result = this.productPage();
    return result ? this.text(PRODUCT_PAGE_TEXTS[result]) : '';
  });

  /** What the import did, before the fields. */
  protected readonly notes = computed(() =>
    [this.recognisedText(), this.productPageText()].filter((note) => !!note),
  );

  private readonly roasterSuggest = computed<Suggest>(() => {
    const { counts } = countValues(this.beanStore.entries(), (bean) =>
      typeof bean.roaster === 'string' && bean.roaster.trim() !== ''
        ? [bean.roaster]
        : [],
    );
    const pool = originPool(
      [...counts].map(([value, count]) => ({ value, count })),
      [],
    );
    return (text, limit) => originSuggestions(pool, text, limit);
  });
  private readonly scaleShown = computed(() => this.devices.scaleConnected());

  /** Every cell of the page, by its field. */
  protected readonly cells = computed<Readonly<Record<string, CellView>>>(
    () => {
      const draft = this.draft() as Record<string, unknown>;
      const cost = costCell(draft.cost, this.language(), this.currency());
      return Object.fromEntries(
        Object.keys(LABELS).map((key) => [
          key,
          this.cellView(key, draft, cost),
        ]),
      );
    },
  );

  private cellView(
    key: string,
    draft: Readonly<Record<string, unknown>>,
    cost: { value: string; unit: string },
  ): CellView {
    const number = NUMBER_KEYS.has(key);
    const nameMissing =
      key === 'name' &&
      this.nameMissing() &&
      !hasBeanName({ name: textOf(draft.name) });
    return {
      label: LABELS[key],
      value: this.typed().get(key) ?? this.shownValue(key, draft, cost.value),
      kind: cellKind(key, number),
      multiline: MULTILINE_KEYS.has(key),
      rows: NOTE_KEYS.has(key) ? 3 : 1,
      placeholder: key === 'name' ? this.text('FORM_NAME_PLACEHOLDER') : '–',
      literal: key === 'url' || key === 'ean_article_number',
      unit: UNITS[key] ?? (key === 'cost' ? cost.unit : ''),
      unitSaid: key === 'weight' ? this.text('BEAN_PAGE_GRAMS_SAID') : '',
      required: key === 'name',
      error: nameMissing ? 'BEAN.VALIDATION.NAME_REQUIRED' : '',
      recognised: this.recognisedSet().has(key),
      wide: WIDE_KEYS.has(key),
      scale: SCALES[key] && this.scaleShown() ? SCALES[key] : '',
      suggest: key === 'roaster' ? this.roasterSuggest() : undefined,
    };
  }

  /** A stored value as its cell shows it, before anything is typed. */
  private shownValue(
    key: string,
    draft: Readonly<Record<string, unknown>>,
    cost: string,
  ): string {
    if (key === 'cost') {
      return cost;
    }
    return NUMBER_KEYS.has(key)
      ? cellNumberText(draft[key], this.language())
      : textOf(draft[key]);
  }

  protected readonly dateKeys = DATE_KEYS;
  /** The dates that take a row of their own. */
  protected readonly wideDates = computed<ReadonlySet<string>>(() => {
    const { bean, roast, tasting, frozen, more } = this.blocks();
    const dates = this.dates();
    return new Set(
      [bean, roast, tasting, frozen, ...more.map((group) => group.blocks)]
        .flat()
        .flatMap((block) =>
          block.kind === 'cells'
            ? [...wideDates(block.keys, (key) => positiveText(dates[key]))]
            : [],
        ),
    );
  });

  /** The dates by their field, for the date rows. */
  protected readonly dates = computed(
    () => this.draft() as Readonly<Record<string, unknown>>,
  );
  /**
   * A roast date in the future is an error, but only a hint on a bean stored
   * with it, so its other fields can still be changed.
   */
  protected readonly roastDateNote = computed(() => {
    const date = this.draft().roastingDate;
    const note = roastDateAhead(date, this.clock.today())
      ? 'BEAN_ROAST_DATE_FUTURE'
      : '';
    return this.editing() && date === this.start().roastingDate
      ? { error: '', hint: note }
      : { error: note, hint: '' };
  });
  protected readonly dateFormat = computed(() => this.settings().date_format);

  protected readonly roastingTypes = ROASTING_TYPES;
  protected readonly roastingType = computed(() => {
    const type = this.draft().bean_roasting_type as string | undefined;
    return type && type !== 'UNKNOWN' ? type : null;
  });
  /** Older versions stored some as text. */
  protected readonly degree = computed(() =>
    positiveDecimal(this.draft().roast_range),
  );
  /** The roast degree as written in the head of its swatches, "2,5" for a half one of before. */
  protected readonly degreeText = computed(() => {
    const degree = this.degree();
    return degree > 0 ? typedNumberText(degree, this.language()) : '';
  });
  /** An unknown roast type shows "–" like any empty value ('' here). */
  protected readonly roastType = computed(() => {
    const roast = (this.draft().roast as string | undefined) ?? 'UNKNOWN';
    const known = roast in ROASTS_ENUM && roast !== 'UNKNOWN';
    return {
      value: roast,
      label: known ? this.text(`ROAST_TYPE_${roast}`) : '',
    };
  });
  protected readonly storage = computed(() => {
    const storage =
      (this.draft().frozenStorageType as string | undefined) ?? 'UNKNOWN';
    const known =
      storage in BEAN_FREEZING_STORAGE_ENUM && storage !== 'UNKNOWN';
    return {
      value: storage,
      label: known ? this.text(`BEAN_FREEZING_STORAGE_TYPE_${storage}`) : '',
    };
  });
  protected readonly rating = computed(() => {
    const { scale, step } = this.ratingScale();
    return beanRatingControl(
      positiveDecimal(this.draft().rating),
      positiveDecimal(this.start().rating),
      scale,
      step,
    );
  });

  /** "Self-roasted from …" with the roast to read, for a bean roasted here. */
  public readonly roast = computed(() => {
    const uuid = this.draft().bean_roast_information?.bean_uuid;
    if (this.green() || !uuid) {
      return undefined;
    }
    // As stored: the roast mask saves the roast on its own.
    const draft =
      this.beanStore.byUuid().get(this.bean()?.config.uuid ?? '') ??
      this.draft();
    const machineUuid = draft.bean_roast_information?.roaster_machine;
    const machine = this.machineStore
      .entries()
      .find((entry) => entry.config.uuid === machineUuid);
    const greenBean = this.greenBeanStore
      .entries()
      .find((entry) => entry.config.uuid === uuid);
    return {
      from: greenBean?.name ?? '',
      greenBean,
      values: roastValues(draft, machine?.name ?? '', this.language()).map(
        (value) => this.roastValue(value),
      ),
    };
  });

  private roastValue({ label, value, unit, words }: RoastValue): CardValue {
    const named = { key: label, label: this.text(label) };
    return value === ''
      ? { ...named, shown: '–', spoken: this.text('A11Y.CELL_EMPTY') }
      : {
          ...named,
          shown: unit ? `${value} ${unit}` : value,
          ...(!words && { figure: { number: value, unit } }),
        };
  }

  /** The roasts of a green bean being edited, from all beans once per change of them. */
  private readonly roastsOfGreenBean = computed(() => {
    const greenBean = this.greenBean();
    return this.green() && greenBean
      ? roastUse(this.beanStore.entries(), greenBean.config.uuid)
      : undefined;
  });

  /** "Stock · 2 400 g" of a green bean being edited. */
  protected readonly stock = computed(() => {
    const use = this.roastsOfGreenBean();
    return use
      ? greenBeanStock(this.draft().weight, use, this.language(), this.text)
      : undefined;
  });

  /** What the folded freezing holds, so nothing stored is hidden unsaid. */
  protected readonly frozenSummary = computed(() => {
    const draft = this.draft();
    const format = this.dateFormat();
    const parts = [
      draft.frozenDate &&
        this.text('BEAN_PAGE_FROZEN_ON', {
          date: dateShown(draft.frozenDate, format),
        }),
      draft.unfrozenDate &&
        this.text('BEAN_PAGE_UNFROZEN_ON', {
          date: dateShown(draft.unfrozenDate, format),
        }),
      this.storage().value !== 'UNKNOWN' && this.storage().label,
      textOf(draft.frozenNote).trim(),
    ];
    return parts.filter((part): part is string => !!part);
  });

  public constructor() {
    addIcons({
      closeOutline,
      pencilOutline,
      chevronDownOutline,
      chevronForwardOutline,
    });
    // With two scales one is connected for weighing beans when none is.
    inject(ScaleSwitch).forBeans();
  }

  /**
   * Fills in what has to be loaded first: the photos of a template are
   * copied, as the new bean must not share their files.
   */
  public async ionViewWillEnter(): Promise<void> {
    this.saving.trackOpen(this.green(), this.editing());
    const template = this.green() ? this.greenTemplate() : this.template();
    if (!template || this.editing()) {
      return;
    }
    const photos = template.attachments ?? [];
    const attachments =
      this.green() || !this.reuseAttachments()
        ? await this.saving.copyPhotos(photos)
        : [...photos];
    const entry = this.photos();
    // Copied or taken over: left without saving, their files go again.
    attachments.forEach((path) => this.uiImage.photoAdded(entry, path));
    // Only the photos change: what was typed meanwhile stays.
    entry.attachments = [...attachments, ...entry.attachments];
    this.cover.set(entry.attachments[0]);
    this.start.update((start) => ({ ...start, attachments }));
    this.draft.update((draft) => ({ ...draft, attachments }));
  }

  /**
   * Once Ionic has opened the page, the title takes the focus, so the page
   * is read from its name on; only while the focus is still where Ionic put
   * it, never away from a field reached first.
   */
  public ionViewDidEnter(): void {
    const active = document.activeElement;
    const modal = this.host.nativeElement.closest('ion-modal');
    if (!active || active === document.body || active === modal) {
      this.host.nativeElement
        .querySelector<HTMLElement>('#bean-form-title')
        ?.focus();
    }
  }

  /** "×", Android back and Escape: asks first when something changed. */
  public close(): Promise<void> {
    return this.equipment.guard.confirmDismiss();
  }

  protected toTop(): void {
    void this.content().scrollToTop(300);
  }

  protected set(key: string, value: unknown): void {
    this.draft.update((draft) => ({ ...draft, [key]: value }));
  }

  protected typedValue(key: string, text: string): void {
    if (NUMBER_KEYS.has(key)) {
      this.typed.update((typed) => new Map(typed).set(key, text));
      this.set(key, positiveDecimal(text, this.language()));
    } else {
      this.set(key, text);
    }
  }

  protected setOrigins(origins: IBeanInformation[]): void {
    this.set('bean_information', origins);
  }

  protected setRating(value: number | null): void {
    this.set('rating', value ?? 0);
  }

  protected setRoastingType(value: string | null): void {
    this.set('bean_roasting_type', value ?? 'UNKNOWN');
  }

  protected takeScaleWeight(): void {
    let weight: number;
    try {
      weight = Math.round((this.devices.scale()?.getWeight() ?? 0) * 10) / 10;
    } catch {
      // A scale that cannot be read leaves the weight as it is.
      return;
    }
    this.typed.update((typed) => {
      const next = new Map(typed);
      next.delete('weight');
      return next;
    });
    this.set('weight', weight);
  }

  /** The green bean a bean was roasted from, on the page of its own. */
  protected async openGreenBean(): Promise<void> {
    const greenBean = this.roast()?.greenBean;
    if (greenBean) {
      await openFormModal(this.modalController, BeanFormComponent, {
        kind: 'green',
        greenBean,
      });
    }
    this.focus('#bean-form-from');
  }

  /** The roast mask, for the roast data of a self-roasted bean. */
  protected async editRoast(): Promise<void> {
    const bean = this.bean();
    if (bean) {
      await this.roastOpener.edit(bean);
    }
    this.focus('#bean-form-roast-edit');
  }

  protected async chooseRoastType(): Promise<void> {
    const chosen = await openChosen<string>(
      this.modalController,
      this.tabletLayout.tablet(),
      ChoiceSheetComponent,
      {
        title: this.text('BEAN_DATA_ROAST_NAME_TYPE'),
        options: ROAST_TYPES,
        value: this.roastType().value,
      },
    );
    // A custom roast name stays when another type is chosen.
    if (chosen !== undefined) {
      this.set('roast', chosen);
    }
    this.focus('#bean-form-roast');
  }

  protected async chooseStorage(): Promise<void> {
    const chosen = await openChosen<string>(
      this.modalController,
      this.tabletLayout.tablet(),
      ChoiceSheetComponent,
      {
        title: this.text('BEAN_DATA_FROZEN_STORAGE_TYPE'),
        options: FREEZING_STORAGES,
        value: this.storage().value,
      },
    );
    if (chosen !== undefined) {
      this.set('frozenStorageType', chosen);
    }
    this.focus('#bean-form-frozenStorageType');
  }

  /** "Scan" or "AI import": closes the empty page for the flow that fills it. */
  protected async startFrom(role: string): Promise<void> {
    if (!(await this.equipment.guard.confirmLeave())) {
      return;
    }
    this.closed.emit(false);
    this.startedFrom.emit(role);
    await this.equipment.hostModal?.dismiss(undefined, role);
  }

  public save(): Promise<void> {
    return this.equipment.run(() => this.store());
  }

  /** Beside a list: whether another entry may replace the form. */
  public confirmLeave(): Promise<boolean> {
    return this.equipment.guard.confirmLeave();
  }

  private async store(): Promise<void> {
    const draft = this.draft();
    if (!hasBeanName({ name: textOf(draft.name) })) {
      this.nameMissing.set(true);
      this.announcer.announce(this.text('BEAN.VALIDATION.NAME_REQUIRED'));
      this.focus('#bean-form-name input, #bean-form-name textarea');
      return;
    }
    // The day may have changed since the clock last ticked.
    this.clock.tick();
    const { error } = this.roastDateNote();
    if (error) {
      this.announcer.announce(this.text(error));
      this.focus('#bean-form-roastingDate .date');
      // The focus shows only the button; the message is below it.
      revealAfterRender(this.injector, () =>
        this.host.nativeElement.querySelector('#bean-form-roastingDate'),
      );
      return;
    }
    const fields = changedFields(this.start(), {
      ...draft,
      attachments: [...this.photos().attachments],
    });
    const rebuy = this.rebuy();
    let done: PacksDone | undefined;
    const saved = await storedOrReported(this.uiAlert, async () => {
      if (!rebuy) {
        return this.saving.write(this.green(), this.start(), fields);
      }
      done = await this.saving.rebuy(rebuy, this.start(), fields);
      return done !== undefined;
    });
    if (!saved) {
      return;
    }
    // Also for a new entry: its photos are the stored entry's now.
    await this.uiImage.deleteRemovedPhotos(this.photos());
    this.saving.report(
      this.green(),
      this.editing(),
      { ...this.start(), ...fields },
      this.hideToastMessage(),
    );
    await this.equipment.leave(true, done);
  }

  private focus(selector: string): void {
    focusAfterRender(this.injector, () =>
      this.host.nativeElement.querySelector<HTMLElement>(selector),
    );
  }
}

function positiveText(value: unknown): boolean {
  return typeof value === 'string' && value.trim() !== '';
}

function cellKind(key: string, number: boolean): CellView['kind'] {
  if (number || key === 'cupping_points') {
    return 'decimal';
  }
  return key === 'url' ? 'url' : 'text';
}
