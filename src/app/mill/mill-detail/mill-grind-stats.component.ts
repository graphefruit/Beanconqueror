import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';

import { IonIcon, IonItem, IonLabel, IonList } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { star, trophy } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';
import moment from 'moment';

import { StarTextComponent } from '../../../components/ui/card-marks/star-text.component';
import { ChipGroupComponent } from '../../../components/ui/chip-group/chip-group.component';
import { ChoiceOption } from '../../../components/ui/choice-sheet/choice-sheet.component';
import { IGrindScale, IMill } from '../../../interfaces/mill/iMill';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { BeanStore } from '../../../stores/beans/bean.store';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { countKey } from '../../../stores/core/count-key';
import { numberText } from '../../../stores/core/number-text';
import { DeepReadonly } from '../../../stores/core/read-only';
import { burrsOf, installedBurr } from '../../../stores/mills/burr-rules';
import {
  formatGrind,
  grindRangeEnds,
  grindScaleOf,
  hearGrind,
  shownGrind,
} from '../../../stores/mills/grind-scale';
import {
  BestBrew,
  GrindStatRow,
  millGrindStats,
} from '../../../stores/mills/grind-stats';
import {
  beanState,
  preparationChips,
  StatSection,
  statSections,
  visibleRows,
} from '../../../stores/mills/mill-detail-rules';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { ratingDisplay } from '../../../stores/settings/settings-view-rules';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { SectionTitleComponent } from '../../settings/group/section-title.component';
import { MillFormFocus } from '../mill-form/mill-form.component';

/** A row of the statistics as shown and as said. */
interface StatLine {
  readonly key: string;
  readonly row: GrindStatRow;
  readonly bean: string;
  readonly last: string;
  readonly brews: string;
  readonly range: string;
  readonly best: string;
  readonly said: string;
}

interface ShownSection {
  readonly section: StatSection;
  readonly heading: string | undefined;
  /** Beans in stock without a heading, then more of them, then the frozen ones. */
  readonly groups: readonly {
    readonly key: string;
    readonly heading: string;
    readonly lines: readonly StatLine[];
  }[];
}

interface BestLine {
  readonly key: string;
  readonly bean: string;
  readonly sub: string;
  readonly grind: string;
  /** Empty without a rating. */
  readonly rating: string;
  readonly stars: boolean;
  readonly said: string;
}

const ALL = '';

/**
 * "Grind size per bean and preparation" of the grinder detail:
 * chips per preparation, a row per bean in stock or frozen as text, no
 * slider: its last setting, its range with the most used one and that of the
 * best brew; a heading per burrs. A row opens the brews it sums up. Below,
 * the three best brews, also of archived beans. Computed when the detail
 * opens, from the brews of the grinder only.
 */
