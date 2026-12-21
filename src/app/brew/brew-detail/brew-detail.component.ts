import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  Injector,
  input,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';

import {
  IonButton,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  ModalController,
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  cutOutline,
  downloadOutline,
  shareSocialOutline,
  trophy,
} from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import moment from 'moment';

import {
  BrewDetailGroupId,
  brewDetailGroups,
  BrewDetailKey,
} from '../../../brew-session/rules/brewDetailGroups';
import {
  BREW_DETAIL_FIELDS,
  brewFieldLayout,
} from '../../../brew-session/rules/brewFieldLayout';
import { closeWhenGone } from '../../../classes/angular/close-when-gone';
import { Brew } from '../../../classes/brew/brew';
import { BrewFlow } from '../../../classes/brew/brewFlow';
import { Preparation } from '../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { brewMarksIn } from '../../../components/brews/graph/brew-marks';
import { FlowProfileReader } from '../../../components/brews/graph/flow-profile-reader.service';
import { GraphButtonComponent } from '../../../components/brews/graph/graph-button/graph-button.component';
import { PhotoViewComponent } from '../../../components/photo-view/photo-view.component';
import { ActionSheetComponent } from '../../../components/ui/action-sheet/action-sheet.component';
import {
  CardHeartComponent,
  CardRating,
  CardRatingComponent,
} from '../../../components/ui/card-marks/card-marks.component';
import {
  CardValue,
  CardValuesComponent,
} from '../../../components/ui/card-values/card-values.component';
import { DetailBarComponent } from '../../../components/ui/detail/detail-bar.component';
import { DetailGroupComponent } from '../../../components/ui/detail/detail-group.component';
import { DetailHeadComponent } from '../../../components/ui/detail/detail-head.component';
import { SaveLineComponent } from '../../../components/ui/save-line/save-line.component';
import { ThumbComponent } from '../../../components/ui/thumb/thumb.component';
import BREW_TRACKING from '../../../data/tracking/brewTracking';
import { BREW_ACTION } from '../../../enums/brews/brewAction';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { IBrew } from '../../../interfaces/brew/iBrew';
import { BrewBeanNames } from '../../../services/brewBeanNames/brew-bean-names';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { ShareService } from '../../../services/shareService/share-service.service';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBeanHelper } from '../../../services/uiBeanHelper';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { UIExcel } from '../../../services/uiExcel';
import { UIFileHelper } from '../../../services/uiFileHelper';
import { UIGraphHelper } from '../../../services/uiGraphHelper';
import { UIHelper } from '../../../services/uiHelper';
import { UILog } from '../../../services/uiLog';
import { UIMillHelper } from '../../../services/uiMillHelper';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { VisualizerService } from '../../../services/visualizerService/visualizer-service.service';
import {
  BrewCardField,
  brewCardLabel,
} from '../../../stores/brews/brew-card-rules';
import { BrewCommands } from '../../../stores/brews/brew-commands';
import { BrewListStore } from '../../../stores/brews/brew-list.store';
import { toLegacyBrew } from '../../../stores/brews/brew-overview.store';
import {
  applyFlowCut,
  beforeCutPathOf,
  FlowCutSave,
} from '../../../stores/brews/flow-cut-rules';
import { averageFlow, peakFlow } from '../../../stores/brews/flow-stats-rules';
import { sanremoMachineValues } from '../../../stores/brews/sanremo-brew-rules';
import { numberText } from '../../../stores/core/number-text';
import { pluralKey } from '../../../stores/core/plural-key';
import {
  amountText,
  amountValue,
  coffeeBrewTimeShown,
  figureText,
  grindText,
  millSpeedText,
  ratingText,
  settingsDay,
  timeText,
  ValueText,
} from '../../../stores/core/value-text';
import { shownBurrName } from '../../../stores/mills/burr-rules';
import { preparationPicture } from '../../../stores/preparations/preparation-rules';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { vesselText } from '../../../stores/vessels/vessel-rules';
import { CuppingAromasSheetComponent } from '../../cupping/cupping-aromas-sheet/cupping-aromas-sheet.component';
import {
  cuppingCell,
  flavorCells,
  groupedFlavors,
} from '../../cupping/cupping-texts';
import { CuppingViewSheetComponent } from '../../cupping/cupping-view-sheet/cupping-view-sheet.component';
import { VesselWording } from '../../vessel/vessel-wording';
import {
  brewCardText,
  brewCardValue,
  brewCardView,
  brewCardWords,
} from '../brew-card/brew-card-texts';
import { BrewMenu } from '../brew-menu';
import { BrewPopoverCutComponent } from '../brew-popover-cut/brew-popover-cut.component';
import { BrewPopoverExtractionComponent } from '../brew-popover-extraction/brew-popover-extraction.component';

