import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import {
  rangeValueText,
  spokenValueText,
  steppedRangeValue,
  typedRangeValue,
} from '../../../directive/range-name.directive';

/** Live region key of a stepped value: a newer one replaces it while it waits. */
export const STEPPER_VALUE_KEY = 'stepper-value';

export interface StepperBounds {
  min: number;
  max: number;
  step: number;
}

/**
 * The number typed into a stepper, kept within its bounds and rounded to the
 * decimals of its step; `null` for "off" (0 or the word for off) where the
 * stepper can be switched off; undefined if the text is no number. Takes a
 * decimal comma as well as a point and the grouping of `language`.
 */
export function parseStepperValue(
  text: string,
  bounds: StepperBounds,
  language: string,
  offWord?: string,
): number | null | undefined {
  const typed = typedRangeValue(text, language);
  if (
    offWord !== undefined &&
    (text.replace(/\s/g, '').toLowerCase() === offWord.toLowerCase() ||
      typed === 0)
  ) {
    return null;
  }
  if (!Number.isFinite(typed)) {
    return undefined;
  }
  return steppedRangeValue(typed, 'lower', 0, bounds) as number;
}

/**
 * The value after a step: − on the smallest value switches off where the
 * stepper can, and + from off brings back the stored value.
 */
export function steppedValue(
  value: number,
  off: boolean,
  direction: -1 | 1,
  bounds: StepperBounds,
  canSwitchOff: boolean,
): number | null {
  if (off) {
    return direction > 0 ? value : null;
  }
  if (direction < 0 && canSwitchOff && value <= bounds.min) {
    return null;
  }
  return steppedRangeValue(
    value,
    'lower',
    direction * bounds.step,
    bounds,
  ) as number;
}

function documentLanguage(): string {
  return document.documentElement.lang || 'en';
}

/**
 * Sets an exact number with − and +, or by typing it (tapping the value opens
 * the number keyboard). With `off` it also stands for the switch the value
 * belongs to: below the smallest value it is "Off", + switches on with the
 * stored value, typing 0 or the word for off switches off, and a ✕ next to
 * a value switches off at once. With `start` the value may be not set: it
 * shows "–", − and + set `start`, and typing 0 or clearing the field makes it
 * not set again.
 *
 * The buttons carry the value in their name ("Timer start from 0.5 grams,
 * increase", not "plus"), and a new value is reported through `announce`
 * for the live region of the page, because TalkBack does not read the name of
 * a focused button again when it changes. A button at its end stays
 * focusable and does nothing, so the focus is not lost on the last step.
 */
