import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';

import { IonIcon, IonItem, IonLabel, IonList } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { star, trophy } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import moment from 'moment';
import { map } from 'rxjs';

import { ChipGroupComponent } from '../../../components/ui/chip-group/chip-group.component';
import { ChoiceOption } from '../../../components/ui/choice-sheet/choice-sheet.component';
import { IGrindScale, IMill } from '../../../interfaces/mill/iMill';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { BeanStore } from '../../../stores/beans/bean.store';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { numberText, stepDecimals } from '../../../stores/core/number-text';
import { DeepReadonly } from '../../../stores/core/read-only';
import { scaleOf } from '../../../stores/mills/burr-rules';
import { formatGrind, hearGrind } from '../../../stores/mills/grind-scale';
import {
  BestBrew,
  GrindStatRow,
  millGrindStats,
} from '../../../stores/mills/grind-stats';
import { countKey } from '../../../stores/mills/mill-card-rules';
import {
  axisPercent,
  preparationChips,
  StatSection,
  statSections,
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
  readonly most: string;
  readonly brews: string;
  readonly range: string;
  readonly best: string;
  /** Bar, circle and star in percent of the axis; undefined without a fit. */
  readonly bar:
    | {
        readonly from: number;
        readonly width: number;
        readonly most: number;
        readonly star: number | undefined;
      }
    | undefined;
  readonly said: string;
}

interface ShownSection {
  readonly section: StatSection;
  readonly heading: string | undefined;
  readonly lines: readonly StatLine[];
  readonly axis: { readonly from: string; readonly to: string } | undefined;
}

interface BestLine {
  readonly key: string;
  readonly bean: string;
  readonly sub: string;
  readonly grind: string;
  readonly rating: string;
  readonly stars: boolean;
  readonly said: string;
}

const ALL = '';

/**
 * "Grind size per bean and preparation" of the grinder detail:
 * chips per preparation, a row per bean with its range on a shared
 * axis, the most used setting (circle) and that of the best brew (star),
 * which the text names as well; a heading per burrs, each read in its own
 * scale. A row opens the brews it sums up. Below, the three best brews.
 * Computed when the detail opens, from the brews of the grinder only.
 */