/**
 * Lays out a brew whose preparation method is gone, as `getPreparation()`
 * does. Made on first use: the class of a method reaches this file through
 * its helpers, so it may not be defined yet while this file loads.
 */
let noPreparation: Preparation | undefined;

/** The values of the recipe the card of the brew writes, by its field. */
const CARD_FIELDS: Partial<Record<BrewDetailKey, BrewCardField>> = {
  grind_weight: 'grind_weight',
  brew_ratio: 'ratio',
  brew_time: 'brew_time',
  brew_temperature: 'brew_temperature',
  brew_temperature_time: 'brew_temperature_time',
  coffee_blooming_time: 'coffee_blooming_time',
  coffee_first_drip_time: 'coffee_first_drip_time',
  pressure_profile: 'pressure_profile',
};

/** Labels shorter than on the card, so two times share a row. */
const SHORT_LABELS: Readonly<
  Record<string, ((espresso: boolean) => string) | undefined>
> = {
  coffee_blooming_time: (espresso) =>
    espresso ? 'BREW_DETAIL_PREINFUSION' : 'BREW_DETAIL_BLOOM',
  coffee_first_drip_time: () => 'BREW_DETAIL_FIRST_DRIP',
};

/** The headings of the groups. */
const HEADINGS: Readonly<Record<BrewDetailGroupId, string>> = {
  beans: 'BREW_DETAIL_GROUP_BEANS',
  recipe: 'BREW_DETAIL_GROUP_RECIPE',
  machine: 'PREPARATION_DEVICE.TYPE_SANREMO_YOU.TITLE',
  graph: 'BREW_DETAIL_GROUP_GRAPH',
  grind: 'BREW_DETAIL_GROUP_GRIND',
  result: 'BREW_DETAIL_GROUP_RESULT',
  equipment: 'BREW_DETAIL_GROUP_EQUIPMENT',
  note: 'DETAIL_GROUP_NOTE',
  photos: 'DETAIL_GROUP_PHOTOS',
};

/** A group as the details show it. */
interface ShownGroup {
  readonly id: BrewDetailGroupId;
  readonly heading: string;
  readonly values: readonly CardValue[];
}

type ShownText = Partial<ValueText> & { readonly shown: string };

/**
 * The details of a brew, over the list it was opened from: the head as the
 * card of the brew (beans, roaster and age, day and time, trophy, rating,
 * heart), then its values in topical groups (`brewDetailGroups`): recipe,
 * the machine of a Sanremo brew, the graph, grinding, result, equipment,
 * note and photos. Bean, grinder, method, extraction yield and cupping are
 * buttons that open what they name. The bar edits and opens the sheet with
 * the actions of the graph; Repeat is the main button. It follows the stored
 * brew, and closes once the brew is deleted.
 */
@Component({
  selector: 'brew-detail',
  templateUrl: './brew-detail.component.html',
  styleUrls: ['./brew-detail.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    GraphButtonComponent,
    PhotoViewComponent,
    CardValuesComponent,
    CardRatingComponent,
    CardHeartComponent,
    DetailBarComponent,
    DetailGroupComponent,
    DetailHeadComponent,
    SaveLineComponent,
    ThumbComponent,
    IonHeader,
    IonContent,
    IonFooter,
    IonButton,
    IonIcon,
  ],
})
export class BrewDetailComponent {
  private readonly modalController = inject(ModalController);
  private readonly uiHelper = inject(UIHelper);
  private readonly uiBrewHelper = inject(UIBrewHelper);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiExcel = inject(UIExcel);
  private readonly uiBeanHelper = inject(UIBeanHelper);
  private readonly uiPreparationHelper = inject(UIPreparationHelper);
  private readonly uiMillHelper = inject(UIMillHelper);
  private readonly translate = inject(TranslateService);
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly uiAlert = inject(UIAlert);
  private readonly platform = inject(Platform);
  private readonly uiLog = inject(UILog);
  private readonly shareService = inject(ShareService);
  private readonly brewCommands = inject(BrewCommands);
  private readonly flowProfileReader = inject(FlowProfileReader);
  private readonly uiGraphHelper = inject(UIGraphHelper);
  private readonly visualizer = inject(VisualizerService);
  private readonly menu = inject(BrewMenu);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly vesselWording = inject(VesselWording);
  private readonly rows = inject(BrewListStore).rows;

  public static readonly COMPONENT_ID = 'brew-detail';
  public readonly brew = input<IBrew>();

