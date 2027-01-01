import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
} from '@angular/core';

import { IonButton, IonItem } from '@ionic/angular';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { ChoiceRowComponent } from '../../../components/ui/choice-row/choice-row.component';
import { ChoiceOption } from '../../../components/ui/choice-sheet/choice-sheet.component';
import { StepperComponent } from '../../../components/ui/stepper/stepper.component';
import { Announcer } from '../../../services/a11y/announcer.service';
import { focusAfterRender } from '../../../services/a11y/focus-when-shown';
import { appLanguage } from '../../../services/i18n/app-language';
import { UIBeanStorage } from '../../../services/uiBeanStorage';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { numberText } from '../../../stores/core/number-text';
import {
  RATING_MAX_BOUNDS,
  RATING_SCALES,
  RATING_STEPS,
  ratingBounds,
  RatingBounds,
  ratingDisplay,
  RatingKind,
  ratingPatch,
  ratingsAbove,
  ratingSample,
  RatingScale,
  ratingScaleOf,
} from '../../../stores/settings/settings-view-rules';
import { announceStep, openChoice } from '../group/open-choice';
import { SettingsEditor } from '../settings-editor';

const SCALE_KEYS: Readonly<Record<RatingScale, string>> = {
  stars5: 'SETTINGS_RATING.STARS_5',
  stars5Half: 'SETTINGS_RATING.STARS_5_HALF',
  points10: 'SETTINGS_RATING.POINTS_10',
  points100: 'SETTINGS_RATING.POINTS_100',
  custom: 'SETTINGS_RATING.CUSTOM',
};

const TEXTS: Readonly<
  Record<RatingKind, { id: string; label: string; above: string }>
> = {
  brew: {
    id: 'brew',
    label: 'PAGE_SETTINGS_BREW_RATING',
    above: 'SETTINGS_RATING.BREWS_ABOVE',
  },
  bean: {
    id: 'beans',
    label: 'PAGE_SETTINGS_BEAN_RATING',
    above: 'SETTINGS_RATING.BEANS_ABOVE',
  },
};

/** How long a lowered maximum rests before it is stored or asked about, so not at every step. */
export const ASK_AFTER_MS = 900;

/**
 * A lower scale on its way: a maximum until it rests, one that hides ratings until the answer.
 * Nothing is stored until then.
 */
interface Lowering {
  readonly bounds: RatingBounds;
  /** How many entries are rated above it. */
  readonly count: number;
  /** What was changed; the question stands below it. */
  readonly from: 'scale' | 'max';
}

/**
 * The rating scale of brews or beans as one choice (5 stars, 5 stars with
 * halves, 10 points, 100 points, custom) instead of a maximum and a step.
 * Lowering it asks first when entries are rated above the new maximum, a maximum
 * that is stepped down only once it rests; their ratings stay stored and are
 * shown as above the scale.
 */
