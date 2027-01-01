import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';

import { BrewLineComponent } from '../../../app/brew/brew-card/brew-card-head';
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
  brewCardNoteShown,
  brewCardPreviewBrew,
  brewLevelFields,
} from '../../../stores/brews/brew-card-rules';
import { switchedOn } from '../../../stores/brews/brew-field-summary-rules';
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
import { CardRatingComponent } from '../../ui/card-marks/card-marks.component';
import { CardPreviewComponent } from '../../ui/card-preview/card-preview.component';
import { CardValuesComponent } from '../../ui/card-values/card-values.component';
import { ListRowComponent } from '../../ui/list-row/list-row.component';
import { ThumbComponent } from '../../ui/thumb/thumb.component';
import { exampleValue } from '../brew-field-examples';
import { brewCardSetsOf, CustomParameters } from '../custom-parameter-editor';
import { isBrewQuantityFixed } from '../shown-style';

/** The example rating and values the form preview has none of. */
const SAMPLE_RATING = 4.5;
const SAMPLE_EXTRA: Readonly<Partial<Record<BrewCardField, number>>> = {
  ey: 20.4,
  bean_age_by_brew_date: 12,
};

let nextId = 0;

/** The card the preview shows: of the last brew, or of examples. */
interface PreviewCard {
  readonly title: string;
  readonly subtitle: readonly string[];
  readonly picture: { readonly icon: string; readonly image?: string };
  readonly texts: ReadonlyMap<BrewCardField, ValueText | undefined>;
  readonly note: string;
  readonly sample: boolean;
}

/**
 * The brew card of a method or of the template in a view chosen with
 * the segment, only to look at, and open only while the note is on it: the last brew of the method, of the template the
 * last of the methods that follow it. Without one it shows example values
 * and says so. It follows every change of the views at once.
 */
@Component({
  selector: 'app-brew-card-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    BrewLineComponent,
    CardRatingComponent,
    CardPreviewComponent,
    CardValuesComponent,
    ListRowComponent,
    ThumbComponent,
  ],
  template: `
    <app-card-preview
      [sample]="card().sample ? sampleNote() : ''"
      [(level)]="level"
    >
      <app-list-row
        inert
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
        [panelId]="panelId"
      >
        <app-thumb
          bqLead
          size="small"
          [icon]="card().picture.icon"
          [image]="card().picture.image"
        />
        @if (view().rating; as rating) {
          <app-card-rating bqRating [rating]="rating" />
        }
        @if (view().line; as line) {
          <app-brew-line bqLine [line]="line" />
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
  protected readonly panelId = `brew-card-preview-${nextId++}-panel`;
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

  private readonly espresso = computed(() => isBrewQuantityFixed(this.data()));
  private readonly sets = computed(() => {
    this.version();
    return brewCardSetsOf(this.data());
  });

  /** Open while it shows the note, which has its place there. */
  protected readonly expanded = computed(() => {
    const sets = this.sets();
    return brewCardNoteShown(
      switchedOn(sets.visible_list_view_parameters, 'note'),
      sets,
    );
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
        note: (brew.note ?? '').trim(),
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
      note: exampleValue('note', this.t)?.shown ?? '',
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
      note: this.expanded() ? this.card().note : '',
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
