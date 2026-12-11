import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  model,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { IonButton, IonIcon, IonToggle } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  chevronDownOutline,
  chevronUpOutline,
  informationCircleOutline,
} from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { ChipGroupComponent } from '../../../components/ui/chip-group/chip-group.component';
import { ChoiceOption } from '../../../components/ui/choice-sheet/choice-sheet.component';
import { StepperComponent } from '../../../components/ui/stepper/stepper.component';
import { GrindScaleKind, IGrindScale } from '../../../interfaces/mill/iMill';
import { numberText } from '../../../stores/core/number-text';
import {
  formatGrind,
  grindAt,
  grindScaleOf,
  grindSteps,
} from '../../../stores/mills/grind-scale';
import { countKey } from '../../../stores/mills/mill-card-rules';
import {
  SCALE_STEPS,
  scaleExample,
  scaleForKind,
  scaleKinds,
} from '../../../stores/mills/mill-form-rules';
import { ScaleFit } from '../../../stores/mills/mill-rules';
import { announceStep } from '../../settings/group/open-choice';
import { GrindDialComponent } from '../grind-dial/grind-dial.component';

const kindOptions = (
  kinds: readonly GrindScaleKind[],
): ChoiceOption<GrindScaleKind>[] =>
  kinds.map((kind) => ({
    value: kind,
    label: `MILL_SCALE_KIND_${kind.toUpperCase()}`,
  }));

let nextId = 0;

/**
 * The scale of a grinder: the kind as chips, µm under "More scales" unless
 * the model or the grinder has it, and its settings with an example in a
 * card of fixed height, then, with `fit`, how many old grind sizes fit
 * (they are only read) with the way to those that do not, and the grind
 * size card as a live preview.
 */
