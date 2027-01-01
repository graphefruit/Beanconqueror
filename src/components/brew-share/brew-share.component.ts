import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';

import { ModalController } from '@ionic/angular';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { Brew } from '../../classes/brew/brew';
import { FormatDatePipe } from '../../pipes/formatDate';
import { BrewBeanNames } from '../../services/brewBeanNames/brew-bean-names';
import {
  BrewGraphPicture,
  GraphHelperService,
} from '../../services/graphHelper/graph-helper.service';
import { appText } from '../../services/i18n/app-language';
import { ThemeService } from '../../services/theme/theme.service';
import { UILog } from '../../services/uiLog';
import {
  brewShareCard,
  BrewShareRow,
  BrewShareSource,
  describeBrewShareCard,
  wideLoneCells,
} from '../../stores/brews/brew-share-card-rules';
import { numberText } from '../../stores/core/number-text';
import { millFeedText } from '../../stores/core/value-text';
import { shownBurrName } from '../../stores/mills/burr-rules';
import { ratingAsStars } from '../../stores/settings/rating-as-stars';
import { SettingsStore } from '../../stores/settings/settings.store';
import { BrewSourceComponent } from '../brews/brew-source/brew-source.component';
import {
  ShareSheetComponent,
  ShareSwitch,
} from '../share-sheet/share-sheet.component';
import { ShareStarsComponent } from '../share-sheet/share-stars.component';
import { openSheet } from '../ui/sheet/open-sheet';
import {
  GRAPH_GROUND,
  GRAPH_INK,
  initialSharePalette,
  SharePalette,
} from './share-palettes';

/** Width of the plot the graph is drawn at, in CSS pixels; three times as sharp. */
const GRAPH_WIDTH = 220;

/**
 * As the brew card's pipe: a value the brew cannot work out, e.g. with its
 * water gone, stays empty instead of breaking the picture.
 */
function text(read: () => string | number | undefined): string {
  try {
    const value = read();
    return value === undefined || value === null ? '' : String(value);
  } catch {
    return '';
  }
}

/** The age of the bean on the day of the brew; none where the dates give a negative one. */
function beanAge(brew: Brew): number | undefined {
  const days = brew.getCalculatedBeanAge();
  return days < 0 ? undefined : days;
}

/**
 * The picture of a brew to share: the brew card as the app shows it, the
 * graph below it with the names of its curves, in a colour of choice and with
 * or without graph and notes. The picture is drawn from the preview itself,
 * so what is seen is what is shared. It holds no Ionic components: their
 * shadow DOM does not come out in the picture.
 */
@Component({
  selector: 'brew-share',
  templateUrl: './brew-share.component.html',
  styleUrls: ['./brew-share.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    BrewSourceComponent,
    ShareSheetComponent,
    ShareStarsComponent,
  ],
})
export class BrewShareComponent implements OnInit {
  private readonly translate = inject(TranslateService);
  private readonly t = appText();
  private readonly settings = inject(SettingsStore).settings;
  private readonly graphHelper = inject(GraphHelperService);
  private readonly uiLog = inject(UILog);
  private readonly beanNames = inject(BrewBeanNames);
  private readonly formatDate = new FormatDatePipe();

  public readonly brew = input.required<Brew>();
  public readonly tablet = input(false);

  // The picture does not follow the app's mode once it is open.
  protected readonly palette = signal<SharePalette>(
    initialSharePalette(inject(ThemeService).isDarkMode()),
  );
  protected readonly showNote = signal(false);
  protected readonly showGraph = signal(true);
  /** Until the first drawing tells otherwise, a graph file is a graph. */
  private readonly hasGraph = signal(false);
  protected readonly graph = signal<BrewGraphPicture | undefined>(undefined);
  protected readonly graphFailed = signal(false);
  protected readonly curves = computed(() => this.graph()?.curves ?? []);
  private readonly drawing = signal(false);
  protected readonly graphOffered = computed(
    () => this.hasGraph() && !this.graphFailed(),
  );
  protected readonly graphShown = computed(
    () => this.graphOffered() && this.showGraph(),
  );
  // Until the graph is in, a picture shared would silently lack it.
  protected readonly ready = computed(
    () => !this.graphShown() || (!this.drawing() && !!this.graph()),
  );

  protected readonly card = computed(() =>
    brewShareCard(this.source(this.brew())),
  );
  protected readonly rows = computed(() => {
    const card = this.card();
    const note =
      this.showNote() && card.note
        ? [
            {
              labelKey: 'BREW_DATA_NOTES',
              value: card.note,
              wide: true,
              note: true,
            },
          ]
        : [];
    const rows: readonly (BrewShareRow & { readonly note?: boolean })[] = [
      ...card.rows,
      ...note,
    ];
    return wideLoneCells(rows);
  });
  protected readonly fewRows = computed(() => this.rows().length <= 4);
  protected readonly switches = computed<ShareSwitch[]>(() => [
    ...(this.graphOffered()
      ? [
          {
            key: 'graph',
            labelKey: 'SHARE_CARD.SHOW_GRAPH',
            on: this.showGraph(),
          },
        ]
      : []),
    ...(this.card().note
      ? [{ key: 'note', labelKey: 'SHARE_CARD.SHOW_NOTE', on: this.showNote() }]
      : []),
  ]);
  protected readonly notice = computed(() =>
    this.graphFailed() ? 'SHARE_CARD.GRAPH_FAILED' : undefined,
  );
  protected readonly description = computed(() =>
    describeBrewShareCard(
      this.card(),
      {
        note: this.showNote(),
        curves: this.graphShown()
          ? this.curves().map((curve) => curve.name)
          : [],
      },
      this.t,
    ),
  );
  protected readonly icon = computed(
    () =>
      `assets/custom-ion-icons/${this.brew().getPreparation().getIcon()}.svg`,
  );