  /** The stored state of the brew; undefined once it is deleted. */
  private readonly stored = computed(() => {
    const uuid = this.brew()?.config?.uuid;
    return uuid ? this.rows().find((row) => row.uuid === uuid)?.raw : undefined;
  });
  /**
   * The shown brew; a new instance after each change. Taken from the input at
   * once: the bar can be tapped while the modal still opens.
   */
  public readonly data = linkedSignal(() => {
    const stored = this.stored();
    if (stored) {
      return toLegacyBrew(stored);
    }
    const data = new Brew();
    const brew = this.brew();
    if (brew) {
      data.initializeByObject(this.uiHelper.copyData(brew));
    }
    return data;
  });

  public readonly loaded = signal(false);
  protected readonly menuOpen = signal(false);

  /** The graph of the brew as read from its file; undefined while it is read. */
  protected readonly flow = signal<BrewFlow | null | undefined>(undefined);
  protected readonly reference = signal<BrewFlow | null>(null);
  /** The graph being read; shared only once it is there. */
  private flowRead: Promise<void> = Promise.resolve();
  private readonly injector = inject(Injector);
  private readonly graphButton = viewChild(GraphButtonComponent);
  private readonly graphView = computed(() => this.graphButton()?.view());
  protected readonly graphMarks = computed(() =>
    brewMarksIn(this.translate, this.data()),
  );

  private readonly preparation = computed(() => this.data().getPreparation());
  private readonly mill = computed(() => this.data().getMill());
  private readonly espresso = computed(
    () => this.preparation().style_type === PREPARATION_STYLE_TYPE.ESPRESSO,
  );
  private readonly beanNames = inject(BrewBeanNames);
  private readonly settings = inject(SettingsStore).settings;
  private readonly dateFormat = computed(() => this.settings().date_format);
  private readonly bestBrewOn = computed(() => this.settings().best_brew);
  private readonly language = appLanguage();
  private readonly t = appText();
  private readonly words = brewCardWords(this.settings, this.language, this.t);
  private readonly beans = computed(() =>
    this.beanNames.view(
      this.data(),
      this.beanNames.textsOf(this.t, this.dateFormat(), this.language()),
    ),
  );

  private readonly preparations = inject(PreparationStore).entries;
  // Only the switches and the order, so other changes of the settings lay
  // nothing out anew.
  private readonly fieldSettings = computed(
    () => ({
      manage_parameters: this.settings().manage_parameters,
      brew_order: this.settings().brew_order,
    }),
    {
      equal: (a, b) =>
        a.manage_parameters === b.manage_parameters &&
        a.brew_order === b.brew_order,
    },
  );
  /**
   * The fields switched on, by the settings or the preparation of the brew.
   * They follow changes of settings and preparation while the details are
   * open, e.g. when the brew is edited from here.
   */
  private readonly layout = computed(() => {
    const uuid = this.data().method_of_preparation;
    const preparation =
      this.preparations().find((entry) => entry.config.uuid === uuid) ??
      (noPreparation ??= new Preparation());
    return brewFieldLayout(
      BREW_DETAIL_FIELDS,
      this.fieldSettings(),
      preparation,
    );
  });
  private readonly machineShown = computed(
    () =>
      this.data().preparationDeviceBrew?.type ===
      PreparationDeviceType.SANREMO_YOU,
  );

  /** The name: the beans as the card names them. */
  protected readonly name = computed(
    () => this.beans().name || this.t('BREW_CARD_NO_BEAN'),
  );
  /** "Enlarge graph: Kiambu AA, 17.12.2026". */
  protected readonly enlargeLabel = computed(() =>
    this.t('GRAPH_ENLARGE', {
      name: [
        this.name(),
        settingsDay(this.data().config.unix_timestamp, this.dateFormat()),
      ]
        .filter((part) => !!part)
        .join(', '),
    }),
  );
  /** Roaster and age of the bean, or the count of beans; day and time. */
  protected readonly lines = computed((): string[][] => {
    const brew = this.data();
    const beans = this.beans();
    const count = beans.shares.length;
    const age = count === 0 ? brew.getCalculatedBeanAge() : -1;
    const first =
      count > 0
        ? [
            this.t(pluralKey('BREW_DETAIL_BEANS', count, this.language()), {
              count,
            }),
          ]
        : [
            beans.roaster,
            age > -1 && brew.getBean()?.roastingDate
              ? this.t('BREW_DETAIL_BEAN_AGE', { day: age })
              : '',
          ].filter((part) => !!part);
    const at = brew.config.unix_timestamp;
    const when = [
      settingsDay(at, this.dateFormat()) ?? '',
      timeText(at, this.language()),
    ];
    return first.length > 0 ? [first, when] : [when];
  });
  protected readonly picture = computed(() =>
    preparationPicture(this.preparation().type),
  );
  protected readonly best = computed(
    () => !!this.bestBrewOn() && !!this.data().best_brew,
  );
  /** "★ 4" in the head, where the rating is switched on and given. */
  protected readonly rating = computed((): CardRating | undefined => {
    const brew = this.data();
    if (!this.layout().includes('rating') || !(brew.rating > 0)) {
      return undefined;
    }
    const words = this.words();
    const text = ratingText(
      brew.rating,
      words.ratingMax,
      words.ratingSteps,
      words.language,
      words.t,
    );
    return text
      ? {
          label: this.t('BREW_DATA_RATING'),
          shown: text.shown,
          spoken: text.spoken,
        }
      : undefined;
  });

