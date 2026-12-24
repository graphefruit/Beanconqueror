import {
  booleanAttribute,
  Directive,
  input,
  OnDestroy,
  output,
} from '@angular/core';

/** A key goes on by itself once it has been held down this long … */
const HOLD_AFTER_MS = 420;
/** … nine steps a second. */
const HOLD_EVERY_MS = 110;

/** A finger that rests on the key neither selects its sign nor opens a menu. */
const HELD_STYLE =
  'touch-action: manipulation; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none';

/**
 * A key that steps a value: `(appHoldRepeat)` is one step, for a tap and, while
 * the key is held down, one after the other. The click that ends a hold is no
 * step of its own. A keyboard repeats its keys by itself, and a screen reader
 * taps.
 */
@Directive({
  selector: 'button[appHoldRepeat]',
  host: {
    '[style]': 'holdRepeats() ? heldStyle : null',
    '(click)': 'clicked($event)',
    '(pointerdown)': 'pressed($event)',
    '(pointerup)': 'stop()',
    '(pointercancel)': 'stop()',
    '(pointerleave)': 'stop()',
    '(window:blur)': 'stop()',
  },
})
export class HoldRepeatDirective implements OnDestroy {
  /** Whether it goes on while held down; else only a tap steps. */
  public readonly holdRepeats = input(true, { transform: booleanAttribute });
  /** One step. */
  public readonly appHoldRepeat = output();

  protected readonly heldStyle = HELD_STYLE;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** The key went on by itself since it was pressed. */
  private wentOn = false;

  public ngOnDestroy(): void {
    this.stop();
  }

  protected pressed(event: PointerEvent): void {
    this.stop();
    this.wentOn = false;
    if (this.holdRepeats() && event.isPrimary && event.button === 0) {
      this.timer = setTimeout(() => this.goOn(), HOLD_AFTER_MS);
    }
  }

  protected clicked(event: MouseEvent): void {
    // A click of the keyboard has no pointer (detail 0) and never ends a hold.
    const endsHold = this.wentOn && event.detail > 0;
    this.wentOn = false;
    if (!endsHold) {
      this.appHoldRepeat.emit();
    }
  }

  protected stop(): void {
    clearTimeout(this.timer);
  }

  private goOn(): void {
    this.wentOn = true;
    this.timer = setTimeout(() => this.goOn(), HOLD_EVERY_MS);
    this.appHoldRepeat.emit();
  }
}
