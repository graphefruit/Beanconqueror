import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';

import { IonIcon, IonItem, IonLabel, IonList } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForwardOutline, trophy } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { StarTextComponent } from '../../../components/ui/card-marks/star-text.component';
import { largeTextOfApp } from '../../../components/ui/cell-grid/large-text';
import { DetailGroupComponent } from '../../../components/ui/detail/detail-group.component';
import {
  FilterStripComponent,
  FilterStripOption,
} from '../../../components/ui/filter-strip/filter-strip.component';
import { FoldSectionComponent } from '../../../components/ui/fold-section/fold-section.component';
import { SentenceComponent } from '../../../components/ui/sentence/sentence.component';
import { IMill } from '../../../interfaces/mill/iMill';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { BeanStore } from '../../../stores/beans/bean.store';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { countKey } from '../../../stores/core/count-key';
import { DeepReadonly } from '../../../stores/core/read-only';
import { burrsOf, installedBurr } from '../../../stores/mills/burr-rules';
import { grindScaleOf } from '../../../stores/mills/grind-scale';
import {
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
import { scaleFit } from '../../../stores/mills/mill-rules';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { MillFormFocus } from '../mill-form/mill-form.component';
import { BestLine, GrindTexts, StatLine } from './mill-grind-texts';
import { MillStatsView } from './mill-stats-view';

/** What is folded in a section: further beans, or the frozen ones. */
interface FoldedLines {
  readonly key: string;
  readonly heading: string;
  readonly said: string;
  readonly isFrozen: boolean;
  readonly isOpen: boolean;
  readonly lines: readonly StatLine[];
}

interface ShownSection {
  readonly section: StatSection;
  /** What the fold of its burrs is known by, for each choice of the strip. */
  readonly key: string;
  readonly count: number;
  readonly note: string;
  readonly said: string;
  readonly isOpen: boolean;
  /** Beans in stock. */
  readonly lines: readonly StatLine[];
  readonly folded: readonly FoldedLines[];
}

const ALL = '';
/** The chip of brews that name no preparation; no uuid is like it. */
const UNNAMED = 'unnamed';

/**
 * "Grind size per bean" of the grinder detail, a card: a strip of the preparations, a row per
 * bean in stock with its last setting, its range with the most used one and that of the best
 * brew, further ones and the frozen ones folded, all of it folded per burrs where the grinder
 * has several. A row opens the brews it sums up. Below, a card of the three best brews, also
 * of archived beans. Computed when the detail opens, from the brews of the grinder only.
 */
@Component({
  selector: 'app-mill-grind-stats',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    TranslatePipe,
    DetailGroupComponent,
    FilterStripComponent,
    FoldSectionComponent,
    SentenceComponent,
    StarTextComponent,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
  ],
  host: { '[class.large]': 'large()' },
  styleUrls: [
    '../../equipment/equipment-rows.scss',
    './mill-grind-stats.component.scss',
  ],
  template: `
    <app-detail-group
      rows
      icon="beanconqueror-nodo-coffee-bean"
      data-group="grind"
      [headingLevel]="2"
      [heading]="'MILL_STATS_TITLE' | translate"
      [lined]="textOnly() || listed()"
    >
      @if (textOnly()) {
        <ion-list class="bq-rows" lines="full">
          <ion-item button detail="true" (click)="edit.emit('scale')">
            <ion-label>
              <span class="name">{{ 'MILL_STATS_SET_SCALE' | translate }}</span>
              <p class="hint">{{ 'MILL_STATS_TEXT_SCALE' | translate }}</p>
            </ion-label>
          </ion-item>
        </ion-list>
      } @else if (!hasBrews()) {
        <p class="text">{{ 'MILL_STATS_NONE' | translate }}</p>
      } @else if (rows().length === 0) {
        <p class="text">{{ 'MILL_STATS_ALL_ARCHIVED' | translate }}</p>
        <ion-list class="bq-rows" lines="full">
          <ion-item button detail="true" class="all-brews" (click)="openAll()">
            <ion-label>
              <span class="visually-hidden">{{
                'MILL_STATS_ALL_BREWS_SCREEN_READER'
                  | translate: { brewCount: brewCount() }
              }}</span>
              <span class="entry" aria-hidden="true">
                <span class="words name">{{
                  'PAGE_HOME_TOTAL_BREWS' | translate
                }}</span>
                <span class="bq-figure brew-count">{{ brewCount() }}</span>
              </span>
            </ion-label>
          </ion-item>
        </ion-list>
      } @else {
        @if (oldGrinds(); as text) {
          <p class="text">{{ text }}</p>
        }
        @if (strip().length > 1) {
          <app-filter-strip
            [label]="'MILL_STATS_PREPARATION' | translate"
            [options]="strip()"
            [value]="chosen()"
            (valueChange)="choose($event)"
          />
        }
        @for (shown of sections(); track shown.section.burr) {
          @if (shown.section.name !== undefined) {
            <app-fold-section
              form="row"
              strong
              class="burrs"
              [headingLevel]="3"
              [heading]="shown.section.name"
              [count]="shown.count"
              [said]="shown.said"
              [note]="shown.note"
              [quietNote]="shown.section.archived"
              [expanded]="shown.isOpen"
              (expandedChange)="fold(shown.key, $event)"
            >
              @if (shown.isOpen) {
                <ng-container
                  [ngTemplateOutlet]="beans"
                  [ngTemplateOutletContext]="{ $implicit: shown, level: 4 }"
                />
              }
            </app-fold-section>
          } @else {
            <div class="alone">
              <ng-container
                [ngTemplateOutlet]="beans"
                [ngTemplateOutletContext]="{ $implicit: shown, level: 3 }"
              />
            </div>
          }
        }
      }
    </app-detail-group>

    <ng-template #beans let-shown let-level="level">
      @if (shown.count === 0) {
        <p class="text">
          {{
            (shown.section.hasBrews
              ? 'MILL_STATS_ALL_ARCHIVED_BURR'
              : 'MILL_STATS_NONE_BURR'
            ) | translate
          }}
        </p>
      }
      <ng-container
        [ngTemplateOutlet]="lines"
        [ngTemplateOutletContext]="{
          $implicit: shown.lines,
          section: shown.section,
        }"
      />
      @for (part of shown.folded; track part.key) {
        <app-fold-section
          form="row"
          [headingLevel]="level"
          [heading]="part.heading"
          [count]="part.lines.length"
          [said]="part.said"
          [icon]="part.isFrozen ? 'beanconqueror-nodo-snowflake' : ''"
          [tone]="part.isFrozen ? 'frozen' : 'plain'"
          [expanded]="part.isOpen"
          (expandedChange)="fold(part.key, $event)"
        >
          @if (part.isOpen) {
            <ng-container
              [ngTemplateOutlet]="lines"
              [ngTemplateOutletContext]="{
                $implicit: part.lines,
                section: shown.section,
              }"
            />
          }
        </app-fold-section>
      }
    </ng-template>

    <ng-template #lines let-lines let-section="section">
      @for (line of lines; track line.key) {
        <button
          type="button"
          class="line"
          [class.wordy]="line.isWordy"
          (click)="open(section, line.row)"
        >
          <span class="visually-hidden">{{ line.said }}</span>
          <span class="bean" aria-hidden="true">{{ line.bean }}</span>
          @if (line.last) {
            <app-sentence class="last" aria-hidden="true" [text]="line.last" />
          }
          <span class="use" aria-hidden="true">
            <span class="counts"
              >{{ line.brews }}{{ line.range.length > 0 ? ' · ' : '' }}
              @for (part of line.range; track $index) {
                <!-- prettier-ignore -->
                <span class="part">{{ part }}{{ $last ? '' : ',' }}</span
                >{{ $last ? '' : ' ' }}
              }
            </span>
            @if (line.best) {
              <app-star-text class="part" [text]="line.best" />
            }
          </span>
          <ion-icon name="chevron-forward-outline" aria-hidden="true" />
        </button>
      }
    </ng-template>

    @if (best().length > 0) {
      <app-detail-group
        rows
        icon="beanconqueror-nodo-coffee"
        data-group="best"
        [headingLevel]="2"
        [heading]="'MILL_BEST_BREWS' | translate"
      >
        <ul class="best-brews">
          @for (line of best(); track line.key) {
            <li class="best" [class.wordy]="line.isWordy">
              <span class="visually-hidden">{{ line.said }}</span>
              <span class="bean" aria-hidden="true">{{ line.bean }}</span>
              <!-- prettier-ignore -->
              <span class="bq-figure" aria-hidden="true">{{ line.grind }}@if (line.unit) {<small>&#160;{{ line.unit }}</small>}</span>
              <span class="hint" aria-hidden="true">
                @if (line.isTrophy) {
                  <span class="part"
                    ><ion-icon name="trophy" />{{
                      'MILL_BEST_TROPHY' | translate
                    }}
                    ·</span
                  >
                }
                {{ line.sub }}
              </span>
              @if (line.rating) {
                <app-star-text
                  class="hint part"
                  aria-hidden="true"
                  [text]="line.rating"
                />
              }
            </li>
          }
        </ul>
      </app-detail-group>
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

  private readonly view =
    inject(MillStatsView, { optional: true }) ?? new MillStatsView();

  private readonly language = appLanguage();
  protected readonly large = largeTextOfApp();

  private readonly brews = computed(() =>
    this.usage.storedBrewsOf('mill', this.mill().config.uuid),
  );
  private readonly stats = computed(() =>
    millGrindStats(this.brews(), this.mill()),
  );
  protected readonly hasBrews = computed(() => this.stats().rows.length > 0);
  /** That not one grind size fits the scale, as after it was set anew; '' while any does. */
  protected readonly oldGrinds = computed(() => {
    const { fitting, unfitting } = scaleFit(
      this.brews(),
      grindScaleOf(this.mill()),
    );
    if (fitting > 0 || unfitting === 0) {
      return '';
    }
    const text = countKey(
      'GRINDER.OLD_GRINDS_TEXT',
      unfitting,
      this.language(),
    );
    return this.t(text.key, { count: this.texts().number(unfitting) });
  });
  protected readonly brewCount = computed(() =>
    this.texts().number(this.brews().length),
  );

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

  private readonly texts = computed(
    () =>
      new GrindTexts({
        t: this.t,
        language: this.language(),
        settings: this.settings(),
        scale: grindScaleOf(this.mill()),
        beans: this.beansByUuid(),
        preparations: this.preparationNames(),
      }),
  );

  /** The preparations with the number of their rows; shown from two on. */
  protected readonly strip = computed((): FilterStripOption[] =>
    preparationChips(this.rows()).map(({ preparation, rows }) => ({
      value: preparation || UNNAMED,
      label: this.texts().preparationName(preparation),
      count: rows,
    })),
  );

  /** A preparation without rows any more counts as all, and so does the only one. */
  protected readonly chosen = computed(() => {
    const chosen = this.view.preparations().get(this.mill().config.uuid) ?? ALL;
    return this.strip().length > 1 &&
      this.strip().some((option) => option.value === chosen)
      ? chosen
      : ALL;
  });

  /** The rows follow the heading at once, without a strip or a fold between. */
  protected readonly listed = computed(
    () =>
      this.rows().length > 0 &&
      this.strip().length < 2 &&
      this.sections()[0].section.name === undefined,
  );

  private readonly installed = computed(() => {
    const mill = this.mill();
    return burrsOf(mill).length >= 2
      ? installedBurr(mill)?.config.uuid
      : undefined;
  });

  protected readonly sections = computed((): ShownSection[] => {
    const folds = this.view.folds();
    const chosen = this.chosen();
    return statSections(this.stats(), this.mill(), {
      preparation:
        chosen === ALL ? undefined : chosen === UNNAMED ? '' : chosen,
      stateOf: this.stateOf(),
      installed: this.installed(),
    }).map((section) => {
      const place = `${this.mill().config.uuid}\u0000${section.burr}`;
      const key = `${place}\u0000\u0000${chosen}`;
      const count =
        section.open.length + section.more.length + section.frozen.length;
      const state = section.archived
        ? '_ARCHIVED'
        : section.installed
          ? '_INSTALLED'
          : '';
      return {
        section,
        key,
        count,
        note: section.archived
          ? this.t('MILL_CARD_SAY_ARCHIVED')
          : section.installed
            ? this.t('MILL_BURR_INSTALLED')
            : '',
        said: this.texts().counted(
          `MILL_STATS_BURR${state}_SCREEN_READER`,
          count,
          {
            burrName: section.name ?? '',
          },
        ),
        isOpen: folds.get(key) ?? section.startsOpen,
        lines: this.linesOf(section, section.open),
        folded: [
          this.folded(section, place, 'MORE', 'MILL_STATS_MORE'),
          this.folded(section, place, 'FROZEN', 'FROZEN_BEANS'),
        ].filter((part) => part.lines.length > 0),
      };
    });
  });

  private linesOf(
    section: StatSection,
    rows: readonly GrindStatRow[],
  ): StatLine[] {
    return rows.map((row) => this.texts().row(row, section.name));
  }

  /** The further or the frozen beans of a section, which stands at `place`. */
  private folded(
    section: StatSection,
    place: string,
    name: 'MORE' | 'FROZEN',
    heading: string,
  ): FoldedLines {
    const key = `${place}\u0000${name}`;
    const isFrozen = name === 'FROZEN';
    const rows = isFrozen ? section.frozen : section.more;
    return {
      key,
      heading: this.t(heading),
      said: this.texts().counted(
        `MILL_STATS_${name}_SCREEN_READER`,
        rows.length,
      ),
      isFrozen,
      isOpen: this.view.folds().get(key) ?? false,
      lines: this.linesOf(section, rows),
    };
  }

  protected readonly best = computed((): BestLine[] =>
    this.stats().bestBrews.map((brew) => this.texts().best(brew)),
  );

  public constructor() {
    addIcons({ chevronForwardOutline, trophy });
  }

  protected choose(preparation: string): void {
    this.view.preparations.update((chosen) =>
      new Map(chosen).set(this.mill().config.uuid, preparation),
    );
  }

  protected fold(key: string, isOpen: boolean): void {
    this.view.folds.update((folds) => new Map(folds).set(key, isOpen));
  }

  /** All brews of the grinder, where every bean of them is archived. */
  protected async openAll(): Promise<void> {
    await this.uiBrewHelper.showAssociatedBrews(
      this.mill().config.uuid,
      'mill',
    );
  }

  protected async open(section: StatSection, row: GrindStatRow): Promise<void> {
    const parts = [
      this.mill().name,
      section.name,
      this.texts().beanName(row.bean),
      this.texts().preparationName(row.preparation),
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
}