  protected readonly avgFlow = computed(() => averageFlow(this.flow()));
  protected readonly peakFlow = computed(() => peakFlow(this.flow()));
  /** Average and peak flow below the graph. */
  protected readonly flowValues = computed((): CardValue[] => {
    const flows: [string, string, number][] = [
      ['flow_average', 'BREW_DETAIL_FLOW_AVERAGE', this.avgFlow()],
      ['flow_peak', 'BREW_DETAIL_FLOW_PEAK', this.peakFlow()],
    ];
    return flows.map(([key, label, flow]) => {
      const number = numberText(flow, this.language(), { max: 2 });
      return {
        key,
        label: this.t(label),
        shown: `${number} g/s`,
        figure: { number, unit: 'g/s' },
        spoken: this.t('BREW_DETAIL_FLOW_SAID', { flow: number }),
      };
    });
  });

  /** Mode and stop weight of a Sanremo brew. */
  protected readonly machineValues = computed((): CardValue[] => {
    const { mode, stopAtWeight } = sanremoMachineValues(
      this.data().preparationDeviceBrew?.params,
    );
    return [
      ...this.cell(
        'mode',
        'SANREMO_BREW.MODE',
        mode ? { shown: this.t(mode.key, mode.params) } : undefined,
      ),
      ...this.cell(
        'stop',
        'PREPARATION_DEVICE.TYPE_SANREMO_YOU.STOP_AT_WEIGHT',
        stopAtWeight === undefined
          ? undefined
          : amountValue(stopAtWeight, 'g', this.language(), 1),
      ),
    ];
  });

  protected readonly note = computed(() =>
    String(this.data().note ?? '').trim(),
  );

  /** The groups with their values; a group without one is gone. */
  protected readonly groups = computed((): ShownGroup[] => {
    const brew = this.data();
    const groups = brewDetailGroups(this.layout(), {
      machine: this.machineShown(),
      graph: !!brew.flow_profile,
      has: (key) => {
        switch (key) {
          case 'machine':
            return this.machineValues().length > 0;
          case 'note':
            return this.note() !== '';
          case 'attachments':
            return (brew.attachments?.length ?? 0) > 0;
          default:
            return this.valuesOf(key).length > 0;
        }
      },
    });
    return groups.map((group) => ({
      id: group.id,
      heading: this.t(HEADINGS[group.id]),
      values:
        group.id === 'recipe'
          ? this.recipe(group.keys)
          : group.keys.flatMap((key) => this.valuesOf(key)),
    }));
  });

  public constructor() {
    addIcons({
      cutOutline,
      downloadOutline,
      shareSocialOutline,
      trophy,
    });
    closeWhenGone(this.stored, () => this.dismiss());
  }

  public async ionViewDidEnter() {
    this.uiAnalytics.trackEvent(
      BREW_TRACKING.TITLE,
      BREW_TRACKING.ACTIONS.DETAIL,
    );
    this.loaded.set(true);
    this.flowRead = this.loadFlow();
    await this.flowRead;
  }

  /** Reads the graph of the brew with the reference it was made against. */
  private async loadFlow(): Promise<void> {
    if (!this.data().flow_profile) {
      this.flow.set(null);
      this.reference.set(null);
      return;
    }
    const [flow, reference] = await Promise.all([
      this.flowProfileReader.read(this.data().flow_profile),
      this.flowProfileReader.readReference(this.data()),
    ]);
    this.flow.set(flow);
    this.reference.set(reference.flow);
  }

