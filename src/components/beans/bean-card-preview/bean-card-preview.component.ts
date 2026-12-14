import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { star } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';
import moment from 'moment';

import { IBean } from '../../../interfaces/bean/iBean';
import { ISettings } from '../../../interfaces/settings/iSettings';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import {
  beanCardValue,
  beanLevelKeys,
  beanRemaining,
  beanSubline,
  costText,
} from '../../../stores/beans/bean-card-rules';
import {
  BeanCardKey,
  beanCardLabel,
} from '../../../stores/beans/bean-field-rows-rules';
import {
  previewBean,
  sampleBean,
} from '../../../stores/beans/bean-preview-rules';
import { beanAgeInDays, hasPhotos } from '../../../stores/beans/bean-rules';
import {
  BeanUsageStore,
  NO_USAGE,
} from '../../../stores/beans/bean-usage.store';
import { BeanStore, ingestBean } from '../../../stores/beans/bean.store';
import { CARD_LEVELS, CardLevel } from '../../../stores/core/card-level-rules';
import { countKey } from '../../../stores/core/count-key';
import { DeepReadonly } from '../../../stores/core/read-only';
import { ratingDisplay } from '../../../stores/settings/settings-view-rules';
import { CARD_GROUP_TITLES } from '../../ui/card-level-list/card-level-list.component';
import { ChipGroupComponent } from '../../ui/chip-group/chip-group.component';
import { ListRowComponent } from '../../ui/list-row/list-row.component';
import { ThumbComponent } from '../../ui/thumb/thumb.component';

/** The views the preview can show, smallest first. */
const LEVELS = CARD_LEVELS.map((level) => ({
  value: level,
  label: CARD_GROUP_TITLES[level],
}));

const SEGMENTS = [1, 2, 3, 4] as const;

/** Roaster and country stand below the name, the rest as the bar. */
const ABOVE: readonly BeanCardKey[] = ['roaster', 'country', 'weight'];

/** A value of the card as shown. */
interface Cell {
  readonly key: BeanCardKey;
  readonly label: string;
  readonly text: string;
  /** The rating drawn with a star. */
  readonly star: boolean;
}

/** The settings the preview reads. */
export type BeanPreviewSettings = DeepReadonly<
  Pick<
    ISettings,
    | 'bean_visible_list_view_parameters'
    | 'bean_manage_parameters'
    | 'bean_card_view'
    | 'bean_rating'
    | 'bean_rating_steps'
    | 'currency'
  >
>;

/**
 * The bean card in a view chosen with chips, only to look at: the bean
 * brewed last, else one there is. Without a bean it shows example values
 * and says so. It follows every change of the views at once, as `settings`
 * shows them.
 */
@Component({
  selector: 'app-bean-card-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    ChipGroupComponent,
    ListRowComponent,
    ThumbComponent,
    IonIcon,
  ],
  styleUrl: './bean-card-preview.component.scss',
  template: `
    <section aria-labelledby="bean-card-preview-title">
      <h2 class="bq-section-title" id="bean-card-preview-title">
        {{ 'BREW_CARD_PREVIEW_TITLE' | translate }}
      </h2>
      <p class="legend" aria-hidden="true">
        {{ 'BREW_CARD_PREVIEW_LEVEL' | translate }}
      </p>
      <app-chip-group
        class="levels"
        [label]="'BREW_CARD_PREVIEW_LEVEL' | translate"
        [options]="levels"
        [(value)]="level"
      />
      @if (sample()) {
        <p class="sample">{{ 'BEAN_CARD_PREVIEW_SAMPLE' | translate }}</p>
      }
      <app-list-row
        class="card"
        [class.sample-card]="sample()"
        [title]="bean().name"
        [subtitle]="subtitle()"
        [said]="said()"
        [expanded]="expanded()"
        panelId="bean-card-preview-panel"
        (toggled)="expanded.set(!expanded())"
      >
        <app-thumb bqLead icon="beanconqueror-beans" [photo]="photo()" />
        <div bqValues class="values">
          @let rest = barLevel();
          @if (rest !== undefined) {
            <span class="bar" [class.low]="rest <= 1">
              @for (segment of segments; track segment) {
                <span class="segment" [class.filled]="segment <= rest"></span>
              }
            </span>
          }
          @if (cells().short.length > 0) {
            <div class="grid">
              @for (cell of cells().short; track cell.key) {
                <div class="cell">
                  <span class="label">{{ cell.label }}</span>
                  <span class="value">
                    @if (cell.star) {
                      <ion-icon class="star" name="star" />
                    }
                    {{ cell.text }}
                  </span>
                </div>
              }
            </div>
          }
        </div>
        @if (expanded() && cells().more.length > 0) {
          <div bqExtra class="grid" aria-hidden="true">
            @for (cell of cells().more; track cell.key) {
              <div class="cell">
                <span class="label">{{ cell.label }}</span>
                <span class="value">{{ cell.text }}</span>
              </div>
            }
          </div>
        }
      </app-list-row>
    </section>
  `,
})
export class BeanCardPreviewComponent {
  private readonly beans = inject(BeanStore);
  private readonly usageStore = inject(BeanUsageStore);
  private readonly t = appText();
  private readonly language = appLanguage();

