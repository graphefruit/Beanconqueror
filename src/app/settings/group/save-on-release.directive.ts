import {
  Directive,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';

/** The value of an ion-range: one number, or two with dualKnobs. */
export type RangeValue = number | { lower: number; upper: number };

/**
 * A slider that reports its value once per release or keyboard step
 * (`ionChange`), not on every step of a drag (R9: one write per decision).
 * `shown` follows the knob while it is dragged, for the value next to it, and
 * the stored value otherwise.
 */
@Directive({
  selector: 'ion-range[appSaveOnRelease]',
  exportAs: 'bqRange',
  host: {
    '(ionInput)': 'slide($event.detail.value)',
    '(ionChange)': 'release($event.detail.value)',
  },
})
export class SaveOnReleaseDirective<T extends RangeValue> {
  /** The stored value. */
  public readonly appSaveOnRelease = input.required<T>();
  public readonly released = output<T>();
  public readonly shown = linkedSignal<T>(() => this.appSaveOnRelease());

  public constructor() {
    const range = inject<ElementRef<{ value: RangeValue }>>(ElementRef);
    effect(() => {
      range.nativeElement.value = this.shown();
    });
  }

  // The range reports the kind of value it was given.
  protected slide(value: RangeValue): void {
    this.shown.set(value as T);
  }

  protected release(value: RangeValue): void {
    this.released.emit(value as T);
  }
}