  /**
   * The recipe as the card writes it: dose with quantity and ratio with
   * time in pairs, the brew time from the first drip after the temperature;
   * a profile that is an address opens it.
   */
  private recipe(keys: readonly BrewDetailKey[]): CardValue[] {
    const brew = this.data();
    const espresso = this.espresso();
    const words = this.words();
    const card = (key: BrewDetailKey): BrewCardField | undefined => {
      if (key === 'brew_quantity') {
        return espresso ? 'other_quantity' : 'quantity';
      }
      if (key === 'brew_beverage_quantity') {
        return espresso ? 'quantity' : 'other_quantity';
      }
      return CARD_FIELDS[key];
    };
    const fields = keys.map(card).filter((field) => field !== undefined);
    const cells = brewCardView({
      level: 'detailed',
      fields: { short: fields, more: [] },
      expanded: false,
      espresso,
      value: (field) =>
        brewCardValue(
          field,
          this.t(brewCardLabel(field, espresso)),
          brewCardText(brew, field, espresso, words),
        ),
      t: this.t,
    }).cells.map((cell) =>
      SHORT_LABELS[cell.key]
        ? {
            ...cell,
            label: this.t(SHORT_LABELS[cell.key](espresso)),
            labelSaid: undefined,
          }
        : cell.key === 'pressure_profile'
          ? {
              ...cell,
              wide: true,
              link: !!brew.pressure_profile?.toLowerCase().startsWith('http'),
            }
          : cell,
    );
    const coffee = keys.includes('calculated_coffee_brew_time')
      ? this.valuesOf('calculated_coffee_brew_time')
      : [];
    const after = cells.findIndex((cell) => cell.key === 'brew_temperature');
    const at = after < 0 ? cells.length : after + 1;
    return [...cells.slice(0, at), ...coffee, ...cells.slice(at)];
  }

  /** The cells of `key`; none where the brew has no value. */
  private valuesOf(key: BrewDetailKey): CardValue[] {
    return this.cells[key]?.() ?? [];
  }

  private readonly recipeOf = (key: BrewDetailKey) => () => this.recipe([key]);
  private readonly cardOf = (key: BrewDetailKey, field: BrewCardField) => () =>
    this.cardCell(key, field);
  /** The mill of the brew; none without one. */
  private shownMill() {
    return this.data().mill ? this.mill() : undefined;
  }

  /** How each value of the details is written. */
  private readonly cells: Partial<Record<BrewDetailKey, () => CardValue[]>> = {
    grind_weight: this.recipeOf('grind_weight'),
    brew_quantity: this.recipeOf('brew_quantity'),
    brew_beverage_quantity: this.recipeOf('brew_beverage_quantity'),
    brew_ratio: this.recipeOf('brew_ratio'),
    brew_time: this.recipeOf('brew_time'),
    brew_temperature: this.recipeOf('brew_temperature'),
    brew_temperature_time: this.recipeOf('brew_temperature_time'),
    coffee_blooming_time: this.recipeOf('coffee_blooming_time'),
    coffee_first_drip_time: this.recipeOf('coffee_first_drip_time'),
    pressure_profile: this.recipeOf('pressure_profile'),
    tds: this.cardOf('tds', 'tds'),
    coffee_type: this.cardOf('coffee_type', 'coffee_type'),
    coffee_concentration: this.cardOf(
      'coffee_concentration',
      'coffee_concentration',
    ),
    method_of_preparation_tool: this.cardOf(
      'method_of_preparation_tool',
      'method_of_preparation_tool',
    ),
    water: this.cardOf('water', 'water'),
    bean_type: () => this.beanShares(),
    bean_weight_in: () => this.beanWeightIn(),
    grind_size: () =>
      this.cell(
        'grind_size',
        'BREW_DATA_GRIND_SIZE',
        grindText(
          this.data().grind_size,
          this.shownMill(),
          this.language(),
          this.t,
        ),
      ),
    burr: () =>
      this.cell('burr', 'BREW_DATA_MILL_BURR', {
        shown: shownBurrName(this.shownMill(), this.data()),
      }),
    // A grinder without speed or timer has no such value.
    mill_speed: () =>
      this.shownMill()?.has_adjustable_speed === false
        ? []
        : this.cell(
            'mill_speed',
            'MILL_SPEED',
            millSpeedText(this.data().mill_speed, this.language(), this.t),
          ),
    mill_timer: () =>
      this.shownMill()?.has_timer === false
        ? []
        : this.cardCell('mill_timer', 'mill_timer'),
    calculated_extraction_yield: () =>
      this.cardCell('calculated_extraction_yield', 'ey', { link: true }),
    mill: () =>
      this.cell(
        'mill',
        'BREW_DATA_MILL',
        { shown: this.shownMill()?.name ?? '' },
        { link: true, wide: true },
      ),
    method_of_preparation: () =>
      this.cell(
        'method_of_preparation',
        'BREW_DATA_PREPARATION_METHOD',
        {
          shown: this.data().method_of_preparation
            ? this.preparation().name
            : '',
        },
        { link: true, wide: true },
      ),
    vessel: () => this.vessel(),
    calculated_coffee_brew_time: () =>
      this.cell(
        'calculated_coffee_brew_time',
        'BREW_DATA_CALCULATED_COFFEE_BREW_TIME',
        figureText(
          coffeeBrewTimeShown(
            this.data(),
            this.words().msDigits,
            this.language(),
          ) ?? '',
        ),
      ),
    // A given rating stands in the head.
    rating: () =>
      this.data().rating > 0
        ? []
        : this.cell('rating', 'BREW_DATA_RATING', {
            shown: this.t('VALUE_NOT_RATED'),
          }),
    flavors: () => this.flavorCell(),
    cupping: () => [
      cuppingCell(
        this.t('BREW_HEADER_CUPPING'),
        this.data().cupping,
        this.data().cupped_flavor,
        this.translate,
        this.language(),
      ),
    ],
    cupping_note: () =>
      this.cell(
        'cupping_note',
        'BREW_DETAIL_CUPPING_NOTE',
        { shown: String(this.data().cupping?.notes ?? '').trim() },
        { wide: true },
      ),
  };