@Component({
  selector: 'app-mill-grind-stats',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    SectionTitleComponent,
    ChipGroupComponent,
    StarTextComponent,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
  ],
  styleUrl: './mill-grind-stats.component.scss',
  template: `
    <app-section-title>{{ 'MILL_STATS_TITLE' | translate }}</app-section-title>
    @if (textOnly()) {
      <ion-list class="bq-rows" inset>
        <ion-item button detail="true" (click)="edit.emit('scale')">
          <ion-label>
            {{ 'MILL_STATS_TEXT_SCALE' | translate }}
            <p>{{ 'MILL_STATS_SET_SCALE' | translate }}</p>
          </ion-label>
        </ion-item>
      </ion-list>
    } @else {
      @if (chips().length > 2) {
        <app-chip-group
          class="chips"
          [label]="'MILL_STATS_PREPARATION' | translate"
          [options]="chips()"
          [value]="chosen()"
          (valueChange)="preparation.set($event ?? '')"
        />
      }
      <div class="bq-card card">
        @if (!hasBrews()) {
          <p class="note">{{ 'MILL_STATS_NONE' | translate }}</p>
        } @else if (rows().length === 0) {
          <p class="note">{{ 'MILL_STATS_ALL_ARCHIVED' | translate }}</p>
        } @else {
          @for (shown of sections(); track shown.section.burr) {
            @if (shown.heading) {
              <app-section-title class="burr" [level]="3">{{
                shown.heading
              }}</app-section-title>
            }
            @for (group of shown.groups; track group.key) {
              @if (group.heading) {
                <app-section-title
                  class="burr"
                  [level]="shown.heading ? 4 : 3"
                  >{{ group.heading }}</app-section-title
                >
              }
              @for (line of group.lines; track line.key) {
                <button
                  type="button"
                  class="line"
                  (click)="open(shown.section, line.row)"
                >
                  <span class="visually-hidden">{{ line.said }}</span>
                  <span class="top" aria-hidden="true">
                    <b class="bean">{{ line.bean }}</b>
                    @if (line.last) {
                      <span class="last">{{ line.last }}</span>
                    }
                  </span>
                  <span class="bottom" aria-hidden="true">
                    <span>{{ line.brews }}</span>
                    <span
                      >{{ line.range }}
                      @if (line.best) {
                        · <app-star-text [text]="line.best" />
                      }
                    </span>
                  </span>
                </button>
              }
            } @empty {
              <p class="note">
                {{
                  (shown.section.hasBrews
                    ? 'MILL_STATS_ALL_ARCHIVED_BURR'
                    : 'MILL_STATS_NONE_BURR'
                  ) | translate
                }}
              </p>
            }
          }
        }
      </div>
    }

    @if (best().length > 0) {
      <app-section-title>{{ 'MILL_BEST_BREWS' | translate }}</app-section-title>
      <ion-list class="bq-rows" inset>
        @for (line of best(); track line.key) {
          <ion-item>
            <ion-label>
              <span class="visually-hidden">{{ line.said }}</span>
              <span class="best" aria-hidden="true">
                <span class="best-text">
                  {{ line.bean }}
                  <p>{{ line.sub }}</p>
                </span>
                <span class="best-value">
                  {{ line.grind }}
                  @if (line.rating) {
                    ·
                    @if (line.stars) {
                      <ion-icon name="star" />
                    }
                    {{ line.rating }}
                  }
                </span>
              </span>
            </ion-label>
          </ion-item>
        }
      </ion-list>
    }
  `,
})
export class MillGrindStatsComponent {
  private readonly usage = inject(BrewUsageStore);
  private readonly beans = inject(BeanStore);
  private readonly preparations = inject(PreparationStore);
  private readonly settings = inject(SettingsStore).settings;
  private readonly t = appText();
  private readonly uiBrewHelper = inject(UIBrewHelper);

  public readonly mill = input.required<DeepReadonly<IMill>>();
  /** A value asks to open the form at a field: the scale. */
  public readonly edit = output<MillFormFocus>();

  protected readonly preparation = signal<string>(ALL);

  private readonly language = appLanguage();

  private readonly brews = computed(() =>
    this.usage.storedBrewsOf('mill', this.mill().config.uuid),
  );
  private readonly stats = computed(() =>
    millGrindStats(this.brews(), this.mill()),
  );
  protected readonly hasBrews = computed(() => this.stats().rows.length > 0);

  /** Free text only: there is nothing to put on an axis. */
  protected readonly textOnly = computed(
    () => grindScaleOf(this.mill()).kind === 'text',
  );

  private readonly beansByUuid = computed(
    () => new Map(this.beans.entries().map((bean) => [bean.config.uuid, bean])),
  );
  private readonly stateOf = computed(() => {
    const beans = this.beansByUuid();
    return (row: GrindStatRow) => beanState(beans.get(row.bean));
  });
  protected readonly rows = computed(() =>
    visibleRows(this.stats().rows, this.stateOf()),
  );
  private readonly preparationNames = computed(
    () =>
      new Map(
        this.preparations
          .entries()
          .map((entry) => [entry.config.uuid, entry.name]),
      ),
  );

  /**
   * "All · 13" and one per preparation with the number of its rows; offered
   * from two preparations.
   */
  protected readonly chips = computed((): ChoiceOption<string>[] => {
    const chips = preparationChips(this.rows());
    const label = (name: string, count: number) =>
      `${name} · ${this.number(count)}`;
    return [
      {
        value: ALL,
        label: label(this.t('MILL_STATS_ALL'), this.rows().length),
      },
      ...chips.map((chip) => ({
        value: chip.preparation,
        label: label(this.preparationName(chip.preparation), chip.rows),
      })),
    ];
  });

