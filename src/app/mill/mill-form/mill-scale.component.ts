import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  model,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { IonButton, IonIcon, IonToggle } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { informationCircleOutline, swapVerticalOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { ChoiceOption } from '../../../components/ui/choice-sheet/choice-sheet.component';
import { SegmentComponent } from '../../../components/ui/segment/segment.component';
import {
  numberReader,
  StepperNotation,
} from '../../../components/ui/stepper/stepper-rules';
import { StepperComponent } from '../../../components/ui/stepper/stepper.component';
import { spokenValueText } from '../../../directive/range-name.directive';
import { GrindScaleKind, IGrindScale } from '../../../interfaces/mill/iMill';
import { countKey } from '../../../stores/core/count-key';
import { numberText, stepDecimals } from '../../../stores/core/number-text';
import { grindScaleOf } from '../../../stores/mills/grind-scale';
import {
  SCALE_KINDS,
  SCALE_STEPS,
  scaleExample,
  scaleForKind,
  unfitGrindText,
} from '../../../stores/mills/mill-form-rules';
import { ScaleFit } from '../../../stores/mills/mill-rules';
import { announceStep } from '../../settings/group/open-choice';
import { MillGrindPreviewComponent } from './mill-grind-preview.component';

const KIND_OPTIONS: ChoiceOption<GrindScaleKind>[] = SCALE_KINDS.map(
  (kind) => ({ value: kind, label: `MILL_SCALE_KIND_${kind.toUpperCase()}` }),
);

const TURN_PARTS = [
  { key: 'turns', label: 'MILL_SCALE_TURNS', max: 20 },
  { key: 'numbers', label: 'MILL_SCALE_NUMBERS', max: 40 },
  { key: 'ticks', label: 'MILL_SCALE_TICKS', max: 20 },
] as const;

/** A number of the scale that is set with a stepper. */
interface ScalePart {
  readonly key: 'min' | 'max' | 'turns' | 'numbers' | 'ticks';
  readonly label: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly longest: number | null;
  readonly step: number;
}

let nextId = 0;

/**
 * The scale of a grinder as sections of its form: the kind with its settings and an
 * example, then, with `fit`, how many old grind sizes fit (they are only read) with the
 * way to those that do not. What it gives while brewing closes the last of them.
 */
@Component({
  selector: 'app-mill-scale',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IonButton,
    IonIcon,
    IonToggle,
    SegmentComponent,
    StepperComponent,
    MillGrindPreviewComponent,
  ],
  styleUrl: './mill-scale.component.scss',
  template: `
    <section class="bq-form-section" [attr.aria-labelledby]="titleId">
      <div class="bq-form-section-head">
        <h2 [id]="titleId" [attr.aria-level]="headingLevel()">
          <ion-icon name="beanconqueror-nodo-gauge" aria-hidden="true" />{{
            'MILL_SCALE' | translate
          }}
        </h2>
        <button
          type="button"
          [attr.aria-expanded]="info()"
          [attr.aria-controls]="infoId"
          [attr.aria-label]="'MILL_SCALE_INFO_BUTTON' | translate"
          (click)="info.set(!info())"
        >
          <ion-icon name="information-circle-outline" aria-hidden="true" />
        </button>
      </div>
      <p class="note" [id]="infoId" [hidden]="!info()">
        {{ 'MILL_SCALE_INFO' | translate }}
      </p>
      <app-segment
        #kind
        class="kinds"
        label="MILL_SCALE_KIND"
        [options]="kinds"
        [value]="scale().kind"
        (valueChange)="chooseKind($event)"
      />
      @if (scale().kind === 'text') {
        <p class="note">{{ textNote() | translate }}</p>
      } @else {
        @if (steps().length > 0) {
          <div class="part">
            <span class="name">{{ 'MILL_SCALE_STEP' | translate }}</span>
            <app-segment
              label="MILL_SCALE_STEP"
              [options]="steps()"
              [value]="scale().step ?? null"
              (valueChange)="set('step', $event)"
            />
          </div>
        }
        <div class="parts">
          @for (part of parts(); track part.key) {
            <div class="part">
              <span class="name">{{ part.label | translate }}</span>
              <app-stepper
                [label]="part.label | translate"
                [value]="part.value"
                [min]="part.min"
                [max]="part.max"
                [longest]="part.longest"
                [step]="part.step"
                [notation]="notation()"
                (valueChange)="set(part.key, $event)"
                (announce)="announce($event)"
              />
            </div>
          }
        </div>
        @if (scale().kind === 'clicks') {
          <ion-toggle
            class="bq-form-toggle"
            justify="space-between"
            [checked]="scale().rc === true"
            (ionChange)="set('rc', $event.detail.checked)"
            >{{ 'MILL_SCALE_RC' | translate }}</ion-toggle
          >
        }
      }
      @if (example(); as text) {
        <p class="note example">{{ text }}</p>
      }
      @if (!fitLines()) {
        <app-mill-grind-preview [scale]="scale()" />
      }
    </section>
    @if (fitLines(); as lines) {
      <section class="bq-form-section" [attr.aria-labelledby]="fitId">
        <h2
          class="bq-form-section-head"
          [id]="fitId"
          [attr.aria-level]="headingLevel()"
        >
          <ion-icon name="swap-vertical-outline" aria-hidden="true" />{{
            oldValues()
          }}
        </h2>
        <div class="note fit" role="status">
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
            class="bq-secondary unfit"
            fill="outline"
            (click)="showUnfit.emit()"
            >{{ show }}</ion-button
          >
        }
      </section>
      <section class="bq-form-section alone" [attr.aria-labelledby]="previewId">
        <h2
          class="visually-hidden"
          [id]="previewId"
          [attr.aria-level]="headingLevel()"
        >
          {{ 'MILL_SCALE_PREVIEW' | translate }}
        </h2>
        <app-mill-grind-preview [scale]="scale()" />
      </section>
    }
  `,
})
export class MillScaleComponent {
  private readonly translate = inject(TranslateService);
  protected readonly announce = announceStep();

