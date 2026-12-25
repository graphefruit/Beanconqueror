import { booleanAttribute, Directive, input } from '@angular/core';

/**
 * The whole text of a field is selected as the field gets the focus, so what is
 * typed takes its place: for a number, which one replaces rather than corrects.
 * The next tap sets the caret as usual.
 *
 * WebKit sets the caret as the press that brought the focus is let go, unless
 * that is prevented.
 */
@Directive({
  selector: 'input[appSelectOnFocus]',
  host: {
    '(mousedown)': 'pressed($event)',
    '(focus)': 'entered($event)',
    '(mouseup)': 'released($event)',
  },
})
export class SelectOnFocusDirective {
  /** Whether it does so; else the field is as without it. */
  public readonly appSelectOnFocus = input(true, {
    transform: booleanAttribute,
  });
  private bringsFocus = false;

  protected pressed(event: Event): void {
    this.bringsFocus =
      this.appSelectOnFocus() && event.target !== document.activeElement;
  }

  protected entered(event: Event): void {
    if (this.appSelectOnFocus()) {
      (event.target as HTMLInputElement).select();
    }
  }

  protected released(event: Event): void {
    if (this.bringsFocus) {
      event.preventDefault();
    }
    this.bringsFocus = false;
  }
}
