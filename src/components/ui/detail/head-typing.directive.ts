import {
  Directive,
  linkedSignal,
  OnDestroy,
  signal,
  untracked,
} from '@angular/core';

/**
 * On the content of a form: whether a field of words is typed in, for the head of the form
 * (`app-detail-head [typing]`), whose name then keeps to one line. It unfolds once the
 * finger that has left the field is up again, as it moves the key below it.
 */
@Directive({
  selector: '[appHeadTyping]',
  exportAs: 'headTyping',
  host: {
    '(focusin)': 'follow($event)',
    '(focusout)': 'inWords.set(false)',
    '(pointerdown)': 'pressed.set(true)',
    '(window:pointerup)': 'released()',
    '(window:pointercancel)': 'released()',
  },
})
export class HeadTypingDirective implements OnDestroy {
  protected readonly inWords = signal(false);
  protected readonly pressed = signal(false);
  private release?: ReturnType<typeof setTimeout>;

  public readonly typing = linkedSignal<boolean, boolean>({
    source: () => this.inWords() || this.pressed(),
    computation: (held, before) =>
      held && (untracked(this.inWords) || !!before?.value),
  }).asReadonly();

  public ngOnDestroy(): void {
    clearTimeout(this.release);
  }

  protected follow({ target }: FocusEvent): void {
    this.inWords.set(
      // A field with suggestions is a line of its own kind.
      (target as Element).matches('textarea, input[role="combobox"]'),
    );
  }

  /** After the click, whose target would move before it. */
  protected released(): void {
    clearTimeout(this.release);
    this.release = setTimeout(() => this.pressed.set(false));
  }
}
