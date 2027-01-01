import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { checkmarkCircleOutline, chevronForwardOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { CardRatingComponent } from '../../../components/ui/card-marks/card-marks.component';
import {
  CardValue,
  CardValuesComponent,
} from '../../../components/ui/card-values/card-values.component';
import { largeTextOfApp } from '../../../components/ui/cell-grid/large-text';
import { DetailGroupComponent } from '../../../components/ui/detail/detail-group.component';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { BeanStore } from '../../../stores/beans/bean.store';
import { toLegacyBrew } from '../../../stores/brews/brew-overview.store';
import { grindUnitOf } from '../../../stores/brews/field-view-rules';
import { DeepReadonly } from '../../../stores/core/read-only';
import {
  amountValue,
  durationText,
  grindText,
  ratioText,
  ValueText,
} from '../../../stores/core/value-text';
import { grindScaleOf, shownGrind } from '../../../stores/mills/grind-scale';
import { MillStore } from '../../../stores/mills/mill.store';
import { spokenName } from '../../../stores/preparations/preparation-card-rules';
import {
  SuccessFacts,
  successFacts,
} from '../../../stores/preparations/preparation-detail-rules';
import { styleOf } from '../../../stores/preparations/preparation-type-rules';
import { preparationDetailTexts } from './preparation-detail-texts';

/**
 * "Last success" in the detail of a method: the bean, when it was brewed and its stars,
 * below them the recipe, the time and the grind size in three places. A tap opens the brew.
 */
@Component({
  selector: 'app-preparation-success',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    CardRatingComponent,
    CardValuesComponent,
    DetailGroupComponent,
    IonIcon,
  ],
  host: { '[class.large]': 'large()' },
  styleUrl: './preparation-success.component.scss',
  template: `
    <app-detail-group
      rows
      icon="checkmark-circle-outline"
      data-group="success"
      [headingLevel]="2"
      [lined]="false"
      [heading]="'PREPARATION_DETAIL_SUCCESS' | translate"
    >
      <!-- What is shown is not the name: a screen reader hears no "·". The
        button covers the card and holds only its name. -->
      <div class="success">
        <div class="brew" aria-hidden="true">
          <span class="words">
            <span class="name">{{ card().bean }}</span>
            <span class="when">{{ card().when }}</span>
          </span>
          <app-card-rating [rating]="card().rating" />
          <ion-icon class="arrow" name="chevron-forward-outline" />
        </div>
        <app-card-values
          aria-hidden="true"
          stackable
          [places]="3"
          [values]="card().values"
        />
        <button type="button" class="open" (click)="openBrew()">
          <span class="visually-hidden">{{ card().said }}</span>
        </button>
      </div>
    </app-detail-group>
  `,
})
export class PreparationSuccessComponent {
  private readonly beans = inject(BeanStore);
  private readonly mills = inject(MillStore);
  private readonly uiBrewHelper = inject(UIBrewHelper);
  private readonly texts = preparationDetailTexts();

  public readonly preparation = input.required<DeepReadonly<IPreparation>>();
  /** The brew as it is stored. */
  public readonly brew = input.required<Record<string, unknown>>();

  protected readonly large = largeTextOfApp();
  private readonly espresso = computed(
    () => styleOf(this.preparation()) === PREPARATION_STYLE_TYPE.ESPRESSO,
  );

  protected readonly card = computed(() => {
    const facts = successFacts(this.brew(), this.espresso());
    const bean =
      this.beans.entries().find((entry) => entry.config.uuid === facts.bean)
        ?.name ?? '';
    const when = [
      facts.at === undefined ? '' : this.texts.when(facts.at),
      this.preparation().name,
    ].filter((part) => part !== '');
    const values = [this.recipe(facts), this.time(facts), this.grind(facts)];
    const rating = this.texts.stars(facts.rating, {
      stars: 'PREPARATION_DETAIL_RATING_SAY',
      points: 'PREPARATION_DETAIL_SUCCESS_RATING_POINTS_SCREEN_READER',
    });
    return {
      bean,
      when: when.join(' · '),
      values,
      rating,
      said: spokenName([
        bean,
        ...when,
        ...values.map((value) => value.spoken ?? ''),
        rating.spoken,
      ]),
    };
  });

  /**
   * "15 → 250 g" over "1 : 16.7"; of an espresso what came out. Where one of the two
   * is missing, the other over its name.
   */
  private recipe({ dose, water }: SuccessFacts): CardValue {
    const language = this.texts.language();
    const [coffee, out] = [dose, water].map((grams) =>
      amountValue(grams, 'g', language, 1),
    );
    const ratio = ratioText(dose, water, language, this.texts.t);
    if (coffee && out && ratio) {
      return {
        key: 'recipe',
        label: ratio.shown,
        shown: `${coffee.figure.number} → ${out.shown}`,
        parts: [
          { shown: '', figure: { number: coffee.figure.number, unit: '' } },
          { shown: out.shown, figure: out.figure },
        ],
        joint: '→',
        spoken: this.texts.t(
          this.espresso()
            ? 'PREPARATION_DETAIL_SUCCESS_BEVERAGE_SCREEN_READER'
            : 'PREPARATION_DETAIL_SUCCESS_WATER_SCREEN_READER',
          {
            coffeeAmount: coffee.spoken,
            drinkAmount: out.spoken,
            ratio: ratio.spoken,
          },
        ),
      };
    }
    return this.place(
      'recipe',
      coffee
        ? 'BREW_CARD_GRIND_WEIGHT'
        : this.espresso()
          ? 'BREW_CARD_BEVERAGE'
          : 'BREW_CARD_AMOUNT',
      coffee ?? out,
    );
  }

  private time({ seconds }: SuccessFacts): CardValue {
    const time = durationText(
      seconds,
      0,
      0,
      this.texts.language(),
      this.texts.t,
    );
    return this.place(
      'time',
      'PREPARATION_DETAIL_TIME',
      time && {
        ...time,
        figure: { number: time.shown, unit: seconds < 3600 ? 'min' : '' },
      },
    );
  }

  private grind({ grind, mill: uuid }: SuccessFacts): CardValue {
    const mill = this.mills.entries().find((one) => one.config.uuid === uuid);
    const grindScale = grindScaleOf(mill);
    const text = grindText(grind, mill, this.texts.language(), this.texts.t);
    return this.place(
      'grind',
      'PREPARATION_DETAIL_GRIND',
      text?.figure
        ? {
            ...text,
            figure: {
              number: shownGrind(grind, grindScale, this.texts.language()),
              unit: grindUnitOf(grind, { t: this.texts.t, grindScale }) ?? '',
            },
          }
        : text,
    );
  }

  /** A value over its label; its place stays free without one. */
  private place(
    key: string,
    labelKey: string,
    value: ValueText | undefined,
  ): CardValue {
    const label = this.texts.t(labelKey);
    return {
      key,
      label,
      shown: value?.shown ?? '',
      figure: value?.figure,
      spoken: value && `${label} ${value.spoken}`,
    };
  }

  public constructor() {
    addIcons({ checkmarkCircleOutline, chevronForwardOutline });
  }

  protected async openBrew(): Promise<void> {
    await this.uiBrewHelper.detailBrew(toLegacyBrew(this.brew()));
  }
}