  private readonly plot = viewChild<ElementRef<HTMLElement>>('plot');
  /** Height to width of the plot as laid out; the graph is drawn to fit it. */
  private readonly plotRatio = signal<number | undefined>(undefined);
  /** The look last asked for; only its answer is shown. */
  private graphKey?: string;

  public static async open(
    modalController: ModalController,
    brew: Brew,
    tablet: boolean,
  ): Promise<void> {
    await openSheet(modalController, {
      component: BrewShareComponent,
      props: { brew, tablet },
      tablet,
      tall: true,
      wide: true,
    });
  }

  public constructor() {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) {
        this.plotRatio.set(Math.round((height / width) * 100) / 100);
      }
    });
    inject(DestroyRef).onDestroy(() => observer.disconnect());
    effect(() => {
      const plot = this.plot()?.nativeElement;
      observer.disconnect();
      if (plot) {
        observer.observe(plot);
      }
    });
    effect(() => {
      const ratio = this.plotRatio();
      const mode = this.palette().mode;
      if (this.graphShown() && ratio !== undefined) {
        void this.loadGraph(mode, ratio);
      }
    });
  }

  public ngOnInit(): void {
    this.showNote.set(this.card().noteShown);
    this.hasGraph.set(!!this.brew().flow_profile);
  }

  protected switched({ key, on }: { key: string; on: boolean }): void {
    (key === 'graph' ? this.showGraph : this.showNote).set(on);
  }

  private async loadGraph(
    mode: SharePalette['mode'],
    ratio: number,
  ): Promise<void> {
    const key = `${mode} ${ratio}`;
    if (key === this.graphKey) {
      return;
    }
    this.graphKey = key;
    this.drawing.set(true);
    const latest = () => key === this.graphKey;
    try {
      const picture = await this.graphHelper.brewGraphImage(
        this.brew(),
        GRAPH_WIDTH,
        Math.round(GRAPH_WIDTH * ratio),
        {
          dark: mode === 'dark',
          ink: GRAPH_INK[mode],
          ground: GRAPH_GROUND[mode],
        },
      );
      if (latest()) {
        this.graph.set(picture);
        this.hasGraph.set(picture !== undefined);
      }
    } catch (error) {
      // The picture is still worth sharing without the graph.
      this.uiLog.error('Share - could not draw the graph', error);
      if (latest()) {
        this.graph.set(undefined);
        this.graphFailed.set(true);
      }
    } finally {
      if (latest()) {
        this.drawing.set(false);
      }
    }
  }

  private source(brew: Brew): BrewShareSource {
    const settings = this.settings();
    const language = this.translate.getCurrentLang() ?? 'en';
    const timestamp = brew.config.unix_timestamp;
    const beans = this.beanNames.view(brew);
    return {
      brew,
      ...(beans.shares.length > 0
        ? {
            beans: {
              name: beans.name,
              roaster: beans.roaster,
              shares: beans.sharesText,
            },
          }
        : { bean: brew.getBean() }),
      preparation: brew.getPreparation(),
      millName: text(() => brew.getMill().name),
      vessel: brew.getVessel(),
      burrName: text(() => shownBurrName(brew.getMill(), brew)),
      listParameters: settings.visible_list_view_parameters,
      customRatingMax: ratingAsStars(
        settings.brew_rating,
        settings.brew_rating_steps,
      )
        ? undefined
        : settings.brew_rating,
      texts: {
        date: this.formatDate.transform(timestamp, [settings.date_format]),
        time: this.formatDate.transform(timestamp, ['HH:mm']),
        ratio: text(() => brew.getBrewRatio(language)),
        brewTime: text(() => brew.getFormattedTotalCoffeeBrewTime(language)),
        extractionYield: text(() => brew.getExtractionYield()),
        temperatureTime: text(() =>
          brew.getFormattedTotalCoffeeTemperatureTime(language),
        ),
        bloomingTime: text(() =>
          brew.getFormattedTotalCoffeeBloomingTime(language),
        ),
        firstDripTime: text(() =>
          brew.getFormattedTotalCoffeeFirstDripTime(language),
        ),
        millFeed: millFeedText(brew.mill_feed, language, this.t)?.shown ?? '',
        water: text(() => brew.getWater().name),
        beanAge: text(() => beanAge(brew)),
        tools: brew.method_of_preparation_tools.map((uuid) =>
          text(() => brew.getPreparationToolName(uuid)),
        ),
        flavors: [
          ...brew.cupped_flavor.custom_flavors,
          ...Object.keys(brew.cupped_flavor.predefined_flavors).map(
            (key) => this.translate.instant('CUPPING_' + key) as string,
          ),
        ],
      },
      formatNumber: (value) =>
        numberText(value, this.translate.getCurrentLang() ?? 'en', { max: 2 }),
    };
  }
}
