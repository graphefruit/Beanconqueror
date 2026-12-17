import { NgTemplateOutlet } from '@angular/common';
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
import { heart, heartOutline, trophy } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { Brew } from '../../../classes/brew/brew';
import { GraphDisplayCardComponent } from '../../../components/graph-display-card/graph-display-card.component';
import {
  CardAction,
  CardActionsComponent,
} from '../../../components/ui/card-actions/card-actions.component';
import { ListRowComponent } from '../../../components/ui/list-row/list-row.component';
import { ThumbComponent } from '../../../components/ui/thumb/thumb.component';
import { BREW_DISPLAY_IMAGE_TYPE } from '../../../enums/brews/brewDisplayImageType';
import { brewQuantityTypeName } from '../../../enums/brews/brewQuantityTypes';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { brewBar } from '../../../stores/brews/brew-action-rules';
import {
  BrewCardField,
  brewCardLabel,
  brewCardNoteShown,
  brewLevelFields,
} from '../../../stores/brews/brew-card-rules';
import { CardLevel } from '../../../stores/core/card-level-rules';
import { numberText } from '../../../stores/core/number-text';
import { shownBurrName } from '../../../stores/mills/burr-rules';
import { spokenName } from '../../../stores/preparations/preparation-card-rules';
import { preparationPicture } from '../../../stores/preparations/preparation-rules';
import { ratingAsStars } from '../../../stores/settings/settings-view-rules';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { BrewMenu } from '../brew-menu';

/** A value of the card in words. */
interface CardValue {
  readonly field: BrewCardField;
  readonly label: string;
  readonly text: string;
}

/** `text()` for a value above 0, else ''. */
function positive(value: number, text: () => string): string {
  return value > 0 ? text() : '';
}

/** The text without its spaces at the ends; '' for none. */
function filled(value: string | undefined): string {
  return (value ?? '').trim();
}

/** Height of the graph of an open card, without its box (V5 T1). */
const GRAPH_HEIGHT = 120;