  /** A preparation without rows any more counts as all, and so does the only one. */
  protected readonly chosen = computed(() =>
    this.chips().length > 2 &&
    this.chips().some((chip) => chip.value === this.preparation())
      ? this.preparation()
      : ALL,
  );

  private readonly installed = computed(() => {
    const mill = this.mill();
    return burrsOf(mill).length >= 2
      ? installedBurr(mill)?.config.uuid
      : undefined;
  });

  protected readonly sections = computed((): ShownSection[] =>
    statSections(this.stats(), this.mill(), {
      preparation: this.chosen(),
      stateOf: this.stateOf(),
      installed: this.installed(),
    }).map((section) => {
      const group = (
        key: string,
        name: string,
        rows: readonly GrindStatRow[],
      ) => ({
        key,
        heading: name
          ? `${this.t(name)}\u00a0· ${this.number(rows.length)}`
          : '',
        lines: rows.map((row) => this.line(section, row)),
      });
      return {
        section,
        heading: section.name,
        groups: [
          group('open', '', section.open),
          group('more', 'MILL_STATS_MORE', section.more),
          group('frozen', 'FROZEN_BEANS', section.frozen),
        ].filter((one) => one.lines.length > 0),
      };
    }),
  );

  protected readonly best = computed((): BestLine[] => {
    const scale = grindScaleOf(this.mill());
    return this.stats().bestBrews.map((brew) => {
      const bean = this.beanName(brew.bean);
      const preparation = this.preparationName(brew.preparation);
      const date = moment.unix(brew.at).format(this.settings().date_format);
      const rating = this.rating(brew.rating);
      const grind = this.grindOf(brew, scale);
      return {
        key: brew.uuid,
        bean,
        sub: [brew.trophy ? this.t('MILL_BEST_TROPHY') : '', preparation, date]
          .filter((part) => part !== '')
          .join(' · '),
        grind: grind.shown,
        rating: rating?.text ?? '',
        stars: rating?.stars ?? false,
        said: [
          bean,
          preparation,
          date,
          brew.trophy ? this.t('MILL_BEST_SAY_TROPHY') : '',
          this.t('MILL_GRIND_SIZE_SAY', { grind: grind.said }),
          rating?.said ?? '',
        ]
          .filter((part) => part !== '')
          .join(', '),
      };
    });
  });

  public constructor() {
    addIcons({ star, trophy });
  }

  protected async open(section: StatSection, row: GrindStatRow): Promise<void> {
    const parts = [
      this.mill().name,
      section.name,
      this.beanName(row.bean),
      this.preparationName(row.preparation),
    ].filter((part): part is string => !!part);
    await this.uiBrewHelper.showAssociatedBrews(
      this.mill().config.uuid,
      'mill',
      {
        narrowing: {
          bean: row.bean,
          preparation: row.preparation,
          burr: row.burr,
        },
        label: parts.join(' · '),
      },
    );
  }

  private line(section: StatSection, row: GrindStatRow): StatLine {
    const scale = grindScaleOf(this.mill());
    const bean = this.beanName(row.bean);
    const preparation = this.preparationName(row.preparation);
    const last = this.lastOf(row, scale);
    const range = this.rangeOf(row, scale);
    const best = this.bestOf(row, scale);
    const brews = countKey('MILL_CARD_SAY_BREWS', row.brews, this.language());
    const said = [
      bean,
      preparation,
      section.name ? this.t('MILL_STATS_SAY_BURR', { name: section.name }) : '',
      this.t(brews.key, { count: this.number(row.brews) }),
      last?.said ?? '',
      range.said,
      best?.said ?? '',
      this.t('MILL_STATS_SAY_OPEN'),
    ];
    return {
      key: `${row.bean}\u0000${row.preparation}`,
      row,
      bean,
      last: last?.shown ?? '',
      brews: `${preparation} · ${this.number(row.brews)}×`,
      range: range.shown,
      best: best?.shown ?? '',
      said: said.filter((part) => part !== '').join(', '),
    };
  }

