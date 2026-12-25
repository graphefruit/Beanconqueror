import { ElementRef, inject, Injectable, type Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';

import { fromEvent, map, merge } from 'rxjs';

import { isField } from '../../../services/a11y/leave-field';

/**
 * Whether somebody types in the form. What a value moves to another place, or takes away, waits
 * for that to be over: with its field would go the focus, and the keyboard of a phone.
 */
@Injectable()
export class FormTyping {
  /** From the first field to the last one, also on the way from one to the next. */
  public readonly isTyping: Signal<boolean>;

  public constructor() {
    const page = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const focus = (type: 'focusin' | 'focusout') =>
      fromEvent<FocusEvent>(page, type);
    this.isTyping = toSignal(
      merge(
        focus('focusin').pipe(map(({ target }) => target)),
        focus('focusout').pipe(map(({ relatedTarget }) => relatedTarget)),
      ).pipe(map((element) => isField(element) && page.contains(element))),
      { initialValue: false },
    );
  }
}