@Component({
  selector: 'app-rating-scale',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    TranslatePipe,
    ChoiceRowComponent,
    StepperComponent,
    IonItem,
    IonButton,
  ],
  template: `
    <ion-item>
      <app-choice-row
        [controlId]="texts().id + '.rating'"
        [label]="texts().label | translate"
        [valueLabel]="scaleKey() | translate"
        [description]="shownAs()"
        [describedFrom]="asked()?.from === 'scale' ? warningId() : null"
        (opened)="chooseScale()"
      />
    </ion-item>
    @if (asked()?.from === 'scale') {
      <ng-container [ngTemplateOutlet]="question" />
    }
    @if (showCustom()) {
      <ion-item>
        <div class="bq-stepper-row">
          <span class="bq-stepper-label">{{
            'SETTINGS_RATING.MAX' | translate
          }}</span>
          <app-stepper
            [controlId]="texts().id + '.ratingMax'"
            [label]="'SETTINGS_RATING.MAX' | translate"
            [value]="shownBounds().max"
            [min]="maxBounds.min"
            [max]="maxBounds.max"
            [step]="maxBounds.step"
            (valueChange)="changeMax($event)"
            (announce)="announce($event)"
          />
        </div>
      </ion-item>
      <!-- Below its stepper, which stays under the finger. -->
      @if (asked()?.from === 'max') {
        <ng-container [ngTemplateOutlet]="question" />
      }
      <ion-item>
        <app-choice-row
          [controlId]="texts().id + '.ratingSteps'"
          [label]="'PAGE_SETTINGS_BREW_RATING_STEPS' | translate"
          [valueLabel]="stepText()"
          (opened)="chooseStep()"
        />
      </ion-item>
    }
    <ng-template #question>
      <ion-item>
        <div class="pending">
          <p [id]="warningId()">{{ warning() }}</p>
          <div class="bq-btnline">
            <ion-button
              class="bq-secondary"
              fill="outline"
              (click)="answer(true)"
            >
              {{
                'SETTINGS_RATING.LOWER_TO'
                  | translate: { max: shownBounds().max }
              }}
            </ion-button>
            <ion-button class="bq-text" fill="clear" (click)="answer(false)">
              {{ 'CANCEL' | translate }}
            </ion-button>
          </div>
        </div>
      </ion-item>
    </ng-template>
  `,
  styles: `
    :host {
      display: block;
    }

    .pending {
      width: 100%;
      padding-block: var(--bq-space-3) var(--bq-section-after);
    }

    .pending p {
      margin: 0 0 calc(var(--bq-space-1) * 2.5);
      line-height: 1.4;
    }

    /* The answers share the line while both fit it. */
    .pending .bq-btnline ion-button {
      --padding-start: calc(var(--bq-space-1) * 2.5);
      --padding-end: calc(var(--bq-space-1) * 2.5);
      flex: 1 1 0;
      min-width: fit-content;
      min-height: max(var(--bq-touch-target), 1.75rem);
      font-size: var(--bq-type-group);
    }
  `,
})
export class RatingScaleComponent {
  private readonly translate = inject(TranslateService);
  private readonly language = appLanguage();
  private readonly brews = inject(UIBrewStorage);
  private readonly beans = inject(UIBeanStorage);
  private readonly announcer = inject(Announcer);
  private readonly openChoice = openChoice();
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  public readonly kind = input.required<RatingKind>();

  protected readonly announce = announceStep();
  protected readonly maxBounds = RATING_MAX_BOUNDS;
  private readonly editor = new SettingsEditor();
  private readonly customChosen = signal(false);
  private readonly lowering = signal<Lowering | null>(null);
  private readonly rested = signal(false);
  private restTimer: ReturnType<typeof setTimeout> | undefined;
  /** What the question is about, once it is asked. */
  protected readonly asked = computed(() =>
    this.rested() ? this.lowering() : null,
  );

  protected readonly texts = computed(() => TEXTS[this.kind()]);
  protected readonly bounds = computed(() =>
    ratingBounds(this.editor.settings(), this.kind()),
  );
  /**
   * "Custom" once chosen, so its maximum and step stay open while they are
   * changed, even through values that make up a scale to choose.
   */
  private readonly scale = computed(() =>
    this.customChosen() ? 'custom' : ratingScaleOf(this.bounds()),
  );
  protected readonly scaleKey = computed(() => SCALE_KEYS[this.scale()]);
  protected readonly showCustom = computed(() => this.scale() === 'custom');
  /** With the lower maximum that is not confirmed yet. */
  protected readonly shownBounds = computed(
    () => this.lowering()?.bounds ?? this.bounds(),
  );
  protected readonly warningId = computed(
    () => `${this.texts().id}.ratingWarning`,
  );
  protected readonly stepText = computed(() => this.number(this.bounds().step));
  /** A scale that was chosen shows once it is confirmed, a maximum at once. */
  protected readonly shownAs = computed(() =>
    this.sampleText(
      this.lowering()?.from === 'max' ? this.shownBounds() : this.bounds(),
    ),
  );
  protected readonly warning = computed((): string => {
    const lowering = this.lowering();
    return lowering === null
      ? ''
      : (this.translate.instant(this.texts().above, {
          max: this.number(lowering.bounds.max),
          count: lowering.count,
        }) as string);
  });