  public readonly settings = input.required<BeanPreviewSettings>();

  protected readonly levels = LEVELS;
  protected readonly segments = SEGMENTS;
  protected readonly level = signal<CardLevel>('standard');
  protected readonly expanded = signal(false);

  private readonly chosen = computed(() =>
    previewBean(this.beans.entries(), this.usageStore.usage()),
  );
  protected readonly sample = computed(() => this.chosen() === undefined);

  /** The bean shown, or the example bean in the language of the app. */
  protected readonly bean = computed((): DeepReadonly<IBean> => {
    const chosen = this.chosen();
    if (chosen) {
      return chosen;
    }
    this.language();
    return ingestBean(
      JSON.stringify(
        sampleBean(
          {
            name: this.t('BREW_CARD_PREVIEW_BEAN'),
            roaster: this.t('BEAN_CARD_PREVIEW_ROASTER'),
            country: this.t('BEAN_CARD_PREVIEW_COUNTRY'),
            processing: this.t('BEAN_CARD_PREVIEW_PROCESSING'),
            aromatics: this.t('BEAN_CARD_PREVIEW_AROMATICS'),
          },
          Date.now(),
        ),
      ),
    );
  });

  private readonly usage = computed(
    () => this.usageStore.usage().get(this.bean().config.uuid) ?? NO_USAGE,
  );
  private readonly keys = computed(() =>
    beanLevelKeys(this.settings(), this.bean(), this.level()),
  );
  private readonly shown = computed(() => new Set(this.keys().short));

  protected readonly photo = computed(() =>
    hasPhotos(this.bean()) ? this.bean().attachments[0] : undefined,
  );
  protected readonly subtitle = computed(() => {
    this.language();
    return beanSubline(this.bean(), this.shown()).map((part) =>
      'key' in part ? this.t(part.key) : part.text,
    );
  });
  protected readonly barLevel = computed(() =>
    this.shown().has('weight')
      ? beanRemaining(this.bean(), this.usage()).level
      : undefined,
  );

  /** The values below the name, closed and open, in the order of the card. */
  protected readonly cells = computed(() => {
    this.language();
    const { short, more } = this.keys();
    return {
      short: short
        .filter((key) => !ABOVE.includes(key))
        .map((key) => this.cell(key)),
      more: more.map((key) => this.cell(key)),
    };
  });

  /** Said after the name: the line below it and the values in words. */
  protected readonly said = computed(() => {
    const cells = [
      ...this.cells().short,
      ...(this.expanded() ? this.cells().more : []),
    ];
    const parts = [
      ...this.subtitle(),
      ...cells.map((cell) => `${cell.label} ${cell.text}`),
    ];
    return parts.length === 0 ? '' : `, ${parts.join(', ')}`;
  });

  public constructor() {
    addIcons({ star });
  }

  private cell(key: BeanCardKey): Cell {
    const label = this.t(beanCardLabel(key));
    if (key === 'rating') {
      const settings = this.settings();
      const rating = ratingDisplay(
        this.bean().rating,
        settings.bean_rating,
        settings.bean_rating_steps,
        this.language(),
      );
      return { key, label, text: rating.text, star: rating.stars };
    }
    if (key === 'roastingDate') {
      const days = beanAgeInDays(
        this.bean(),
        Date.now(),
        this.usage().lastBrewAt,
      );
      const text = countKey('BEAN_AGE.DAYS', days, this.language());
      return { key, label, text: this.t(text.key, text.params), star: false };
    }
    return { key, label, text: this.text(key), star: false };
  }

  private text(key: BeanCardKey): string {
    const value = beanCardValue(this.bean(), key);
    if (!value) {
      return '';
    }
    if ('date' in value) {
      const day = moment(value.date);
      return day.format(
        this.t(
          day.isSame(moment(), 'year')
            ? 'PREPARATION_LIST_DATE'
            : 'PREPARATION_LIST_DATE_YEAR',
        ),
      );
    }
    if ('cost' in value) {
      return costText(value.cost, this.language(), this.settings().currency);
    }
    return 'key' in value ? this.t(value.key) : value.text;
  }
}
