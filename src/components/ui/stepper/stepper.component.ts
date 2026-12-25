import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addOutline, removeOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import {
  rangeValueText,
  spokenValueText,
} from '../../../directive/range-name.directive';
import {
  DigitRollComponent,
  DigitStep,
} from '../digit-roll/digit-roll.component';
import { HoldRepeatDirective } from '../hold-repeat/hold-repeat.directive';
import { SelectOnFocusDirective } from '../select-on-focus/select-on-focus.directive';
import {
  numberReader,
  parseStepperValue,
  steppedValue,
  StepperBounds,
  StepperNotation,
} from './stepper-rules';

/** Live region key of a stepped value: a newer one replaces it while it waits. */
export const STEPPER_VALUE_KEY = 'stepper-value';

let nextId = 0;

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
 *
 * With `big` it leads a sheet of its own: the number large between two circles,
 * its name and `source` below, and − and + go on while they are held down. A tap
 * anywhere between them selects the number, so what is typed takes its place.
 *
 * With `framed` it does the same in a row beside its name: one frame around −,
 * the number and +.
 */
@Component({
  selector: 'app-stepper',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DigitRollComponent,
    HoldRepeatDirective,
    IonIcon,
    SelectOnFocusDirective,
    TranslatePipe,
  ],
  templateUrl: './stepper.component.html',
  styleUrl: './stepper.component.scss',
  host: {
    '[class.big]': 'big()',
    '[class.framed]': 'framed()',
    '(click)': 'focusField($event)',
  },
})
export class StepperComponent {
  /** Name of the value as shown next to the stepper, e.g. "Timer start from". */
  public readonly label = input.required<string>();
  /** The stored value; kept while switched off. */
  public readonly value = input.required<number>();
  /** Large, with its name below, see above. */
  public readonly big = input(false, { transform: booleanAttribute });
  /** In a frame, see above. */
  public readonly framed = input(false, { transform: booleanAttribute });
  /** Where the value comes from, e.g. "Per bean · P1"; shown below the name of a big one. */
  public readonly source = input('');
  /** For a value that is no plain number, e.g. a time; null for a number. */
  public readonly notation = input<StepperNotation | null>(null);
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
  /** With `start`: − on the smallest value takes it back to not set, and stops there. */
  public readonly clears = input(false, { transform: booleanAttribute });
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
  /** A new value, or null when switched off or not set. */
  public readonly valueChange = output<number | null>();
  /** What to announce after a change, for the live region of the page. */
  public readonly announce = output<string>();

  private readonly bounds = computed<StepperBounds>(() => ({
    min: this.min(),
    max: this.max(),
    step: this.step(),
  }));
  private readonly field =
    viewChild.required<ElementRef<HTMLInputElement>>('field');
  private readonly increase =
    viewChild.required<ElementRef<HTMLButtonElement>>('increase');

  private readonly ownId = `bq-stepper-${nextId++}`;
  protected readonly sourceId = `${this.ownId}-source`;
  /** The name below a big number needs a field to point to. */
  protected readonly fieldId = computed(
    () => this.controlId() ?? (this.big() ? this.ownId : null),
  );

  protected readonly canSwitchOff = computed(() => this.off() !== null);
  private readonly spokenUnit = computed(() => this.unitName() || this.unit());

  protected readonly canUnset = computed(() => this.start() !== null);
  protected readonly isOff = computed(() => this.off() === true);
  protected readonly isUnset = computed(() => this.canUnset() && this.unset());
  /** Its number stands in the digits of values, and its keys go on while held down. */
  protected readonly inDigits = computed(() => this.big() || this.framed());
  /** Below the smallest value there is something else, "Off" or "–". */
  private readonly goesBelow = computed(
    () => this.canSwitchOff() || (this.canUnset() && this.clears()),
  );
  protected readonly atMin = computed(() =>
    this.isOff() || this.isUnset()
      ? this.isOff() || this.clears()
      : !this.goesBelow() && this.value() <= (this.stepMin() ?? this.min()),
  );
  protected readonly atMax = computed(
    () => !this.isOff() && !this.isUnset() && this.value() >= this.max(),
  );
  protected readonly shown = computed(() =>
    this.isUnset() ? '' : this.show(this.value()),
  );
  /** A big "–" stands alone, like every empty value of the screens it is for. */
  protected readonly unitShown = computed(
    () => !!this.unit() && !this.isOff() && !(this.big() && this.isUnset()),
  );
  /** The text of the field, which is as wide as that in digits. */
  protected readonly typed = linkedSignal(() => this.shown());
  /** The last step of a key, where the digits roll. */
  protected readonly stepped = signal<DigitStep | null>(null);
  /** Characters of the shown value, for the width of its field. */
  protected readonly chars = computed(() => Math.max(this.shown().length, 1));
  /** Of the widest number in a frame, so that a step moves neither of its keys. */
  protected readonly most = computed(() =>
    this.framed()
      ? Math.max(
          ...[this.max(), this.max() - this.step()].map(
            (value) => this.show(value).length,
          ),
        )
      : null,
  );
  /** The value as said; undefined when not set. */
  protected readonly spoken = computed(() =>
    this.isUnset() ? undefined : this.say(this.value()),
  );
  protected readonly fieldName = computed(() =>
    this.spokenUnit() ? `${this.label()}, ${this.spokenUnit()}` : this.label(),
  );