  /** A model, so a form binds it like a field (Signal Forms). */
  public readonly scale = model.required<IGrindScale>();
  /** How the old grind sizes fit the scale; null for none. */
  public readonly fit = input<ScaleFit | null>(null);
  /** The grinder is stored already, maybe with grind sizes in words. */
  public readonly editing = input(false);
  /** The level of its headings, where it is not theirs. */
  public readonly headingLevel = input<number | null>(null);
  /** The model of the grinder, for the example and a chosen kind. */
  public readonly model = input<
    { readonly name: string; readonly scale: IGrindScale } | undefined
  >(undefined);
  /** "Show n brews": the brews whose grind size does not fit. */
  public readonly showUnfit = output<void>();

  protected readonly kinds = KIND_OPTIONS;
  private readonly id = `mill-scale-${nextId++}`;
  protected readonly titleId = `${this.id}-title`;
  protected readonly infoId = `${this.id}-info`;
  protected readonly fitId = `${this.id}-fit`;
  protected readonly previewId = `${this.id}-preview`;
  protected readonly info = signal(false);
  private readonly kindGroup =
    viewChild.required<SegmentComponent<GrindScaleKind>>('kind');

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
  /** A grind size has no dot for the thousands, in the preview as in a brew. */
  protected readonly notation = computed<StepperNotation>(() => {
    const { step = 1 } = this.scale();
    return {
      show: (value) =>
        numberText(value, this.language, {
          max: stepDecimals(step),
          grouping: false,
        }),
      say: (value) => spokenValueText(value, step, ''),
      read: numberReader(this.language),
      isNumber: true,
    };
  });
  /** What is set side by side, where there is room. */
  protected readonly parts = computed<readonly ScalePart[]>(() => {
    const scale = this.scale();
    if (scale.kind === 'turns') {
      return TURN_PARTS.map((part) => ({
        ...part,
        value: scale[part.key] ?? 1,
        min: 1,
        longest: null,
        step: 1,
      }));
    }
    const { min = 0, max = 0, step = 1 } = scale;
    const most = scale.kind === 'clicks' ? 300 : 2000;
    const common = { longest: most, step };
    return [
      {
        key: 'min',
        label: 'MILL_SCALE_FROM',
        value: min,
        min: 0,
        max,
        ...common,
      },
      {
        key: 'max',
        label: 'MILL_SCALE_TO',
        value: max,
        min,
        max: most,
        ...common,
      },
    ];
  });
  /** A new grinder gets its scale from its model; an old one keeps its texts. */
  protected readonly textNote = computed(() =>
    this.editing()
      ? 'MILL_SCALE_TEXT_NOTE'
      : this.model()
        ? 'MILL_SCALE_TEXT_NEW_OF_MODEL'
        : 'MILL_SCALE_TEXT_NEW',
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
  /** "20 fit · 10 do not fit" and "e.g. “24 fein” 9× · …". */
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
        ({ text, count: times }) =>
          this.translate.instant('MILL_SCALE_UNFIT_EXAMPLE', {
            text: unfitGrindText(text, this.language),
            count: times,
          }) as string,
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
    addIcons({ informationCircleOutline, swapVerticalOutline });
  }

  /** Puts the focus on the chosen kind, e.g. after "Rebuilt?" was cancelled. */
  public focus(): void {
    this.kindGroup().focus();
  }

  protected chooseKind(kind: GrindScaleKind | null): void {
    if (kind === null) {
      return;
    }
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