  private vessel(): CardValue[] {
    const brew = this.data();
    const vessel = brew.vessel ? brew.getVessel() : undefined;
    return this.cell('vessel', 'BREW_DATA_VESSEL', {
      shown: vessel
        ? vesselText(vessel, (grams) => this.vesselWording.grams(grams))
        : '',
    });
  }

  /** A value of the card of the brew, under the name the card gives it. */
  private cardCell(
    key: BrewDetailKey,
    field: BrewCardField,
    more: Partial<CardValue> = {},
  ): CardValue[] {
    const espresso = this.espresso();
    const text = brewCardText(this.data(), field, espresso, this.words());
    return text
      ? [
          {
            ...brewCardValue(
              field,
              this.t(brewCardLabel(field, espresso)),
              text,
            ),
            key,
            ...more,
          },
        ]
      : [];
  }

  private cell(
    key: string,
    label: string,
    text: ShownText | undefined,
    more: Partial<CardValue> = {},
  ): CardValue[] {
    return text?.shown
      ? [
          {
            key,
            label: this.t(label),
            shown: text.shown,
            spoken: text.spoken,
            figure: text.figure,
            ...more,
          },
        ]
      : [];
  }

  /** The weight of the beans, of several beans with their shares. */
  private beanWeightIn(): CardValue[] {
    const [value] = this.cardCell('bean_weight_in', 'bean_weight_in');
    const shares = this.beans().beanWeightInText;
    if (!value || !shares) {
      return value ? [value] : [];
    }
    return [
      {
        ...value,
        wide: true,
        figure: undefined,
        shown: `${value.shown} · ${shares}`,
        spoken: `${value.spoken ?? value.shown}, ${shares}`,
      },
    ];
  }

  /**
   * The bean, or one line per bean, "Kiambu AA · 9 g", each opening its
   * bean; a bean that is gone opens nothing.
   */
  private beanShares(): CardValue[] {
    const { name, shares } = this.beans();
    if (shares.length === 0) {
      return this.cell(
        'bean',
        'BREW_DATA_BEAN_TYPE',
        { shown: name },
        { wide: true, link: !!this.data().getBean()?.config?.uuid },
      );
    }
    return shares.map((share, index) => {
      const grams = amountText(share.grindWeight, 'g', this.language(), 1);
      return {
        key: `bean-${index}`,
        label: this.t('BREW_DETAIL_BEAN_NUMBER', { number: index + 1 }),
        shown: grams ? `${share.label} · ${grams}` : share.label,
        wide: true,
        link: !!share.bean,
      };
    });
  }

  /** The aromas of the brew, those of the wheel with their colour. */
  private flavorCell(): CardValue[] {
    return flavorCells(
      'flavors',
      this.t('BREW_DETAIL_FLAVORS'),
      this.data().cupped_flavor,
      this.translate,
    );
  }

  /**
   * The cupping to read, and from there to edit; a brew not cupped yet
   * opens the cupping page at once.
   */
  private async showCupping(): Promise<void> {
    const entry = this.data();
    await CuppingViewSheetComponent.showOrEdit(
      this.modalController,
      this.tabletLayout.tablet(),
      entry.cupping,
      () => this.uiBrewHelper.cupBrew(entry),
    );
  }