@Component({
  selector: 'app-mill-scale',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IonButton,
    IonIcon,
    IonToggle,
    ChipGroupComponent,
    StepperComponent,
    GrindDialComponent,
  ],
  styleUrl: './mill-scale.component.scss',
  template: `
    <div class="head">
      <h2 class="bq-section-title">{{ 'MILL_SCALE' | translate }}</h2>
      <button
        type="button"
        class="info"
        [attr.aria-expanded]="info()"
        [attr.aria-controls]="infoId"
        [attr.aria-label]="'MILL_SCALE_INFO_BUTTON' | translate"
        (click)="info.set(!info())"
      >
        <ion-icon name="information-circle-outline" aria-hidden="true" />
      </button>
    </div>
    <div class="bq-card card">
      <p class="note" [id]="infoId" [hidden]="!info()">
        {{ 'MILL_SCALE_INFO' | translate }}
      </p>
      <app-chip-group
        [label]="'MILL_SCALE_KIND' | translate"
        [options]="kinds().main"
        [value]="scale().kind"
        (valueChange)="chooseKind($event)"
      />
      @if (kinds().more.length > 0) {
        <div>
          <!-- While µm is chosen it stays in sight; a button could not close it. -->
          @if (!moreChosen()) {
            <button
              type="button"
              class="more"
              [attr.aria-expanded]="moreShown()"
              [attr.aria-controls]="moreId"
              (click)="moreShown.set(!moreShown())"
            >
              {{ 'MILL_SCALE_MORE' | translate }}
              <ion-icon
                [name]="
                  moreShown() ? 'chevron-up-outline' : 'chevron-down-outline'
                "
                aria-hidden="true"
              />
            </button>
          }
          @if (moreOpen()) {
            <app-chip-group
              class="more-kinds"
              [id]="moreId"
              [label]="'MILL_SCALE_MORE' | translate"
              [options]="kinds().more"
              [value]="scale().kind"
              (valueChange)="chooseKind($event)"
            />
          }
        </div>
      }
      <div class="params" [class.free]="scale().kind === 'text'">
        @switch (scale().kind) {
          @case ('text') {
            <p class="note">{{ 'MILL_SCALE_TEXT_NOTE' | translate }}</p>
          }
          @case ('turns') {
            @for (part of turnParts; track part.key) {
              <div class="bq-stepper-row">
                <span class="bq-stepper-label">{{
                  part.label | translate
                }}</span>
                <app-stepper
                  [label]="part.label | translate"
                  [value]="scale()[part.key] ?? 1"
                  [min]="1"
                  [max]="part.max"
                  (valueChange)="set(part.key, $event)"
                  (announce)="announce($event)"
                />
              </div>
            }
          }
          @default {
            @if (steps().length > 0) {
              <app-chip-group
                [label]="'MILL_SCALE_STEP' | translate"
                [options]="steps()"
                [value]="scale().step"
                (valueChange)="set('step', $event)"
              />
            }
            <div class="bq-stepper-row">
              <span class="bq-stepper-label">{{
                'MILL_SCALE_FROM' | translate
              }}</span>
              <app-stepper
                [label]="'MILL_SCALE_FROM' | translate"
                [value]="scale().min ?? 0"
                [min]="0"
                [max]="scale().max ?? 0"
                [step]="scale().step ?? 1"
                (valueChange)="set('min', $event)"
                (announce)="announce($event)"
              />
            </div>
            <div class="bq-stepper-row">
              <span class="bq-stepper-label">{{
                'MILL_SCALE_TO' | translate
              }}</span>
              <app-stepper
                [label]="'MILL_SCALE_TO' | translate"
                [value]="scale().max ?? 0"
                [min]="scale().min ?? 0"
                [max]="maxSetting()"
                [step]="scale().step ?? 1"
                (valueChange)="set('max', $event)"
                (announce)="announce($event)"
              />
            </div>
            @if (scale().kind === 'clicks') {
              <ion-toggle
                justify="space-between"
                [checked]="scale().rc === true"
                (ionChange)="set('rc', $event.detail.checked)"
                >{{ 'MILL_SCALE_RC' | translate }}</ion-toggle
              >
            }
          }
        }
        @if (example(); as text) {
          <p class="note example">{{ text }}</p>
        }
      </div>
    </div>
    @if (fitLines(); as lines) {
      <h2 class="bq-section-title">{{ oldValues() }}</h2>
      <div class="bq-card fit" role="status">
        <p class="count">
          <b>{{ lines.fitting.value }}</b> {{ lines.fitting.word
          }}<span aria-hidden="true"> · </span>
          <b>{{ lines.unfitting.value }}</b> {{ lines.unfitting.word }}
        </p>
        @if (lines.examples) {
          <p class="examples">{{ lines.examples }}</p>
        }
      </div>
      @if (unfitText(); as show) {
        <ion-button
          class="bq-text unfit"
          fill="clear"
          (click)="showUnfit.emit()"
          >{{ show }}</ion-button
        >
      }
    }
    <h2 class="bq-section-title">{{ 'MILL_SCALE_PREVIEW' | translate }}</h2>
    <app-grind-dial
      [scale]="scale()"
      [label]="dialLabel()"
      [(value)]="preview"
    />
  `,
})
export class MillScaleComponent {
  private readonly translate = inject(TranslateService);
  protected readonly announce = announceStep();

  /** A model, so a form binds it like a field (Signal Forms). */
  public readonly scale = model.required<IGrindScale>();
  /** How the old grind sizes fit the scale; null for none. */
  public readonly fit = input<ScaleFit | null>(null);
  /** Grinder and burrs, the head of the preview card. */
  public readonly dialLabel = input('');
  /** The model of the grinder, for the kinds and the example. */
  public readonly model = input<
    { readonly name: string; readonly scale: IGrindScale } | undefined
  >(undefined);
  /** The kind of scale the grinder has stored. */
  public readonly storedKind = input<GrindScaleKind | undefined>(undefined);
  /** "Show n brews": the brews whose grind size does not fit. */
  public readonly showUnfit = output<void>();

  protected readonly kinds = computed(() => {
    const kinds = scaleKinds(this.model()?.scale.kind, this.storedKind());
    return { main: kindOptions(kinds.main), more: kindOptions(kinds.more) };
  });
  protected readonly moreShown = signal(false);
  /** A kind of "More scales" is chosen, so they show without a button. */
  protected readonly moreChosen = computed(() =>
    this.kinds().more.some((kind) => kind.value === this.scale().kind),
  );
  /** "More scales" is open when asked, and while its kind is chosen. */
  protected readonly moreOpen = computed(
    () => this.moreShown() || this.moreChosen(),
  );
  protected readonly infoId = `mill-scale-info-${nextId++}`;
  protected readonly moreId = `mill-scale-more-${nextId++}`;
  protected readonly info = signal(false);
  protected readonly turnParts = [
    { key: 'turns', label: 'MILL_SCALE_TURNS', max: 20 },
    { key: 'numbers', label: 'MILL_SCALE_NUMBERS', max: 40 },
    { key: 'ticks', label: 'MILL_SCALE_TICKS', max: 20 },
  ] as const;
  private readonly kindGroup = viewChild.required(ChipGroupComponent);

