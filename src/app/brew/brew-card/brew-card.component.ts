import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { trophy } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';
import moment from 'moment';

import { Brew } from '../../../classes/brew/brew';
import { BrewSourceComponent } from '../../../components/brews/brew-source/brew-source.component';
import { GraphDisplayCardComponent } from '../../../components/graph-display-card/graph-display-card.component';
import {
  CardAction,
  CardActionsComponent,
} from '../../../components/ui/card-actions/card-actions.component';
import {
  CardFavouriteMarkComponent,
  CardRatingComponent,
} from '../../../components/ui/card-marks/card-marks.component';
import { CardValuesComponent } from '../../../components/ui/card-values/card-values.component';
import { ListRowComponent } from '../../../components/ui/list-row/list-row.component';
import { ThumbComponent } from '../../../components/ui/thumb/thumb.component';
import { BREW_DISPLAY_IMAGE_TYPE } from '../../../enums/brews/brewDisplayImageType';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { BrewBeanNames } from '../../../services/brewBeanNames/brew-bean-names';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { brewBar } from '../../../stores/brews/brew-action-rules';
import {
  BrewCardField,
  brewCardLabel,
  brewCardNoteShown,
  brewLevelFields,
  brewWhen,
} from '../../../stores/brews/brew-card-rules';
import {
  brewSource,
  shownForeignText,
} from '../../../stores/brews/brew-source-rules';
import { AppClock } from '../../../stores/core/app-clock';
import { CardLevel } from '../../../stores/core/card-level-rules';
import { ValueText } from '../../../stores/core/value-text';
import { spokenName } from '../../../stores/preparations/preparation-card-rules';
import { preparationPicture } from '../../../stores/preparations/preparation-rules';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { BrewLineComponent } from './brew-card-head';
import {
  brewCardText,
  brewCardValue,
  brewCardView,
  brewCardWords,
} from './brew-card-texts';

/** So much of the name of another app fits beside the values. */
const LONGEST_SOURCE = 24;

/** Height of the graph of an open card, without its box. */
const GRAPH_HEIGHT = 120;

/**
 * The card of a brew: the picture of its method, the beans as its name,
 * when and with what below, and the values of the view chosen for the list
 * (`level`): compact in one line below the title, standard with the recipe
 * in pairs, detailed with all of them. The rating and, for a favourite,
 * a heart only to look at stand at the end of the head, the arrow below
 * them. But for compact, a quiet line below the values names the app that
 * handed the brew over. Opened, up to four more values and the graph follow, then the heart
 * as a toggle · Edit · Repeat · "…" as the last line. A long press opens the sheet of "…". The button of the card
 * has a short name; the values follow it as a term–value list. Under a head
 * of its day the card shows only the time. The page carries out the actions.
 */