  /** A linked value was tapped: opens what it names. */
  protected async open(key: string): Promise<void> {
    if (key.startsWith('bean-')) {
      const share = this.beans().shares[Number(key.slice('bean-'.length))];
      await this.detailBean(share?.bean);
      return;
    }
    switch (key) {
      case 'bean':
        return this.detailBean();
      case 'mill':
        return this.uiMillHelper.detailMill(this.data().getMill());
      case 'method_of_preparation':
        return this.uiPreparationHelper.detailPreparation(this.preparation());
      case 'calculated_extraction_yield':
        return this.showExtractionChart();
      case 'cupping':
        return this.showCupping();
      case 'flavors:all':
        return CuppingAromasSheetComponent.open(
          this.modalController,
          this.tabletLayout.tablet(),
          this.t('BREW_DETAIL_FLAVORS'),
          groupedFlavors(this.data().cupped_flavor, this.translate),
        );
      case 'pressure_profile':
        this.uiHelper.openExternalWebpage(this.data().pressure_profile);
        return;
      default:
        return;
    }
  }

  public async copyNotesToClipboard(): Promise<void> {
    await this.uiHelper.copyToClipboard(this.data().note);
  }

  public async detailBean(uuid = this.data().bean) {
    const bean =
      this.data()
        .getBeans()
        .find((_bean) => _bean.config.uuid === uuid) ?? this.data().getBean();
    await this.uiBeanHelper.detailBean(bean);
  }

  public dismiss(): void {
    void this.modalController.dismiss(
      { dismissed: true },
      undefined,
      BrewDetailComponent.COMPONENT_ID,
    );
  }

  public async repeat() {
    await this.menu.run(this.data(), BREW_ACTION.REPEAT);
  }

  public async edit() {
    const returningBrew: Brew = await this.uiBrewHelper.editBrew(this.data());
    if (returningBrew) {
      this.data.set(returningBrew);
      // Editing can replace the graph or its reference.
      this.flowRead = this.loadFlow();
      await this.flowRead;
    }
  }

  protected async toggleFavourite(): Promise<void> {
    await this.menu.run(this.data(), BREW_ACTION.TOGGLE_FAVOURITE);
  }

  /** The sheet of "…": what the card offers, and the graph. */
  protected async more(): Promise<void> {
    this.menuOpen.set(true);
    const role = await this.menu.pick(this.data(), { inDetail: true });
    this.menuOpen.set(false);
    switch (role) {
      case undefined:
        return;
      case BREW_ACTION.CUT_GRAPH:
        return this.cutFlowProfile();
      case BREW_ACTION.SHARE_GRAPH:
        return this.shareFlowProfile();
      case BREW_ACTION.EXPORT_GRAPH:
        return this.exportGraph();
      default:
        return this.menu.run(this.data(), role);
    }
  }

  /** Shows the graph large, with the names of its lines and its values. */
  public async maximizeFlowGraph() {
    await this.uiGraphHelper.detailBrewGraph(this.data());
  }

  /** Asks for the file to export the graph as, and exports it. */
  private async exportGraph(): Promise<void> {
    const as = (role: string, translationKey: string) => ({
      role,
      translationKey,
      icon: 'download-outline',
    });
    const role = await ActionSheetComponent.pick(this.modalController, {
      id: 'brew-graph-export',
      title: this.t('BREW_DETAIL_EXPORT_GRAPH_TITLE'),
      groups: signal([
        {
          actions: [
            as('xlsx', 'DOWNLOAD_XLSX'),
            as('json', 'DOWNLOAD_JSON'),
            as('visualizer', 'MANUAL_EXPORT_TO_VISUALIZER'),
          ],
        },
      ]),
      tablet: this.tabletLayout.tablet(),
    });
    switch (role) {
      case 'xlsx':
        return this.downloadFlowProfile();
      case 'json':
        return this.downloadJSONProfile();
      case 'visualizer':
        return this.downloadVisualizerProfile();
      default:
        return;
    }
  }

  public async shareFlowProfile() {
    let shared = false;
    // Shared from the sheet while the graph is still read: once it shows.
    await this.flowRead;
    if (this.data().flow_profile && !this.graphView()) {
      await new Promise<void>((resolve) =>
        afterNextRender(() => resolve(), { injector: this.injector }),
      );
    }
    try {
      const view = this.graphView();
      if (view) {
        shared = await this.shareService.shareFile(
          '',
          await view.exportImage(),
        );
      }
    } catch (err) {
      this.uiLog.error('Cant share profilechart', err);
    }
    if (!shared) {
      await this.uiAlert.showMessage(
        'SHARE_FLOW_PROFILE_FAILED',
        undefined,
        undefined,
        true,
      );
    }
  }