  private readonly language = this.translate.getCurrentLang() ?? 'en';
  protected readonly steps = computed<ChoiceOption<number>[]>(() => {
    const kind = this.scale().kind;
    return kind === 'number' || kind === 'micron'
      ? SCALE_STEPS[kind].map((step) => ({
          value: step,
          label: numberText(step, this.language, { max: 2, grouping: false }),
        }))
      : [];
  });
  /** "Example: “2.4.7” = 2 turns, number 4, mark 7". */
  protected readonly example = computed(() => {
    const model = this.model();
    const example = scaleExample(this.scale(), model?.scale, this.language);
    return example
      ? (this.translate.instant(example.key, {
          model: model?.name,
          example: this.translate.instant(
            example.example.key,
            example.example.params,
          ) as string,
        }) as string)
      : '';
  });
  protected readonly maxSetting = computed(() =>
    this.scale().kind === 'clicks' ? 300 : 2000,
  );
  /** The preview starts in the middle of the scale; it is never stored. */
  protected readonly preview = linkedSignal(() =>
    this.scale().kind === 'text'
      ? ''
      : formatGrind(
          grindAt(Math.floor(grindSteps(this.scale()) / 2), this.scale()),
          this.scale(),
        ),
  );
  protected readonly oldValues = computed(() => {
    const fit = this.fit();
    const total = (fit?.fitting ?? 0) + (fit?.unfitting ?? 0);
    return this.translate.instant(
      countKey('MILL_SCALE_OLD_VALUES', total, this.language).key,
      {
        count: numberText(total, this.language, { max: 0 }),
      },
    ) as string;
  });
  /** "20 fit · 10 do not fit" and "e.g. “24 fein” 9× · …" (V4 K10 frame 8). */
  protected readonly fitLines = computed(() => {
    const fit = this.fit();
    if (!fit || this.scale().kind === 'text') {
      return undefined;
    }
    if (fit.fitting + fit.unfitting === 0) {
      return undefined;
    }
    const count = (prefix: string, value: number) => ({
      value: numberText(value, this.language, { max: 0 }),
      word: this.translate.instant(
        countKey(prefix, value, this.language).key,
      ) as string,
    });
    const examples = fit.examples
      .map(
        (example) =>
          this.translate.instant('MILL_SCALE_UNFIT_EXAMPLE', example) as string,
      )
      .join(' · ');
    return {
      fitting: count('MILL_SCALE_FITTING', fit.fitting),
      unfitting: count('MILL_SCALE_UNFITTING', fit.unfitting),
      examples: examples
        ? (this.translate.instant('MILL_SCALE_UNFIT', { examples }) as string)
        : '',
    };
  });

  /** "Show 10 brews" while some old grind sizes do not fit. */
  protected readonly unfitText = computed(() => {
    const unfitting = this.fit()?.unfitting ?? 0;
    return unfitting > 0
      ? (this.translate.instant(
          countKey('MILL_SCALE_SHOW_BREWS', unfitting, this.language).key,
          { count: numberText(unfitting, this.language, { max: 0 }) },
        ) as string)
      : '';
  });

  public constructor() {
    addIcons({
      chevronDownOutline,
      chevronUpOutline,
      informationCircleOutline,
    });
  }

  /** Puts the focus on the chosen kind, e.g. after "Rebuilt?" was cancelled. */
  public focus(): void {
    this.kindGroup().focus();
  }

  protected chooseKind(kind: GrindScaleKind): void {
    this.scale.set(scaleForKind(kind, this.scale(), this.model()?.scale));
  }

  protected set(
    key: 'step' | 'min' | 'max' | 'rc' | 'turns' | 'numbers' | 'ticks',
    value: number | boolean | null,
  ): void {
    if (value === null) {
      return;
    }
    this.scale.set(
      grindScaleOf({ grind_scale: { ...this.scale(), [key]: value } }),
    );
  }
}
