import { ElementRef, inject, Injectable, type Signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';

import { combineLatest, fromEvent, map, merge, scan, startWith } from 'rxjs';

import { isField, leaveField } from '../../../services/a11y/leave-field';

/**
 * Whether somebody types in the form. What a value moves to another place, or takes away, waits
 * for that to be over: with its field would go the focus, and the keyboard of a phone.
 */
@Injectable()
export class FormTyping {
  /**
   * From the first field to the last one, also on the way from one to the next. The press that
   * leaves a field is part of it, or its click would come to where nothing is any more.
   */
  public readonly isTyping: Signal<boolean>;

  public constructor() {
    const page = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const focus = (type: 'focusin' | 'focusout') =>
      fromEvent<FocusEvent>(page, type);
    const isInField = merge(
      focus('focusin').pipe(map(({ target }) => target)),
      focus('focusout').pipe(map(({ relatedTarget }) => relatedTarget)),
    ).pipe(map((element) => isField(element) && page.contains(element)));
    const pointer = (type: 'pointerdown' | 'pointerup' | 'pointercancel') =>
      fromEvent(window, type, { capture: true });
    const isPressed = merge(
      pointer('pointerdown').pipe(map(() => true)),
      pointer('pointerup').pipe(map(() => false)),
      pointer('pointercancel').pipe(map(() => false)),
    ).pipe(startWith(false));
    this.isTyping = toSignal(
      combineLatest([isInField, isPressed]).pipe(
        scan(
          (wasTyping, [inField, pressed]) => inField || (wasTyping && pressed),
          false,
        ),
      ),
      { initialValue: false },
    );
    // "Back" puts the keyboard of Android away and leaves the field its focus.
    fromEvent(window, 'keyboardDidHide')
      .pipe(takeUntilDestroyed())
      .subscribe(() => leaveField(page));
  }
}
