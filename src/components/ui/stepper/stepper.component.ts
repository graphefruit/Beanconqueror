import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { map } from 'rxjs';

import {
  rangeValueText,
  steppedRangeValue,
} from '../../../directive/range-name.directive';
import { Announcer } from '../../../services/a11y/announcer.service';

/** Live region key of a stepped value: a newer one replaces it while it waits. */
export const STEPPER_VALUE_KEY = 'stepper-value';

export interface StepperBounds {
  min: number;
  max: number;
  step: number;
}

/**
 * The number typed into a stepper, kept within its bounds and rounded to the
 * decimals of its step, or undefined if `text` is no number. Takes a decimal
 * comma as well as a point.
 */
export function parseStepperValue(
  text: string,
  bounds: StepperBounds,
): number | undefined {
  const normalized = text.replace(/\s/g, '').replace(',', '.');
  const typed = normalized === '' ? Number.NaN : Number(normalized);
  if (!Number.isFinite(typed)) {
    return undefined;
  }
  return steppedRangeValue(typed, 'lower', 0, bounds) as number;
}

/**
 * Sets an exact number with − and +, or by typing it (tapping the value opens
 * the number keyboard). The buttons carry the value in their name ("Timer
 * start from 0.5 grams, increase", not "minus"), and a new value is announced,
 * because TalkBack does not read the name of a focused button again when it
 * changes. A button at its end stays focusable and does nothing, so the focus
 * is not lost on the last step.
 */
@Component({
  selector: 'app-stepper',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `
    <button
      type="button"
      [attr.aria-label]="
        'A11Y.STEPPER_DECREASE' | translate: { name: label(), value: spoken() }
      "
      [attr.aria-disabled]="atMin()"
      (click)="change(-1)"
    >
      <span aria-hidden="true">−</span>
    </button>
    <input
      type="text"
      inputmode="decimal"
      autocomplete="off"
      [value]="shown()"
      [attr.aria-label]="fieldName()"
      (change)="type($event)"
    />
    @if (unit()) {
      <span class="unit" aria-hidden="true">{{ unit() }}</span>
    }
    <button
      type="button"
      [attr.aria-label]="
        'A11Y.STEPPER_INCREASE' | translate: { name: label(), value: spoken() }
      "
      [attr.aria-disabled]="atMax()"
      (click)="change(1)"
    >
      <span aria-hidden="true">+</span>
    </button>
  `,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      font-variant-numeric: tabular-nums;
    }

    button {
      display: grid;
      place-items: center;
      flex: none;
      width: var(--bq-touch-target);
      height: var(--bq-touch-target);
      padding: 0;
      border: 0;
      border-radius: var(--bq-radius-pill);
      background: none;
      color: var(--bq-text-primary);
      font: inherit;
      font-size: var(--bq-type-subhead);
      font-weight: 600;
      cursor: pointer;
    }

    button:active {
      background: var(--bq-surface-mid);
    }

    button[aria-disabled='true'] {
      opacity: 0.38;
      cursor: default;
    }

    input {
      width: 3.5em;
      min-height: var(--bq-touch-target);
      padding: 0;
      border: 0;
      border-radius: var(--bq-radius-control);
      background: none;
      color: var(--bq-text-primary);
      font: inherit;
      font-size: var(--bq-type-subhead);
      font-weight: 700;
      text-align: center;
    }

    .unit {
      margin-inline-end: var(--bq-space-1);
      font-size: var(--bq-type-micro);
      font-weight: 500;
      color: var(--bq-text-secondary);
    }

    button:focus-visible,
    input:focus-visible {
      outline: var(--bq-focus-ring-width) solid var(--bq-focus-ring);
      outline-offset: calc(-1 * var(--bq-focus-ring-width));
    }
  `,
})
export class StepperComponent {
  private readonly announcer = inject(Announcer);
  private readonly translate = inject(TranslateService);

  /** Name of the value as shown next to the stepper, e.g. "Timer start from". */
  public readonly label = input.required<string>();
  public readonly value = input.required<number>();
  public readonly min = input.required<number>();
  public readonly max = input.required<number>();
  public readonly step = input(1);
  /** Unit shown after the value, e.g. "g". */
  public readonly unit = input('');
  /** Unit as a screen reader says it, e.g. "grams"; the shown unit by default. */
  public readonly unitName = input('');
  public readonly valueChange = output<number>();

  private readonly language = toSignal(
    this.translate.onLangChange.pipe(map(({ lang }) => lang)),
    { initialValue: this.translate.getCurrentLang() ?? 'en' },
  );
  private readonly bounds = computed<StepperBounds>(() => ({
    min: this.min(),
    max: this.max(),
    step: this.step(),
  }));
  private readonly spokenUnit = computed(() => this.unitName() || this.unit());

  protected readonly atMin = computed(() => this.value() <= this.min());
  protected readonly atMax = computed(() => this.value() >= this.max());
  protected readonly shown = computed(() => this.format(this.value(), ''));
  protected readonly spoken = computed(() =>
    this.format(this.value(), this.spokenUnit()),
  );
  protected readonly fieldName = computed(() =>
    this.spokenUnit() ? `${this.label()}, ${this.spokenUnit()}` : this.label(),
  );

  protected change(direction: -1 | 1): void {
    if (direction < 0 ? this.atMin() : this.atMax()) {
      return;
    }
    this.set(
      steppedRangeValue(
        this.value(),
        'lower',
        direction * this.step(),
        this.bounds(),
      ) as number,
    );
  }

  protected type(event: Event): void {
    const field = event.target as HTMLInputElement;
    const typed = parseStepperValue(field.value, this.bounds());
    const next = typed ?? this.value();
    // The value input does not change when the typed number is the current
    // one or is kept within the bounds to it, so the field is written here.
    field.value = this.format(next, '');
    if (next !== this.value()) {
      this.set(next);
    }
  }

  private set(next: number): void {
    this.valueChange.emit(next);
    this.announcer.announce(
      `${this.label()} ${this.format(next, this.spokenUnit())}`,
      'polite',
      STEPPER_VALUE_KEY,
    );
  }

  private format(value: number, unit: string): string {
    return rangeValueText(value, this.step(), unit, this.language());
  }
}