@Component({
  selector: 'app-mill-grind-stats',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    SectionTitleComponent,
    ChipGroupComponent,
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
          [(value)]="preparation"
        />
      }
      <div class="card">
        @if (!hasBrews()) {
          <p class="note">{{ 'MILL_STATS_NONE' | translate }}</p>
        } @else {
          <p class="legend" aria-hidden="true">
            {{ 'MILL_STATS_LEGEND' | translate }}
          </p>
          @for (shown of sections(); track shown.section.burr) {
            @if (shown.heading) {
              <app-section-title class="burr" [level]="3">{{
                shown.heading
              }}</app-section-title>
            }
            @for (line of shown.lines; track line.key) {
              <button
                type="button"
                class="line"
                (click)="open(shown.section, line.row)"
              >
                <span class="visually-hidden">{{ line.said }}</span>
                <span class="top" aria-hidden="true">
                  <b class="bean">{{ line.bean }}</b>
                  @if (line.most) {
                    <span class="most">{{ line.most }}</span>
                  }
                </span>
                @if (line.bar; as bar) {
                  <span class="track" aria-hidden="true">
                    <span
                      class="range"
                      [style.inset-inline-start.%]="bar.from"
                      [style.width.%]="bar.width"
                    ></span>
                    <span
                      class="dot"
                      [style.inset-inline-start.%]="bar.most"
                    ></span>
                    @if (bar.star !== undefined) {
                      <ion-icon
                        class="star"
                        name="star"
                        [style.inset-inline-start.%]="bar.star"
                      />
                    }
                  </span>
                }
                <span class="bottom" aria-hidden="true">
                  <span>{{ line.brews }}</span>
                  <span
                    >{{ line.range }}
                    @if (line.best) {
                      · {{ line.best }}
                    }
                  </span>
                </span>
              </button>
            } @empty {
              <p class="note">
                {{
                  (shown.heading
                    ? 'MILL_STATS_NONE_BURR'
                    : 'MILL_STATS_NONE_PREPARATION'
                  ) | translate
                }}
              </p>
            }
            @if (shown.axis; as axis) {
              <span class="axis" aria-hidden="true">
                <span>{{ axis.from }}</span>
                <span>{{ 'MILL_STATS_AXIS' | translate }}</span>
                <span>{{ axis.to }}</span>
              </span>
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
              <span aria-hidden="true">
                {{ line.bean }}
                <p>{{ line.sub }}</p>
              </span>
            </ion-label>
            <span slot="end" class="best-value" aria-hidden="true">
              {{ line.grind }} ·
              @if (line.stars) {
                <ion-icon name="star" />
              }
              {{ line.rating }}
            </span>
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
  private readonly translate = inject(TranslateService);
  private readonly uiBrewHelper = inject(UIBrewHelper);

  public readonly mill = input.required<DeepReadonly<IMill>>();
  /** A value asks to open the form at a field: the scale. */
  public readonly edit = output<MillFormFocus>();

  protected readonly preparation = signal<string>(ALL);

  private readonly language = toSignal(
    this.translate.onLangChange.pipe(map((change) => change.lang)),
    { initialValue: this.translate.getCurrentLang() ?? 'en' },
  );

  private readonly stats = computed(() =>
    millGrindStats(
      this.usage.storedBrewsOf('mill', this.mill().config.uuid),
      this.mill(),
    ),
  );
  protected readonly hasBrews = computed(() => this.stats().rows.length > 0);

  /** Free text only: there is nothing to put on an axis. */
  protected readonly textOnly = computed(
    () =>
      (this.mill().burrs?.length ?? 0) === 0 &&
      scaleOf(this.mill(), this.mill().config.uuid).kind === 'text',
  );

  private readonly beanNames = computed(
    () =>
      new Map(
        this.beans.entries().map((bean) => [bean.config.uuid, bean.name]),
      ),
  );
  private readonly preparationNames = computed(
    () =>
      new Map(
        this.preparations
          .entries()
          .map((entry) => [entry.config.uuid, entry.name]),
      ),
  );

  /** "All · 41" and one per preparation; offered from two preparations. */
  protected readonly chips = computed((): ChoiceOption<string>[] => {
    const chips = preparationChips(this.stats().rows);
    const total = chips.reduce((sum, chip) => sum + chip.brews, 0);
    const label = (name: string, count: number) =>
      `${name} · ${this.number(count)}`;
    return [
      { value: ALL, label: label(this.t('MILL_STATS_ALL'), total) },
      ...chips.map((chip) => ({
        value: chip.preparation,
        label: label(this.preparationName(chip.preparation), chip.brews),
      })),
    ];
  });

  protected readonly sections = computed((): ShownSection[] => {
    // A preparation without brews any more counts as all.
    const chosen = this.chips().some(
      (chip) => chip.value === this.preparation(),
    )
      ? this.preparation()
      : ALL;
    return statSections(this.stats(), this.mill(), chosen).map((section) => ({
      section,
      heading: section.name,
      lines: section.rows.map((row) => this.line(section, row)),
      axis: section.axis && {
        from: this.grind(Math.max(section.axis.min, 0), section.scale),
        to: this.grind(section.axis.max, section.scale),
      },
    }));
  });

  protected readonly best = computed((): BestLine[] => {
    const mill = this.mill();
    const rows = this.stats().rows;
    return this.stats().bestBrews.map((brew) => {
      const row = rows.find((one) => one.best?.uuid === brew.uuid);
      const scale = scaleOf(mill, row?.burr);
      const bean = this.beanName(row?.bean ?? '');
      const preparation = this.preparationName(row?.preparation ?? '');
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
        rating: rating.text,
        stars: rating.stars,
        said: [
          bean,
          preparation,
          date,
          brew.trophy ? this.t('MILL_BEST_SAY_TROPHY') : '',
          this.t('MILL_GRIND_SIZE_SAY', { grind: grind.said }),
          rating.said,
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
    const scale = section.scale;
    const bean = this.beanName(row.bean);
    const preparation = this.preparationName(row.preparation);
    const fits = row.min !== undefined && row.max !== undefined;
    const best = this.bestOf(row, scale);
    const brews = countKey('MILL_CARD_SAY_BREWS', row.brews);
    const said = [
      bean,
      preparation,
      section.name ? this.t('MILL_STATS_SAY_BURR', { name: section.name }) : '',
      this.t(brews.key, { count: this.number(row.brews) }),
      fits && row.min === row.max
        ? this.heard(row.max, scale)
        : fits
          ? this.t('MILL_STATS_SAY_RANGE', {
              // "22 to 25 clicks": the unit once, with the second value.
              min: this.grind(row.min, scale),
              max: this.heard(row.max, scale),
            })
          : this.t('MILL_STATS_ONLY_TEXT'),
      row.mostFrequent !== undefined
        ? this.t('MILL_STATS_SAY_MOST', {
            value: this.heard(row.mostFrequent, scale),
          })
        : '',
      best?.said ?? '',
      this.t('MILL_STATS_SAY_OPEN'),
    ];
    return {
      key: `${row.bean}\u0000${row.preparation}`,
      row,
      bean,
      most:
        row.mostFrequent !== undefined
          ? this.t('MILL_STATS_MOST', {
              value: this.grind(row.mostFrequent, scale),
            })
          : '',
      brews: `${preparation} · ${this.number(row.brews)}×`,
      range: fits
        ? `${this.grind(row.min, scale)}–${this.grind(row.max, scale)}`
        : this.t('MILL_STATS_ONLY_TEXT'),
      best: best?.shown ?? '',
      bar: this.bar(section, row),
      said: said.filter((part) => part !== '').join(', '),
    };
  }

  /** The best brew of a row, shown and said; undefined without a rating. */
  private bestOf(
    row: GrindStatRow,
    scale: IGrindScale,
  ): { shown: string; said: string } | undefined {
    const best = row.best;
    const rating = best ? this.rating(best.rating) : undefined;
    if (!best || !rating || rating.text === '–') {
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

  /** Range, most used and best of a row in percent of the section's axis. */
  private bar(section: StatSection, row: GrindStatRow): StatLine['bar'] {
    const axis = section.axis;
    if (!axis || row.min === undefined || row.max === undefined) {
      return undefined;
    }
    const percent = (value: number) => axisPercent(value, axis);
    const star = row.best?.grind;
    return {
      from: percent(row.min),
      width: percent(row.max) - percent(row.min),
      most: percent(row.mostFrequent ?? row.min),
      star: star !== undefined ? percent(star) : undefined,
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

  private rating(value: number): {
    text: string;
    stars: boolean;
    said: string;
  } {
    const { brew_rating, brew_rating_steps } = this.settings();
    const shown = ratingDisplay(
      value,
      brew_rating,
      brew_rating_steps,
      this.language(),
    );
    // Said with the digits it is shown with.
    const number = numberText(value, this.language(), {
      max: Math.min(stepDecimals(brew_rating_steps), 2),
    });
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
    return this.beanNames().get(uuid) || this.t('MILL_STATS_UNKNOWN');
  }

  private preparationName(uuid: string): string {
    return this.preparationNames().get(uuid) || this.t('MILL_STATS_UNKNOWN');
  }

  private t(key: string, params?: Record<string, unknown>): string {
    // Read the language, so a change of it shows the new texts.
    this.language();
    return this.translate.instant(key, params) as string;
  }
}
