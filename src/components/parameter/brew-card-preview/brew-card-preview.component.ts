import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';

import {
  brewCardText,
  brewCardValue,
  brewCardView,
  brewCardWords,
  exampleField,
} from '../../../app/brew/brew-card/brew-card-texts';
import { BrewMenu } from '../../../app/brew/brew-menu';
import { Brew } from '../../../classes/brew/brew';
import { Preparation } from '../../../classes/preparation/preparation';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import {
  BREW_CARD_LABELS,
  BrewCardField,
  brewCardLabel,
  brewCardPreviewBrew,
  brewLevelFields,
} from '../../../stores/brews/brew-card-rules';
import { toLegacyBrew } from '../../../stores/brews/brew-overview.store';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { CardLevel } from '../../../stores/core/card-level-rules';
import {
  amountValue,
  figureText,
  ratingText,
  ratioText,
  ValueText,
} from '../../../stores/core/value-text';
import { spokenName } from '../../../stores/preparations/preparation-card-rules';
import { preparationPicture } from '../../../stores/preparations/preparation-rules';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { CardPreviewComponent } from '../../ui/card-preview/card-preview.component';
import { CardValuesComponent } from '../../ui/card-values/card-values.component';
import { ListRowComponent } from '../../ui/list-row/list-row.component';
import { ThumbComponent } from '../../ui/thumb/thumb.component';
import { exampleValue } from '../brew-field-preview/brew-field-preview.component';
import {
  brewCardSetsOf,
  CustomParameters,
  isBrewQuantityFixed,
} from '../custom-parameter-editor';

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
  readonly texts: ReadonlyMap<BrewCardField, ValueText | undefined>;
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
  styleUrl: '../../../app/brew/brew-card/brew-card.component.scss',
  imports: [
    CardPreviewComponent,
    CardValuesComponent,
    ListRowComponent,
    ThumbComponent,
  ],
  template: `
    <app-card-preview
      headId="brew-card-preview-title"
      [sample]="card().sample ? sampleNote() : ''"
      [(level)]="level"
    >
      <app-list-row
        objectCard
        valuesRead
        [line]="level() !== 'compact'"
        [titleLines]="level() === 'detailed' ? 2 : 1"
        [tileAtLargeText]="false"
        [class.bq-sample-card]="card().sample"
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
        @if (view().rating; as rating) {
          <span bqMarks class="rating"
            ><span aria-hidden="true">{{ rating.shown }}</span
            ><span class="visually-hidden"
              >{{ rating.label }} {{ rating.spoken }}</span
            ></span
          >
        }
        @if (view().line; as line) {
          <span bqLine class="flow"
            ><span aria-hidden="true">
              @for (piece of line.pieces; track $index; let last = $last) {
                <!-- prettier-ignore -->
                <span class="piece">@for (part of piece.parts; track $index; let first = $first) {@if (!first) {<span class="joint"> → </span>}@if (part.figure; as figure) {<span class="number">{{ figure.number }}</span>@if (figure.unit) {&#160;<span class="unit">{{ figure.unit }}</span>}} @else {<span class="number">{{ part.shown }}</span>}}<span class="word">&#160;{{ piece.word }}</span></span>
                @if (!last) {
                  <span class="joint"> · </span>
                }
              }</span
            ><span class="visually-hidden">, {{ line.spoken }}</span></span
          >
        }
        @if (view().cells.length > 0) {
          <app-card-values bqValues [values]="view().cells" />
        }
        @if (view().more.length > 0) {
          <app-card-values bqExtra [values]="view().more" />
        }
      </app-list-row>
    </app-card-preview>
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
    const last = brewCardPreviewBrew(
      data instanceof Preparation ? data.config.uuid : undefined,
      this.preparations.entries(),
      this.usage.byPreparation(),
    );
    return last ? toLegacyBrew(last) : undefined;
  });

  // Only the parts of the settings the words need, as the card reads them.
  private readonly words = brewCardWords(this.settings, this.language, this.t);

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
          this.menu.whenParts(brew).join(' '),
          method?.name ?? '',
        ].filter((part) => !!part),
        picture: preparationPicture(method?.type ?? PREPARATION_TYPES.V60),
        texts: new Map(
          fields.map((field) => [
            field,
            brewCardText(brew, field, espresso, words),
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

  /** What the card shows closed and open in the chosen view. */
  protected readonly view = computed(() => {
    const texts = this.card().texts;
    const labels = this.labels();
    const espresso = this.espresso();
    return brewCardView({
      level: this.level(),
      fields: brewLevelFields(
        this.sets(),
        this.level(),
        (field) => texts.get(field) !== undefined,
        espresso,
      ),
      expanded: this.expanded(),
      espresso,
      value: (field) => brewCardValue(field, labels[field], texts.get(field)),
      t: this.t,
    });
  });

  /** Said after the title, as the card of the list says it: when, with what. */
  protected readonly said = computed(() => {
    const name = spokenName(this.card().subtitle);
    return name ? `, ${name}` : '';
  });

  private sample(field: BrewCardField): ValueText | undefined {
    const words = this.words();
    if (field === 'rating') {
      return ratingText(
        SAMPLE_RATING,
        words.ratingMax,
        words.ratingSteps,
        words.language,
        words.t,
      );
    }
    if (field === 'ratio') {
      // The examples of ground coffee and water, 15 g and 250 g.
      return ratioText(15, 250, words.language, words.t);
    }
    const extra = SAMPLE_EXTRA[field];
    if (extra === undefined) {
      const from = exampleField(field, this.espresso());
      return from ? exampleValue(from, this.t) : undefined;
    }
    return field === 'ey'
      ? amountValue(extra, '%', words.language)
      : figureText(String(extra));
  }
}