/**
 * The card of a brew (V5 T1): the picture of its method, the beans as its
 * name, when and with what below, and the values of the view chosen for the
 * list (`level`); the heart in the rating cell is a button of its own, away
 * from the arrow of the head.
 * Opened, up to four more values, the note and the graph follow, then
 * Edit · Repeat · "…" as the last line. A long press opens the sheet of "…".
 * The page carries out the actions.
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
    NgTemplateOutlet,
    TranslatePipe,
    IonIcon,
    ListRowComponent,
    CardActionsComponent,
    ThumbComponent,
    GraphDisplayCardComponent,
  ],
  template: `
    <app-list-row
      [title]="name()"
      [subtitle]="subtitle()"
      [said]="said()"
      [expanded]="expanded()"
      [panelId]="panelId()"
      [valuesHidden]="false"
      (toggled)="toggled.emit()"
      (held)="more.emit()"
    >
      <app-thumb
        bqLead
        [icon]="picture().icon"
        [image]="picture().image"
        [photo]="photo()"
      />
      <div bqValues class="grid">
        @if (!hasRating()) {
          <div class="cell">
            <span class="label" aria-hidden="true"></span>
            <span class="value">
              <ng-container [ngTemplateOutlet]="marks" />
            </span>
          </div>
        }
        @for (value of short(); track value.field) {
          <div class="cell">
            <span class="label" aria-hidden="true">{{ value.label }}</span>
            <span class="value">
              <span aria-hidden="true">{{ value.text }}</span>
              @if (value.field === 'rating') {
                <ng-container [ngTemplateOutlet]="marks" />
              }
            </span>
          </div>
        }
      </div>
      <!-- One element per block: only so does it reach its slot, 16 apart. -->
      @if (expanded() && extra().length > 0) {
        <div bqExtra class="grid" aria-hidden="true">
          @for (value of extra(); track value.field) {
            <div class="cell">
              <span class="label">{{ value.label }}</span>
              <span class="value">{{ value.text }}</span>
            </div>
          }
        </div>
      }
      @if (expanded() && note()) {
        <p bqExtra class="note">
          <span class="visually-hidden"
            >{{ 'BREW_DATA_NOTES' | translate }}: </span
          >{{ note() }}
        </p>
      }
      @if (expanded() && brew().flow_profile) {
        <graph-display-card
          bqExtra
          class="graph"
          [chartHeight]="graphHeight"
          [flowProfilePath]="brew().flow_profile"
        />
      }
      @if (expanded()) {
        <app-card-actions
          [actions]="bar"
          [name]="actionsName()"
          [menuOpen]="menuOpen()"
          (action)="action.emit($event)"
          (more)="more.emit()"
        />
      }
    </app-list-row>
    <ng-template #marks>
      <button
        type="button"
        class="heart"
        [attr.aria-pressed]="!!brew().favourite"
        [attr.aria-label]="
          'BREW_CARD_FAVOURITE' | translate: { name: actionsName() }
        "
        (click)="favourite.emit()"
      >
        <ion-icon
          [name]="brew().favourite ? 'heart' : 'heart-outline'"
          aria-hidden="true"
        />
      </button>
      @if (best()) {
        <ion-icon class="best" name="trophy" aria-hidden="true" />
      }
    </ng-template>
  `,
})
export class BrewCardComponent {
  private readonly settings = inject(SettingsStore).settings;
  private readonly menu = inject(BrewMenu);
  private readonly t = appText();

  /** A new instance after every change of the brew or what it names. */
  public readonly brew = input.required<Brew>();
  /** The view of the list: which values show closed and opened. */
  public readonly level = input<CardLevel>('standard');
  public readonly expanded = input(false);
  public readonly menuOpen = input(false);
  public readonly toggled = output<void>();
  /** A button of an opened card: its role. */
  public readonly action = output<string>();
  /** "…" of an opened card, or a long press on the card. */
  public readonly more = output<void>();
  /** The heart was tapped. */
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

  protected readonly name = computed(() => {
    this.language();
    return this.menu.nameOf(this.brew());
  });
  protected readonly panelId = computed(
    () => `brew-${this.brew().config.uuid}-actions`,
  );
  private readonly when = computed(() => {
    this.language();
    return this.menu.whenOf(this.brew());
  });
  /** "Kiambu AA, Today · 08:14": names the heart, the bar and "…". */
  protected readonly actionsName = computed(
    () => `${this.name()}, ${this.when()}`,
  );
  /** "Today 08:14 · V60". */
  protected readonly subtitle = computed(() =>
    [this.when().replace(' · ', ' '), this.preparation().name].filter(
      (part) => !!part,
    ),
  );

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
  private readonly ratingScale = computed(() => this.settings().brew_rating);
  private readonly ratingSteps = computed(
    () => this.settings().brew_rating_steps,
  );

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
      (field) => this.textOf(brew, field) !== '',
      this.espresso(),
    );
  });

  protected readonly short = computed(() => this.values(this.fields().short));
  protected readonly extra = computed(() => this.values(this.fields().more));
  protected readonly hasRating = computed(() =>
    this.fields().short.includes('rating'),
  );
  protected readonly note = computed(() => {
    const sets = this.sets();
    return brewCardNoteShown(!!sets.visible_list_view_parameters?.note, sets)
      ? (this.brew().note ?? '').trim()
      : '';
  });

  /** Said after the name: when, with what, the values in words. */
  protected readonly said = computed(() => {
    const brew = this.brew();
    const parts = [
      this.when(),
      this.preparation().name,
      this.best() ? this.t('POPOVER_BEST_BREW') : undefined,
      // The star is a picture of the scale, not a word.
      ...[...this.short(), ...(this.expanded() ? this.extra() : [])].map(
        (value) => `${value.label} ${value.text.replace('★ ', '')}`,
      ),
      brew.isArchived() ? this.t('PREPARATION_LIST_IN_ARCHIVE') : undefined,
    ];
    const name = spokenName(parts);
    return name ? `, ${name}` : '';
  });

  public constructor() {
    addIcons({ heart, heartOutline, trophy });
  }

  private values(fields: readonly BrewCardField[]): CardValue[] {
    const brew = this.brew();
    return fields.map((field) => ({
      field,
      label: this.t(brewCardLabel(field, this.espresso())),
      text: this.textOf(brew, field),
    }));
  }

  private number(value: number, max = 2): string {
    return numberText(value, this.language(), { max });
  }

  /** "250 g", "36 ml"; '' for none. */
  private amount([value, type]: readonly [number, string]): string {
    const unit = brewQuantityTypeName(type) === 'ml' ? 'ml' : 'g';
    return value > 0 ? `${this.number(value)} ${unit}` : '';
  }

  /** A value in words; '' where the brew has none. */
  private textOf(brew: Brew, field: BrewCardField): string {
    return this.formats[field](brew);
  }

  /** The brew quantity, of an espresso the beverage; and the other one. */
  private quantities(
    brew: Brew,
  ): Record<'quantity' | 'other', readonly [number, string]> {
    const water = [brew.brew_quantity, brew.brew_quantity_type] as const;
    const beverage = [
      brew.brew_beverage_quantity,
      brew.brew_beverage_quantity_type,
    ] as const;
    return this.espresso()
      ? { quantity: beverage, other: water }
      : { quantity: water, other: beverage };
  }

  private readonly formats: Readonly<
    Record<BrewCardField, (brew: Brew) => string>
  > = {
    rating: (brew) => positive(brew.rating, () => this.ratingText(brew.rating)),
    grind_weight: (brew) =>
      positive(brew.grind_weight, () => this.grams(brew.grind_weight)),
    quantity: (brew) => this.amount(this.quantities(brew).quantity),
    ratio: (brew) =>
      brew.grind_weight > 0 && this.quantities(brew).quantity[0] > 0
        ? brew.getBrewRatio()
        : '',
    brew_time: (brew) =>
      positive(brew.brew_time, () => brew.getFormattedTotalCoffeeBrewTime()),
    grind_size: (brew) => this.grindText(brew),
    brew_temperature: (brew) =>
      positive(brew.brew_temperature, () => this.number(brew.brew_temperature)),
    tds: (brew) => positive(brew.tds, () => `${this.number(brew.tds)} %`),
    ey: (brew) => {
      const ey =
        brew.tds > 0 && brew.brew_beverage_quantity > 0
          ? Number(brew.getExtractionYield())
          : NaN;
      // Without a dose the yield is no number.
      return Number.isFinite(ey) ? `${this.number(ey)} %` : '';
    },
    mill: (brew) => (filled(brew.mill) ? filled(brew.getMill()?.name) : ''),
    coffee_first_drip_time: (brew) =>
      positive(brew.coffee_first_drip_time, () =>
        brew.getFormattedTotalCoffeeFirstDripTime(),
      ),
    coffee_blooming_time: (brew) =>
      positive(brew.coffee_blooming_time, () =>
        brew.getFormattedTotalCoffeeBloomingTime(),
      ),
    other_quantity: (brew) => this.amount(this.quantities(brew).other),
    bean_weight_in: (brew) =>
      positive(brew.bean_weight_in, () => this.grams(brew.bean_weight_in)),
    mill_timer: (brew) =>
      positive(brew.mill_timer, () => brew.getFormattedTotalMillTimerTime()),
    water: (brew) => (filled(brew.water) ? filled(brew.getWater()?.name) : ''),
    pressure_profile: (brew) => filled(brew.pressure_profile),
    vessel: (brew) => filled(brew.getVessel()?.name),
    coffee_type: (brew) => filled(brew.coffee_type),
    coffee_concentration: (brew) => filled(brew.coffee_concentration),
    method_of_preparation_tool: (brew) =>
      brew.method_of_preparation_tools
        .map((uuid) => brew.getPreparationToolName(uuid))
        .filter((tool) => !!tool)
        .join(', '),
    bean_age_by_brew_date: (brew) =>
      brew.getBean()?.roastingDate ? String(brew.getCalculatedBeanAge()) : '',
    brew_temperature_time: (brew) =>
      positive(brew.brew_temperature_time, () =>
        brew.getFormattedTotalCoffeeTemperatureTime(),
      ),
  };

  private grams(value: number): string {
    return `${this.number(value)} g`;
  }

  /** "★ 4,5" on a scale of five stars, else "8/10". */
  private ratingText(rating: number): string {
    const value = this.number(rating);
    return ratingAsStars(this.ratingScale(), this.ratingSteps())
      ? `★ ${value}`
      : `${value}/${this.number(this.ratingScale(), 0)}`;
  }

  /** "24 · Comandante red clix @ 800", as the card showed it. */
  private grindText(brew: Brew): string {
    const size = (brew.grind_size ?? '').trim();
    const burr = size ? shownBurrName(brew.getMill(), brew) : '';
    const speed =
      brew.mill_speed > 0 ? `@ ${this.number(brew.mill_speed)}` : '';
    return [size, burr ? `· ${burr}` : '', speed]
      .filter((part) => !!part)
      .join(' ');
  }
}
