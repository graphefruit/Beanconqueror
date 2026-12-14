import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import { BrewMenu } from '../../../app/brew/brew-menu';
import { Brew } from '../../../classes/brew/brew';
import { Preparation } from '../../../classes/preparation/preparation';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import {
  BREW_CARD_LABELS,
  BrewCardField,
  brewCardLabel,
  brewLevelFields,
} from '../../../stores/brews/brew-card-rules';
import { toLegacyBrew } from '../../../stores/brews/brew-overview.store';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { CardLevel } from '../../../stores/core/card-level-rules';
import { numberText } from '../../../stores/core/number-text';
import { preparationPicture } from '../../../stores/preparations/preparation-rules';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { ratingAsStars } from '../../../stores/settings/settings-view-rules';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { ChipGroupComponent } from '../../ui/chip-group/chip-group.component';
import { ListRowComponent } from '../../ui/list-row/list-row.component';
import { ThumbComponent } from '../../ui/thumb/thumb.component';
import { brewCardSetsOf } from '../brew-card-levels/brew-card-levels.component';
import { exampleText } from '../brew-field-preview/brew-field-preview.component';
import {
  CustomParameters,
  isBrewQuantityFixed,
} from '../custom-parameter-editor';
import {
  brewPreviewText,
  exampleField,
  PreviewWords,
} from './brew-preview-texts';

/** The views the preview can show, smallest first. */
const LEVELS = [
  { value: 'compact', label: 'CARD_LEVEL_COMPACT' },
  { value: 'standard', label: 'CARD_LEVEL_STANDARD' },
  { value: 'detailed', label: 'CARD_LEVEL_DETAILED' },
] as const;

/** The example rating and values the form preview has none of. */
const SAMPLE_RATING = 4.5;
const SAMPLE_EXTRA: Readonly<Partial<Record<BrewCardField, number>>> = {
  ey: 20.4,
  bean_age_by_brew_date: 12,
};

/** The card the preview shows: of the last brew, or of examples. */
interface PreviewCard {
  readonly title: string;
  readonly subtitle: readonly string[];
  readonly picture: { readonly icon: string; readonly image?: string };
  readonly texts: ReadonlyMap<BrewCardField, string>;
  readonly sample: boolean;
}

/**
 * The brew card of a method or of the template in a view chosen with
 * chips, only to look at: the last brew of the method, of the template the
 * last of the methods that follow it. Without one it shows example values
 * and says so. It follows every change of the views at once.
 */
@Component({
  selector: 'app-brew-card-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    ChipGroupComponent,
    ListRowComponent,
    ThumbComponent,
  ],
  styleUrl: './brew-card-preview.component.scss',
  template: `
    <section aria-labelledby="brew-card-preview-title">
      <h2 class="bq-section-title" id="brew-card-preview-title">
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
      @if (card().sample) {
        <p class="sample">{{ sampleNote() }}</p>
      }
      <app-list-row
        class="card"
        [class.sample-card]="card().sample"
        [title]="card().title"
        [subtitle]="card().subtitle"
        [said]="said()"
        [expanded]="expanded()"
        panelId="brew-card-preview-panel"
        (toggled)="expanded.set(!expanded())"
      >
        <app-thumb
          bqLead
          [icon]="card().picture.icon"
          [image]="card().picture.image"
        />
        <div bqValues class="grid">
          @for (value of values().short; track value.field) {
            <div class="cell">
              <span class="label">{{ value.label }}</span>
              <span class="value">{{ value.text }}</span>
            </div>
          }
        </div>
        @if (expanded() && values().more.length > 0) {
          <div bqExtra class="grid" aria-hidden="true">
            @for (value of values().more; track value.field) {
              <div class="cell">
                <span class="label">{{ value.label }}</span>
                <span class="value">{{ value.text }}</span>
              </div>
            }
          </div>
        }
      </app-list-row>
    </section>
  `,
})
export class BrewCardPreviewComponent {
  private readonly usage = inject(BrewUsageStore);
  private readonly preparations = inject(PreparationStore);
  private readonly menu = inject(BrewMenu);
  private readonly settings = inject(SettingsStore).settings;
  private readonly t = appText();
  private readonly language = appLanguage();

  /** A method, or the template. */
  public readonly data = input.required<CustomParameters>();
  /** Changes with every change of a method, which keeps the same object. */
  public readonly version = input(0);

  protected readonly levels = LEVELS;
  protected readonly level = signal<CardLevel>('standard');
  protected readonly expanded = signal(false);

  private readonly espresso = computed(() => isBrewQuantityFixed(this.data()));
  private readonly sets = computed(() => {
    this.version();
    return brewCardSetsOf(this.data());
  });