  public constructor() {
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.restTimer);
      void this.storeHarmless();
    });
  }

  protected async chooseScale(): Promise<void> {
    const options: ChoiceOption<RatingScale>[] = [
      ...(Object.keys(RATING_SCALES) as Exclude<RatingScale, 'custom'>[]).map(
        (scale) => ({
          value: scale,
          label: SCALE_KEYS[scale],
          hint: this.sampleText(RATING_SCALES[scale]),
        }),
      ),
      { value: 'custom', label: SCALE_KEYS.custom },
    ];
    const chosen = await this.openChoice(
      this.translate.instant(this.texts().label),
      options,
      this.scale(),
    );
    if (chosen === undefined) {
      return;
    }
    this.customChosen.set(chosen === 'custom');
    if (chosen !== 'custom') {
      await this.propose(RATING_SCALES[chosen], 'scale');
    }
  }

  protected async chooseStep(): Promise<void> {
    const step = await this.openChoice(
      this.translate.instant('PAGE_SETTINGS_BREW_RATING_STEPS'),
      RATING_STEPS.map((value) => ({ value, label: this.number(value) })),
      this.bounds().step,
    );
    if (step !== undefined) {
      this.lowering.update(
        (lowering) =>
          lowering && { ...lowering, bounds: { ...lowering.bounds, step } },
      );
      await this.editor.change(
        ratingPatch(this.kind(), { max: this.bounds().max, step }),
      );
    }
  }

  protected async changeMax(max: number | null): Promise<void> {
    if (max !== null) {
      await this.propose({ max, step: this.bounds().step }, 'max');
    }
  }

  /** The question is gone then, so the focus goes on to what was changed. */
  protected async answer(lower: boolean): Promise<void> {
    const lowering = this.asked();
    if (lowering === null) {
      return;
    }
    clearTimeout(this.restTimer);
    this.lowering.set(null);
    focusAfterRender(this.injector, () =>
      this.host.nativeElement.querySelector<HTMLElement>(
        lowering.from === 'max'
          ? 'app-stepper button'
          : 'app-choice-row button',
      ),
    );
    if (lower) {
      await this.editor.change(ratingPatch(this.kind(), lowering.bounds));
    }
  }

  /** Stores the scale, or first asks when it hides ratings above it. */
  private async propose(
    bounds: RatingBounds,
    from: Lowering['from'],
  ): Promise<void> {
    clearTimeout(this.restTimer);
    const count =
      bounds.max < this.bounds().max
        ? ratingsAbove(
            this.kind() === 'brew'
              ? this.brews.getRawEntries()
              : this.beans.getRawEntries(),
            bounds.max,
          )
        : 0;
    if (count === 0 && !(from === 'max' && bounds.max < this.bounds().max)) {
      this.lowering.set(null);
      await this.editor.change(ratingPatch(this.kind(), bounds));
      return;
    }
    // A question that stands already goes along with each step that hides ratings.
    this.rested.set(count > 0 && this.asked()?.from === from);
    this.lowering.set({ bounds, count, from });
    if (from === 'scale') {
      this.ask();
    } else {
      this.restTimer = setTimeout(() => void this.settle(), ASK_AFTER_MS);
    }
  }

  /** A maximum has come to rest. */
  private async settle(): Promise<void> {
    if (!(await this.storeHarmless())) {
      this.ask();
    }
  }

  /** Stores a lowered maximum that hides no rating; whether there was one. */
  private async storeHarmless(): Promise<boolean> {
    const lowering = this.lowering();
    if (lowering?.count !== 0) {
      return false;
    }
    this.lowering.set(null);
    await this.editor.change(ratingPatch(this.kind(), lowering.bounds));
    return true;
  }

  private ask(): void {
    this.rested.set(true);
    this.announcer.announce(this.warning(), 'polite');
  }

  private sampleText(bounds: RatingBounds): string {
    const shown = ratingDisplay(
      ratingSample(bounds),
      bounds.max,
      bounds.step,
      this.language(),
    );
    return this.translate.instant(
      shown.stars
        ? 'SETTINGS_RATING.SHOWN_AS_STARS'
        : 'SETTINGS_RATING.SHOWN_AS',
      { sample: shown.text },
    ) as string;
  }

  private number(value: number): string {
    return numberText(value, this.language(), { max: 2 });
  }
}
