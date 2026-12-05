import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  model,
  signal,
  viewChild,
} from '@angular/core';

import { IonIcon, IonToggle } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { informationCircleOutline } from 'ionicons/icons';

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
  scaleForKind,
} from '../../../stores/mills/mill-form-rules';
import { ScaleFit } from '../../../stores/mills/mill-rules';
import { announceStep } from '../../settings/group/open-choice';
import { GrindDialComponent } from '../grind-dial/grind-dial.component';

const KINDS: readonly ChoiceOption<GrindScaleKind>[] = [
  { value: 'number', label: 'MILL_SCALE_KIND_NUMBER' },
  { value: 'clicks', label: 'MILL_SCALE_KIND_CLICKS' },
  { value: 'turns', label: 'MILL_SCALE_KIND_TURNS' },
  { value: 'micron', label: 'MILL_SCALE_KIND_MICRON' },
  { value: 'text', label: 'MILL_SCALE_KIND_TEXT' },
];

let nextId = 0;

/**
 * The scale of a grinder: the kind as chips and its settings in a card of
 * fixed height, then, with `fit`, how many old grind sizes fit (they are
 * only read), and the grind size card as a live preview.
 */
@Component({
  selector: 'app-mill-scale',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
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
    <div class="card">
      <p class="note" [id]="infoId" [hidden]="!info()">
        {{ 'MILL_SCALE_INFO' | translate }}
      </p>
      <app-chip-group
        [label]="'MILL_SCALE_KIND' | translate"
        [options]="kinds"
        [value]="scale().kind"
        (valueChange)="chooseKind($event)"
      />
      <div class="params">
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
      </div>
    </div>
    @if (fitText(); as text) {
      <h2 class="bq-section-title">{{ oldValues() }}</h2>
      <p class="card fit" role="status">{{ text }}</p>
    }
    <h2 class="bq-section-title">{{ 'MILL_SCALE_PREVIEW' | translate }}</h2>
    <app-grind-dial
      class="preview"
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

  protected readonly kinds = KINDS;
  protected readonly infoId = `mill-scale-info-${nextId++}`;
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
      countKey('MILL_SCALE_OLD_VALUES', total).key,
      {
        count: numberText(total, this.language, { max: 0 }),
      },
    ) as string;
  });
  protected readonly fitText = computed(() => {
    const fit = this.fit();
    if (!fit || this.scale().kind === 'text') {
      return '';
    }
    const total = fit.fitting + fit.unfitting;
    if (total === 0) {
      return '';
    }
    const text = this.translate.instant('MILL_SCALE_FIT', {
      fitting: fit.fitting,
      total,
    }) as string;
    if (fit.examples.length === 0) {
      return text;
    }
    const examples = fit.examples
      .map(
        (example) =>
          this.translate.instant('MILL_SCALE_UNFIT_EXAMPLE', example) as string,
      )
      .join(', ');
    return `${text} ${this.translate.instant('MILL_SCALE_UNFIT', { examples })}`;
  });

  public constructor() {
    addIcons({ informationCircleOutline });
  }

  /** Puts the focus on the chosen kind, e.g. after "Rebuilt?" was cancelled. */
  public focus(): void {
    this.kindGroup().focus();
  }

  protected chooseKind(kind: GrindScaleKind): void {
    this.scale.set(scaleForKind(kind, this.scale()));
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