@Component({
  selector: 'app-stepper',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `
    @let offWord = 'STEPPER.VALUE_OFF' | translate;
    @let offSaid = 'A11Y.STEPPER_OFF_SAID' | translate: { name: label() };
    @let unsetWord = 'A11Y.STEPPER_UNSET' | translate;
    <button
      type="button"
      [attr.aria-label]="
        isOff()
          ? ('A11Y.STEPPER_OFF_DECREASE' | translate: { name: label() })
          : ('A11Y.STEPPER_DECREASE'
            | translate: { name: label(), value: spoken() ?? unsetWord })
      "
      [attr.aria-disabled]="atMin()"
      (click)="change(-1, offSaid, unsetWord)"
    >
      <span aria-hidden="true">−</span>
    </button>
    <span class="value">
      <input
        type="text"
        inputmode="decimal"
        autocomplete="off"
        [attr.id]="controlId()"
        [value]="textBefore() ?? (isOff() ? offWord : shown())"
        [attr.placeholder]="canUnset() ? '–' : null"
        [attr.enterkeyhint]="enterKeyHint()"
        [style.--bq-stepper-chars]="isOff() ? offWord.length : chars()"
        [attr.aria-label]="fieldName()"
        [attr.aria-description]="isUnset() ? unsetWord : null"
        (input)="follow($event, offWord)"
        (change)="type($event, offWord, offSaid, unsetWord)"
        (blur)="endTyping()"
      />
      @if (unit() && !isOff()) {
        <span class="unit" aria-hidden="true">{{ unit() }}</span>
      }
    </span>
    @if (canSwitchOff() && !isOff()) {
      <button
        type="button"
        class="switch-off"
        [attr.aria-label]="
          'A11Y.STEPPER_SWITCH_OFF' | translate: { name: label() }
        "
        (click)="switchOff()"
      >
        <span aria-hidden="true">×</span>
      </button>
    }
    <button
      #increase
      type="button"
      [attr.aria-label]="
        isOff()
          ? ('A11Y.STEPPER_OFF_INCREASE' | translate: { name: label() })
          : ('A11Y.STEPPER_INCREASE'
            | translate: { name: label(), value: spoken() ?? unsetWord })
      "
      [attr.aria-disabled]="atMax()"
      (click)="change(1, offSaid, unsetWord)"
    >
      <span aria-hidden="true">+</span>
    </button>
  `,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      flex: none;
      max-width: 100%;
      font-variant-numeric: tabular-nums;
    }

    /* At large text sizes the unit goes below the value, so − and + stay
       within the row. */
    .value {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      min-width: 0;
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

    /* 3.5em keeps steppers aligned; where the row is short (320 at 200 %
       text) the field gives way down to the width of its number. */
    input {
      flex: 0 1 auto;
      width: 3.5em;
      min-width: calc(var(--bq-stepper-chars) * 1ch + var(--bq-space-1));
      min-height: var(--bq-touch-target);
      padding: 0;
      border: 0;
      border-radius: var(--bq-radius-tile);
      background: none;
      color: var(--bq-text-primary);
      font: inherit;
      /* Never under the size from which iOS zooms into a focused field. */
      font-size: max(var(--bq-type-subhead), var(--bq-type-input));
      font-weight: 700;
      text-align: center;
    }

    .unit {
      margin-inline-end: var(--bq-space-1);
      font-size: var(--bq-type-micro);
      font-weight: 500;
      color: var(--bq-text-secondary);
    }

    /* class="outline", the machine sheets (K9): − and + in a ring, the
       value in a field, 8 apart. */
    :host(.outline) {
      gap: var(--bq-space-2);
    }

    :host(.outline) button:not(.switch-off) {
      border: 1px solid var(--bq-border-strong);
    }

    /* --bq-stepper-field-width: a narrow row may make the field smaller. */
    :host(.outline) .value {
      min-width: var(--bq-stepper-field-width, 80px);
      min-height: var(--bq-touch-target);
      padding-inline: var(--bq-space-2);
      border: 1px solid var(--bq-border-strong);
      border-radius: var(--bq-radius-field);
    }

    /* As wide as the number, so value and unit sit in the middle. */
    :host(.outline) input {
      width: calc(var(--bq-stepper-chars) * 1ch + var(--bq-space-1) / 2);
      min-height: 0;
    }

    :host(.outline) .unit {
      margin-inline: var(--bq-space-1) 0;
      font-size: var(--bq-type-caption);
    }

    button:focus-visible,
    input:focus-visible {
      outline: var(--bq-focus-ring-width) solid var(--bq-focus-ring);
      outline-offset: calc(-1 * var(--bq-focus-ring-width));
    }
  `,
})
export class StepperComponent {
  /** Name of the value as shown next to the stepper, e.g. "Timer start from". */
  public readonly label = input.required<string>();
  /** The stored value; kept while switched off. */
  public readonly value = input.required<number>();
  /** The value is not set yet (with `start`): it shows "–". */
  public readonly unset = input(false);
  /** Whether it is switched off; null for a stepper that cannot be. */
  public readonly off = input<boolean | null>(null);
  public readonly min = input.required<number>();
  public readonly max = input.required<number>();
  public readonly step = input(1);
  /** Where − stops; `min` by default. A typed value may go down to `min`. */
  public readonly stepMin = input<number | null>(null);
  /** The key "Enter" shows on the keyboard: "next" or "done". */
  public readonly enterKeyHint = input<'next' | 'done' | null>(null);
  /** Where − and + take a value that is not set; null if it is always set. */
  public readonly start = input<number | null>(null);
  /** Unit shown after the value, e.g. "g". */
  public readonly unit = input('');
  /** Unit as a screen reader says it, e.g. "grams"; the shown unit by default. */
  public readonly unitName = input('');
  /** Id of the value field, which a jump from the settings search focuses. */
  public readonly controlId = input<string | null>(null);
  /**
   * Shows every decimal of the step, e.g. "36,0" at a step of 0.5, so the
   * value keeps its width while stepping and steppers of a sheet line up.
   */
  public readonly fixedDecimals = input(false);
  /** Language of the shown number; the page's language by default. */
  public readonly language = input(documentLanguage());
  /** A new value, or null when switched off. */

  /** A new value, or null when switched off or not set. */
  public readonly valueChange = output<number | null>();
  /**
   * The number so far while one is typed, for a text that has to agree with the
   * field at once; `valueChange` follows with the finished one.
   */
  public readonly typed = output<number>();
  /** What to announce after a change, for the live region of the page. */
  public readonly announce = output<string>();

  private readonly bounds = computed<StepperBounds>(() => ({
    min: this.min(),
    max: this.max(),
    step: this.step(),
  }));
  private readonly increase =
    viewChild.required<ElementRef<HTMLButtonElement>>('increase');

  /** What the field showed when typing began: bound meanwhile, so no typed text is replaced. */
  protected readonly textBefore = signal<string | null>(null);
  /** The value when typing began; undefined while nobody types. */
  private valueBefore: number | null | undefined;

  protected readonly canSwitchOff = computed(() => this.off() !== null);
  private readonly spokenUnit = computed(() => this.unitName() || this.unit());

  protected readonly canUnset = computed(() => this.start() !== null);
  protected readonly isOff = computed(() => this.off() === true);
  protected readonly isUnset = computed(() => this.canUnset() && this.unset());
  protected readonly atMin = computed(
    () =>
      this.isOff() ||
      (!this.isUnset() &&
        !this.canSwitchOff() &&
        this.value() <= (this.stepMin() ?? this.min())),
  );
  protected readonly atMax = computed(
    () => !this.isOff() && !this.isUnset() && this.value() >= this.max(),
  );
  protected readonly shown = computed(() =>
    this.isUnset() ? '' : this.show(this.value()),
  );
  /** Characters of the shown value, for the width of its field. */
  protected readonly chars = computed(() => Math.max(this.shown().length, 1));
  /** The value as said; undefined when not set. */
  protected readonly spoken = computed(() =>
    this.isUnset() ? undefined : this.sayValue(this.value()),
  );
  protected readonly fieldName = computed(() =>
    this.spokenUnit() ? `${this.label()}, ${this.spokenUnit()}` : this.label(),
  );

  protected change(
    direction: -1 | 1,
    offSaid: string,
    unsetWord: string,
  ): void {
    if (direction < 0 ? this.atMin() : this.atMax()) {
      return;
    }
    if (this.isUnset()) {
      this.set(this.start(), offSaid, unsetWord);
      return;
    }
    this.set(
      steppedValue(
        this.value(),
        this.isOff(),
        direction,
        { ...this.bounds(), min: this.stepMin() ?? this.min() },
        this.canSwitchOff(),
      ),
      offSaid,
      unsetWord,
    );
  }

  /**
   * The ✕ disappears when off, so the focus moves on to +, which switches on.
   * Its name says "off", so nothing is announced on top of it.
   */
  protected switchOff(): void {
    this.increase().nativeElement.focus();
    this.valueChange.emit(null);
  }

  protected type(
    event: Event,
    offWord: string,
    offSaid: string,
    unsetWord: string,
  ): void {
    const field = event.target as HTMLInputElement;
    const typed = this.parse(field.value, offWord);
    const current = this.current();
    // Where `typed` is followed, the value has already moved on.
    const before = this.valueBefore === undefined ? current : this.valueBefore;
    const next = typed === undefined ? before : typed;
    // The value input does not change when the typed number is the current
    // one or is kept within the bounds to it, so the field is written here.
    field.value =
      next === null ? (this.canUnset() ? '' : offWord) : this.show(next);
    this.endTyping();
    if (next !== current) {
      this.valueChange.emit(next);
    }
    if (next !== before) {
      this.say(next, offSaid, unsetWord);
    }
  }

  /** Tells the number so far and leaves the field to the one who types. */
  protected follow(event: Event, offWord: string): void {
    if (this.valueBefore === undefined) {
      this.valueBefore = this.current();
      this.textBefore.set(this.isOff() ? offWord : this.shown());
    }
    const typed = this.parse((event.target as HTMLInputElement).value, offWord);
    if (typeof typed === 'number' && typed !== this.current()) {
      this.typed.emit(typed);
    }
  }

  protected endTyping(): void {
    this.valueBefore = undefined;
    this.textBefore.set(null);
  }

  private current(): number | null {
    return this.isOff() || this.isUnset() ? null : this.value();
  }

  private parse(text: string, offWord: string): number | null | undefined {
    return this.canUnset() && text.trim() === ''
      ? null
      : parseStepperValue(
          text,
          this.bounds(),
          documentLanguage(),
          this.canSwitchOff() ? offWord : this.canUnset() ? '' : undefined,
        );
  }

  private set(next: number | null, offSaid: string, unsetWord: string): void {
    this.valueChange.emit(next);
    this.say(next, offSaid, unsetWord);
  }

  private say(next: number | null, offSaid: string, unsetWord: string): void {
    this.announce.emit(
      next === null
        ? this.canUnset()
          ? `${this.label()} ${unsetWord}`
          : offSaid
        : `${this.label()} ${this.sayValue(next)}`,
    );
  }

  private show(value: number): string {
    return rangeValueText(
      value,
      this.step(),
      '',
      this.language(),
      this.fixedDecimals(),
    );
  }

  /** Said in the language of the device, which may not be the app's. */
  private sayValue(value: number): string {
    return spokenValueText(value, this.step(), this.spokenUnit());
  }
}
