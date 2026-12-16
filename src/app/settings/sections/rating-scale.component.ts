import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';

import { IonButton, IonItem } from '@ionic/angular';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { ChoiceRowComponent } from '../../../components/ui/choice-row/choice-row.component';
import { ChoiceOption } from '../../../components/ui/choice-sheet/choice-sheet.component';
import { StepperComponent } from '../../../components/ui/stepper/stepper.component';
import { Announcer } from '../../../services/a11y/announcer.service';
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

/**
 * The rating scale of brews or beans as one choice (5 stars, 5 stars with
 * halves, 10 points, 100 points, custom) instead of a maximum and a step.
 * Lowering it asks first when entries are rated above the new maximum;
 * their ratings stay stored and are shown as above the scale.
 */
@Component({
  selector: 'app-rating-scale',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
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
        [describedFrom]="pending() ? warningId() : null"
        (opened)="chooseScale()"
      />
    </ion-item>
    @if (pending(); as pending) {
      <ion-item lines="none">
        <div class="pending">
          <p [id]="warningId()">{{ warning() }}</p>
          <ion-button fill="outline" (click)="confirm()">
            {{ 'SETTINGS_RATING.LOWER_TO' | translate: { max: pending.max } }}
          </ion-button>
          <ion-button fill="clear" (click)="pendingBounds.set(null)">
            {{ 'CANCEL' | translate }}
          </ion-button>
        </div>
      </ion-item>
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
            [value]="bounds().max"
            [min]="maxBounds.min"
            [max]="maxBounds.max"
            [step]="maxBounds.step"
            (valueChange)="changeMax($event)"
            (announce)="announce($event)"
          />
        </div>
      </ion-item>
      <ion-item>
        <app-choice-row
          [controlId]="texts().id + '.ratingSteps'"
          [label]="'PAGE_SETTINGS_BREW_RATING_STEPS' | translate"
          [valueLabel]="stepText()"
          (opened)="chooseStep()"
        />
      </ion-item>
    }
  `,
  styles: `
    :host {
      display: block;
    }

    .pending {
      padding-block: var(--bq-space-2);
    }

    .pending p {
      margin: 0 0 var(--bq-space-2);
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

  public readonly kind = input.required<RatingKind>();

  protected readonly announce = announceStep();
  protected readonly maxBounds = RATING_MAX_BOUNDS;
  private readonly editor = new SettingsEditor();
  private readonly customChosen = signal(false);
  /** A lower maximum that waits for the confirmation. */
  protected readonly pendingBounds = signal<RatingBounds | null>(null);
  private readonly pendingCount = signal(0);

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
  protected readonly pending = this.pendingBounds.asReadonly();
  protected readonly warningId = computed(
    () => `${this.texts().id}.ratingWarning`,
  );
  protected readonly stepText = computed(() => this.number(this.bounds().step));
  protected readonly shownAs = computed(() => this.sampleText(this.bounds()));
  protected readonly warning = computed((): string => {
    const pending = this.pendingBounds();
    return pending === null
      ? ''
      : (this.translate.instant(this.texts().above, {
          max: this.number(pending.max),
          count: this.pendingCount(),
        }) as string);
  });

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
      await this.propose(RATING_SCALES[chosen]);
    }
  }

  protected async chooseStep(): Promise<void> {
    const step = await this.openChoice(
      this.translate.instant('PAGE_SETTINGS_BREW_RATING_STEPS'),
      RATING_STEPS.map((value) => ({ value, label: this.number(value) })),
      this.bounds().step,
    );
    if (step !== undefined) {
      await this.editor.change(
        ratingPatch(this.kind(), { max: this.bounds().max, step }),
      );
    }
  }

  protected async changeMax(max: number | null): Promise<void> {
    if (max !== null) {
      await this.propose({ max, step: this.bounds().step });
    }
  }

  protected async confirm(): Promise<void> {
    const pending = this.pendingBounds();
    this.pendingBounds.set(null);
    if (pending !== null) {
      await this.editor.change(ratingPatch(this.kind(), pending));
    }
  }

  /** Stores the scale, or first asks when it hides ratings above it. */
  private async propose(bounds: RatingBounds): Promise<void> {
    this.pendingBounds.set(null);
    if (bounds.max < this.bounds().max) {
      const stored =
        this.kind() === 'brew'
          ? this.brews.getRawEntries()
          : this.beans.getRawEntries();
      const count = ratingsAbove(stored, bounds.max);
      if (count > 0) {
        this.pendingCount.set(count);
        this.pendingBounds.set(bounds);
        this.announcer.announce(this.warning(), 'polite');
        return;
      }
    }
    await this.editor.change(ratingPatch(this.kind(), bounds));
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