  public constructor() {
    addIcons({ addOutline, removeOutline });
  }

  /** A tap anywhere between the keys leads into the field. */
  protected focusField(event: Event): void {
    if (this.inDigits() && (event.target as Element).closest('.value')) {
      this.field().nativeElement.focus();
    }
  }

  protected change(
    direction: -1 | 1,
    field: HTMLInputElement,
    offWord: string,
    offSaid: string,
    unsetWord: string,
  ): void {
    const typed = this.stillTyped(offWord);
    if (typed === undefined && (direction < 0 ? this.atMin() : this.atMax())) {
      return;
    }
    const unset =
      typed === undefined ? this.isUnset() : typed === null && this.canUnset();
    const next = unset
      ? this.start()
      : steppedValue(
          typed ?? this.value(),
          this.isOff() || typed === null,
          direction,
          { ...this.bounds(), min: this.stepMin() ?? this.min() },
          this.goesBelow(),
        );
    if (typed !== undefined) {
      this.write(field, next, offWord);
    }
    if (this.inDigits() && next !== null) {
      const from = unset ? '' : this.show(typed ?? this.value());
      this.stepped.set({ from, to: this.show(next), by: direction });
    }
    this.set(next, offSaid, unsetWord);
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
    field: HTMLInputElement,
    offWord: string,
    offSaid: string,
    unsetWord: string,
  ): void {
    const typed = this.read(field.value, offWord);
    const current = this.isOff() || this.isUnset() ? null : this.value();
    const next = typed === undefined ? current : typed;
    this.write(field, next, offWord);
    if (next !== current) {
      this.set(next, offSaid, unsetWord);
    }
  }

  /**
   * What stands in the field and has not been taken yet; undefined for none.
   * WebKit leaves the focus in the field when a key is tapped, and the typed
   * number would be lost to the step.
   */
  private stillTyped(offWord: string): number | null | undefined {
    return this.inDigits() && this.typed() !== this.shown()
      ? this.read(this.typed(), offWord)
      : undefined;
  }

  /**
   * The value input does not change when a typed number is the current one or
   * is kept within the bounds to it, so the field is written here.
   */
  private write(
    field: HTMLInputElement,
    value: number | null,
    offWord: string,
  ): void {
    field.value =
      value === null ? (this.canUnset() ? '' : offWord) : this.show(value);
    this.typed.set(field.value);
  }

  private set(next: number | null, offSaid: string, unsetWord: string): void {
    this.valueChange.emit(next);
    this.announce.emit(
      next === null
        ? this.canUnset()
          ? `${this.label()} ${unsetWord}`
          : offSaid
        : `${this.label()} ${this.say(next)}`,
    );
  }

  private read(text: string, offWord: string): number | null | undefined {
    if (this.canUnset() && text.trim() === '') {
      return null;
    }
    return parseStepperValue(
      text,
      this.bounds(),
      this.notation()?.read ?? numberReader(documentLanguage()),
      this.canSwitchOff() ? offWord : this.canUnset() ? '' : undefined,
    );
  }

  private show(value: number): string {
    return (
      this.notation()?.show(value) ??
      rangeValueText(
        value,
        this.step(),
        '',
        this.language(),
        this.fixedDecimals(),
      )
    );
  }

  /** Said in the language of the device, which may not be the app's. */
  private say(value: number): string {
    return (
      this.notation()?.say(value) ??
      spokenValueText(value, this.step(), this.spokenUnit())
    );
  }
}