  /** "last 14.5", shown and said; undefined where none was entered. */
  private lastOf(
    { last }: GrindStatRow,
    scale: IGrindScale,
  ): { shown: string; said: string } | undefined {
    if (!last) {
      return undefined;
    }
    const shown = shownGrind(last.text, scale, this.language());
    const said =
      last.grind === undefined ? shown : this.heard(last.grind, scale);
    return {
      shown: this.t('MILL_DETAIL_LAST', { grind: shown }),
      said: this.t('MILL_DETAIL_LAST', { grind: said }),
    };
  }

  /**
   * "30–33, mostly 32", shown and said; the most used setting only where it
   * is not the last one.
   */
  private rangeOf(
    { min, max, mostFrequent, last }: GrindStatRow,
    scale: IGrindScale,
  ): { shown: string; said: string } {
    if (min === undefined || max === undefined || mostFrequent === undefined) {
      const text = this.t('MILL_STATS_ONLY_TEXT');
      return { shown: text, said: text };
    }
    const ends = grindRangeEnds(min, max, scale, this.language());
    const shown = [ends.join('–')];
    // "22 to 25 clicks": the unit once, with the second value.
    const said = [
      ends.length === 1
        ? this.heard(max, scale)
        : this.t('MILL_STATS_SAY_RANGE', {
            min: ends[0],
            max: this.heard(max, scale),
          }),
    ];
    if (mostFrequent !== last?.grind) {
      shown.push(
        this.t('MILL_STATS_MOST', { value: this.grind(mostFrequent, scale) }),
      );
      said.push(
        this.t('MILL_STATS_SAY_MOST', {
          value: this.heard(mostFrequent, scale),
        }),
      );
    }
    return { shown: shown.join(', '), said: said.join(', ') };
  }

  /** The best brew of a row, shown and said; undefined without a rating. */
  private bestOf(
    row: GrindStatRow,
    scale: IGrindScale,
  ): { shown: string; said: string } | undefined {
    const best = row.best;
    const rating = best ? this.rating(best.rating) : undefined;
    if (!best || !rating) {
      return undefined;
    }
    const grind = this.grindOf(best, scale);
    return {
      shown: this.t('MILL_STATS_BEST', {
        rating: `${rating.stars ? '★ ' : ''}${rating.text}`,
        grind: grind.shown,
      }),
      said: this.t('MILL_STATS_SAY_BEST', {
        rating: rating.said,
        grind: grind.said,
      }),
    };
  }

  private grindOf(
    brew: BestBrew,
    scale: IGrindScale,
  ): { shown: string; said: string } {
    if (brew.grind === undefined) {
      return { shown: brew.grindText || '–', said: brew.grindText || '–' };
    }
    return {
      shown: this.grind(brew.grind, scale),
      said: this.heard(brew.grind, scale),
    };
  }

  /** Undefined without a rating. */
  private rating(
    value: number,
  ): { text: string; stars: boolean; said: string } | undefined {
    const { brew_rating, brew_rating_steps } = this.settings();
    const shown = ratingDisplay(
      value,
      brew_rating,
      brew_rating_steps,
      this.language(),
    );
    if (shown.empty) {
      return undefined;
    }
    // Said with the digits it is shown with.
    const number = shown.number;
    return {
      text: shown.text,
      stars: shown.stars,
      said: shown.stars
        ? this.t('MILL_STATS_SAY_STARS', { value: number })
        : this.t('MILL_STATS_SAY_POINTS', {
            value: number,
            max: this.number(brew_rating),
          }),
    };
  }

  private grind(value: number, scale: IGrindScale): string {
    return formatGrind(value, scale, this.language());
  }

  private heard(value: number, scale: IGrindScale): string {
    const said = hearGrind(value, scale, this.language());
    return this.t(said.key, said.params);
  }

  private number(value: number): string {
    return numberText(value, this.language(), { max: 0 });
  }

  private beanName(uuid: string): string {
    return this.beansByUuid().get(uuid)?.name || this.t('MILL_STATS_UNKNOWN');
  }

  private preparationName(uuid: string): string {
    return this.preparationNames().get(uuid) || this.t('MILL_STATS_UNKNOWN');
  }
}