@Component({
  selector: 'app-brew-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './brew-card.component.scss',
  host: {
    '[attr.data-brew]': 'brew().config.uuid',
    '[class.lifted]': 'menuOpen()',
  },
  imports: [
    TranslatePipe,
    BrewLineComponent,
    BrewSourceComponent,
    CardFavouriteMarkComponent,
    CardRatingComponent,
    IonIcon,
    ListRowComponent,
    CardActionsComponent,
    CardValuesComponent,
    ThumbComponent,
    GraphDisplayCardComponent,
  ],
  template: `
    <app-list-row
      objectCard
      valuesRead
      [line]="level() !== 'compact'"
      [titleLines]="level() === 'detailed' ? 2 : 1"
      [tileAtLargeText]="false"
      [title]="name()"
      [subtitle]="subtitle()"
      [said]="said()"
      [expanded]="expanded()"
      [panelId]="panelId()"
      (toggled)="toggled.emit()"
      (held)="more.emit()"
    >
      <app-thumb
        bqLead
        size="small"
        [icon]="picture().icon"
        [image]="picture().image"
        [photo]="photo()"
      />
      @if (best()) {
        <ion-icon bqMarks class="best" name="trophy" aria-hidden="true" />
      }
      @if (view().rating; as rating) {
        <app-card-rating bqRating [rating]="rating" />
      }
      @if (brew().favourite) {
        <app-card-favourite-mark bqMarks />
      }
      @if (view().line; as line) {
        <app-brew-line bqLine [line]="line" />
      }
      @if (view().cells.length > 0) {
        <app-card-values bqValues [values]="view().cells" />
      }
      @if (source(); as app) {
        <app-brew-source bqValues class="source" [app]="app" />
      }
      <!-- One element per block: only so does it reach its slot, 16 apart. -->
      @if (view().more.length > 0) {
        <app-card-values bqExtra [values]="view().more" />
      }
      @if (expanded() && brew().flow_profile) {
        <graph-display-card
          bqExtra
          class="graph"
          [chartHeight]="graphHeight"
          [flowProfilePath]="brew().flow_profile"
          [flowProfileRevision]="brew().config.rev"
        />
      }
      @if (expanded()) {
        <app-card-actions
          [actions]="bar"
          [name]="actionsName()"
          [menuOpen]="menuOpen()"
          [favourite]="!!brew().favourite"
          (favouriteToggled)="favourite.emit()"
          (action)="action.emit($event)"
          (more)="more.emit()"
        />
      }
    </app-list-row>
  `,
})
export class BrewCardComponent {
  private readonly settings = inject(SettingsStore).settings;
  private readonly beanNames = inject(BrewBeanNames);
  private readonly t = appText();

  /** A new instance after every change of the brew or what it names. */
  public readonly brew = input.required<Brew>();
  /** The view of the list: which values show closed and opened. */
  public readonly level = input<CardLevel>('standard');
  public readonly expanded = input(false);
  /** Under a head of its day: the line below the title shows only the time. */
  public readonly timeOnly = input(false);
  public readonly menuOpen = input(false);
  public readonly toggled = output<void>();
  /** A button of an opened card: its role. */
  public readonly action = output<string>();
  /** "…" of an opened card, or a long press on the card. */
  public readonly more = output<void>();
  /** The heart of the opened card was tapped. */
  public readonly favourite = output<void>();

  protected readonly graphHeight = GRAPH_HEIGHT;
  protected readonly bar: CardAction[] = brewBar().map((entry) => ({
    id: entry.role,
    label: entry.translationKey,
  }));

  private readonly language = appLanguage();

  private readonly preparation = computed(() => this.brew().getPreparation());
  private readonly espresso = computed(
    () => this.preparation().style_type === PREPARATION_STYLE_TYPE.ESPRESSO,
  );

  /** The names and shares of the beans, as the menu names the brew. */
  private readonly beans = computed(() =>
    this.beanNames.view(
      this.brew(),
      this.beanNames.textsOf(this.t, this.dateFormat(), this.language()),
    ),
  );
  protected readonly name = computed(
    () => this.beans().name || this.t('BREW_CARD_NO_BEAN'),
  );
  protected readonly panelId = computed(
    () => `brew-${this.brew().config.uuid}-actions`,
  );
  private readonly dateFormat = computed(() => this.settings().date_format);
  private readonly today = inject(AppClock).today;
  /**
   * ["Today", "08:14"], following the day, the date format and the language;
   * empty for an imported brew without a time.
   */
  private readonly whenParts = computed(() => {
    const { date, time } = brewWhen(
      this.brew().config.unix_timestamp,
      this.dateFormat(),
      this.t,
      this.language(),
      moment(this.today()),
    );
    return time ? [date, time] : [];
  });
  private readonly when = computed(() => this.whenParts().join(' · '));
  /** "Kiambu AA, Today · 08:14": names the heart, the bar and "…". */
  protected readonly actionsName = computed(() =>
    [this.name(), this.when()].filter((part) => !!part).join(', '),
  );
  /** "Today 08:14 · V60", under the head of its day "08:14 · V60". */
  protected readonly subtitle = computed(() => {
    const parts = this.whenParts();
    return [
      this.timeOnly() ? parts[1] : parts.join(' '),
      this.preparation().name,
    ].filter((part) => !!part);
  });