  public async downloadVisualizerProfile() {
    const vS = this.visualizer.toVisualizer(
      this.data(),
      this.flow() ?? new BrewFlow(),
    );
    try {
      await this.uiHelper.exportJSON(
        this.data().config.uuid + '_visualizer.json',
        JSON.stringify(vS),
        true,
      );
    } catch (error) {
      // The share plugin rejects with this text when the sheet is closed.
      if ((error as Error)?.message === 'Share canceled') {
        return;
      }
      this.uiLog.error('Visualizer profile export failed', error);
      await this.uiAlert.showMessageWithDetails('EXPORT_FAILED', error);
    }
  }

  public async downloadJSONProfile() {
    if (this.data().flow_profile !== '') {
      const jsonParsed = await this.uiFileHelper.readInternalJSONFile(
        this.data().flow_profile,
      );
      const filename: string =
        'Beanconqueror_Flowprofile_JSON_' +
        moment().format('HH_mm_ss_DD_MM_YYYY').toString() +
        '.json';
      await this.uiHelper.exportJSON(
        filename,
        JSON.stringify(jsonParsed),
        true,
      );
    }
  }

  public async downloadFlowProfile() {
    await this.uiExcel.exportBrewFlowProfile(this.flow() ?? new BrewFlow());
  }

  public async showExtractionChart(): Promise<void> {
    this.uiAnalytics.trackEvent(
      BREW_TRACKING.TITLE,
      BREW_TRACKING.ACTIONS.EXTRACTION_GRAPH,
    );
    const popover = await this.modalController.create({
      component: BrewPopoverExtractionComponent,
      animated: true,
      componentProps: { brew: this.data() },
      id: BrewPopoverExtractionComponent.COMPONENT_ID,
      cssClass: 'popover-extraction',
      initialBreakpoint: 1,
    });
    await popover.present();
    await popover.onWillDismiss();
  }

  private async readDummyFlowProfile(): Promise<unknown> {
    return (
      await import('../../../assets/BeanconquerorFlowTestDataSecond.json')
    ).default;
  }

  public async cutFlowProfile(): Promise<void> {
    if (!this.data().flow_profile) {
      return;
    }

    let flowProfile;
    try {
      if (!this.platform.is('capacitor')) {
        flowProfile = await this.readDummyFlowProfile();
      } else {
        flowProfile = await this.uiFileHelper.readInternalJSONFile(
          this.data().flow_profile,
        );
      }
    } catch (ex) {
      this.uiLog.error('Cant read flow profile for cutting ' + ex.message);
      return;
    }

    if (!flowProfile) {
      return;
    }

    const popover = await this.modalController.create({
      component: BrewPopoverCutComponent,
      animated: true,
      componentProps: {
        brew: this.data(),
        flowProfile: flowProfile,
      },
      id: BrewPopoverCutComponent.COMPONENT_ID,
      cssClass: 'popover-cut',
    });

    await popover.present();
    const result = await popover.onWillDismiss();

    if (result.role === 'save' && result.data) {
      await this.saveFlowCut(result.data);
    }
  }

  /**
   * Writes the cut flow profile and then the brew, so that file and brew
   * never disagree: when one of them fails, both stay as they were. The
   * profile from before is kept beside it; it is no attachment of the brew,
   * so export, sync and the attachment manifest leave it out.
   */
  private async saveFlowCut(cut: FlowCutSave): Promise<void> {
    const path = this.data().flow_profile;
    const beforeCutPath = beforeCutPathOf(path);
    // The browser shows a sample profile and has no file to write.
    const writesFile = this.platform.is('capacitor');
    if (writesFile) {
      try {
        await this.uiFileHelper.replaceInternalFileKeepingCopy(
          JSON.stringify(cut.flowProfile),
          path,
          beforeCutPath,
        );
      } catch (ex) {
        this.uiLog.error('Failed to write cut flow profile: ' + ex?.message);
        await this.showFlowCutFailed();
        return;
      }
    }

    const updatedData = new Brew();
    updatedData.initializeByObject(this.data());
    applyFlowCut(updatedData, cut);
    if (!(await this.brewCommands.cutFlow(updatedData.config.uuid, cut))) {
      if (writesFile) {
        try {
          // A move, not a copy: it needs no space on a full disk, where
          // saving the brew most likely failed.
          await this.uiFileHelper.renameInternalFile(beforeCutPath, path);
        } catch (ex) {
          this.uiLog.error(
            'Failed to restore cut flow profile: ' + ex?.message,
          );
        }
      }
      await this.showFlowCutFailed();
      return;
    }
    this.data.set(updatedData);
    this.flow.set(cut.flowProfile);
  }

  private showFlowCutFailed(): Promise<void> {
    return this.uiAlert.showMessage(
      'CUT_FLOW_PROFILE_SAVE_FAILED',
      'ERROR_OCCURED',
      undefined,
      true,
    );
  }
}