  /** The last stored brew of the method, or of a method that follows the template. */
  private readonly lastBrew = computed((): Brew | undefined => {
    const data = this.data();
    const usage = this.usage.byPreparation();
    const methods =
      data instanceof Preparation
        ? [data.config.uuid]
        : this.preparations
            .entries()
            .filter((one) => !one.use_custom_parameters && !one.finished)
            .map((one) => one.config.uuid);
    const at = (brew: { config?: unknown }) =>
      Number(
        (brew.config as { unix_timestamp?: unknown } | undefined)
          ?.unix_timestamp,
      ) || 0;
    const last = methods
      .map((uuid) => usage.get(uuid)?.lastBrew)
      .filter((brew) => brew !== undefined)
      .reduce<Record<string, unknown> | undefined>(
        (latest, brew) => (!latest || at(brew) > at(latest) ? brew : latest),
        undefined,
      );
    return last ? toLegacyBrew(last) : undefined;
  });

  private readonly words = computed((): PreviewWords => {
    const language = this.language();
    const settings = this.settings();
    const number = (value: number, max = 2, min = 0) =>
      numberText(value, language, { max, min });
    return {
      language,
      number,
      rating: (value) =>
        ratingAsStars(settings.brew_rating, settings.brew_rating_steps)
          ? `★ ${number(value)}`
          : `${number(value)}/${number(settings.brew_rating, 0)}`,
    };
  });

  /** The method, or "Template". */
  private readonly name = computed(() => {
    const data = this.data();
    return data instanceof Preparation ? data.name : this.t('FIELDS_TEMPLATE');
  });

  protected readonly card = computed((): PreviewCard => {
    this.language();
    const brew = this.lastBrew();
    const espresso = this.espresso();
    const words = this.words();
    const fields = Object.keys(this.labels()) as BrewCardField[];
    if (brew) {
      const data = this.data();
      const method =
        data instanceof Preparation
          ? data
          : this.preparations
              .entries()
              .find((one) => one.config.uuid === brew.method_of_preparation);
      return {
        title: this.menu.nameOf(brew),
        subtitle: [
          this.menu.whenOf(brew).replace(' · ', ' '),
          method?.name ?? '',
        ].filter((part) => !!part),
        picture: preparationPicture(method?.type ?? PREPARATION_TYPES.V60),
        texts: new Map(
          fields.map((field) => [
            field,
            brewPreviewText(brew, field, espresso, words),
          ]),
        ),
        sample: false,
      };
    }
    const data = this.data();
    return {
      title: this.t('BREW_CARD_PREVIEW_BEAN'),
      subtitle: [this.name()],
      picture: preparationPicture(
        data instanceof Preparation ? data.type : PREPARATION_TYPES.V60,
      ),
      texts: new Map(fields.map((field) => [field, this.sample(field)])),
      sample: true,
    };
  });

  /** "No brew with Kalita Wave yet – …"; of the template without a name. */
  protected readonly sampleNote = computed(() =>
    this.data() instanceof Preparation
      ? this.t('BREW_CARD_PREVIEW_SAMPLE', { name: this.name() })
      : this.t('BREW_CARD_PREVIEW_SAMPLE_NONE'),
  );

  /** The name of every value, as the card names it. */
  private readonly labels = computed(() => {
    this.language();
    const espresso = this.espresso();
    return Object.fromEntries(
      (Object.keys(BREW_CARD_LABELS) as BrewCardField[]).map((field) => [
        field,
        this.t(brewCardLabel(field, espresso)),
      ]),
    ) as Record<BrewCardField, string>;
  });

  /** The values the card shows closed and open in the chosen view. */
  protected readonly values = computed(() => {
    const texts = this.card().texts;
    const labels = this.labels();
    const fields = brewLevelFields(
      this.sets(),
      this.level(),
      (field) => !!texts.get(field),
      this.espresso(),
    );
    const shown = (list: readonly BrewCardField[]) =>
      list.map((field) => ({
        field,
        label: labels[field],
        text: texts.get(field) ?? '',
      }));
    return { short: shown(fields.short), more: shown(fields.more) };
  });

  /** Said after the title: the values in words. */
  protected readonly said = computed(() => {
    const values = [
      ...this.values().short,
      ...(this.expanded() ? this.values().more : []),
    ];
    return values.length === 0
      ? ''
      : `, ${values
          .map((value) => `${value.label} ${value.text.replace('★ ', '')}`)
          .join(', ')}`;
  });

  private sample(field: BrewCardField): string {
    const words = this.words();
    if (field === 'rating') {
      return words.rating(SAMPLE_RATING);
    }
    if (field === 'ratio') {
      // The examples of ground coffee and water, 15 g and 250 g.
      return `1 / ${words.number(250 / 15, 2, 2)}`;
    }
    const extra = SAMPLE_EXTRA[field];
    if (extra !== undefined) {
      return field === 'ey' ? `${words.number(extra)} %` : String(extra);
    }
    const from = exampleField(field, this.espresso());
    return from ? exampleText(from, this.t) : '';
  }
}