  protected readonly picture = computed(() =>
    preparationPicture(this.preparation().type),
  );
  /** A photo of the brew or of its bean, where the settings show one. */
  protected readonly photo = computed((): string | undefined => {
    const brew = this.brew();
    switch (this.settings().brew_display_image_type) {
      case BREW_DISPLAY_IMAGE_TYPE.BREW:
        return brew.attachments?.[0];
      case BREW_DISPLAY_IMAGE_TYPE.BEAN:
        return brew.getBean()?.attachments?.[0];
      default:
        return undefined;
    }
  });

  protected readonly best = computed(
    () => !!this.settings().best_brew && !!this.brew().best_brew,
  );

  // Each a part of the settings, so a change elsewhere in them leaves the
  // values of the cards as they are.
  private readonly templateForm = computed(
    () => this.settings().manage_parameters,
  );
  private readonly templateCard = computed(
    () => this.settings().visible_list_view_parameters,
  );
  private readonly templateViews = computed(() => this.settings().card_view);

  /** The fields of the form and the views of the card: of the method, or of the template. */
  private readonly sets = computed(() => {
    const preparation = this.preparation();
    return preparation.use_custom_parameters
      ? preparation
      : {
          manage_parameters: this.templateForm(),
          visible_list_view_parameters: this.templateCard(),
          card_view: this.templateViews(),
        };
  });

  private readonly fields = computed(() => {
    const brew = this.brew();
    return brewLevelFields(
      this.sets(),
      this.level(),
      (field) => this.textOf(brew, field) !== undefined,
      this.espresso(),
    );
  });

  private readonly note = computed(() => {
    const sets = this.sets();
    return brewCardNoteShown(!!sets.visible_list_view_parameters?.note, sets)
      ? (this.brew().note ?? '').trim()
      : '';
  });

  /** "Kiambu AA 9 g, Guji 9 g" of a brew of several beans. */
  private readonly shares = computed(() => this.beans().sharesText);

  /** The app that handed the brew over, '' for none. */
  protected readonly source = computed(() =>
    this.level() === 'compact'
      ? ''
      : shownForeignText(
          brewSource(this.brew().customInformation?.imported)?.app,
          LONGEST_SOURCE,
        ),
  );

  /** What the card shows in its view: rating, line, cells. */
  protected readonly view = computed(() => {
    const brew = this.brew();
    const espresso = this.espresso();
    return brewCardView({
      level: this.level(),
      fields: this.fields(),
      expanded: this.expanded(),
      espresso,
      value: (field) =>
        brewCardValue(
          field,
          this.t(brewCardLabel(field, espresso)),
          this.textOf(brew, field),
        ),
      t: this.t,
      note: this.note(),
      shares: this.shares(),
    });
  });

  /** Said after the name: when, with what; the values follow as a list. */
  protected readonly said = computed(() => {
    const name = spokenName([
      this.when(),
      this.preparation().name,
      this.best() ? this.t('POPOVER_BEST_BREW') : undefined,
      this.brew().favourite ? this.t('CARD_IS_FAVOURITE') : undefined,
      this.brew().isArchived()
        ? this.t('PREPARATION_LIST_IN_ARCHIVE')
        : undefined,
    ]);
    return name ? `, ${name}` : '';
  });

  public constructor() {
    addIcons({ trophy });
  }

  /** How the card writes its values, in the app language. */
  private readonly words = brewCardWords(this.settings, this.language, this.t);

  /** A value in words; undefined where the brew has none. */
  private textOf(brew: Brew, field: BrewCardField): ValueText | undefined {
    return brewCardText(brew, field, this.espresso(), this.words());
  }
}
