import { Directive, ElementRef, inject } from '@angular/core';

/**
 * A field for one line, e.g. a name, that wraps and grows where the line is
 * longer than the field: a text area without line breaks. Enter ends the entry
 * as in a field of one line, and a break that is pasted in becomes a space.
 */
@Directive({
  selector: 'ion-textarea[appOneLine]',
  host: {
    class: 'one-line',
    rows: '1',
    'auto-grow': 'true',
    enterkeyhint: 'done',
    '(keydown.enter)': 'endLine($event)',
  },
})
export class OneLineDirective {
  public constructor() {
    // Before Ionic hands on what the field holds.
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement.addEventListener(
      'input',
      ({ target }) => withoutBreaks(target as HTMLTextAreaElement),
      true,
    );
  }

  protected readonly endLine = endLine;
}

/** Ends the entry of a field of one line with Enter, unless that ends a word of another script. */
export function endLine(event: Event): void {
  if (!(event as KeyboardEvent).isComposing) {
    event.preventDefault();
    (event.target as HTMLElement).blur();
  }
}

/** Turns breaks that are pasted into `field` into spaces; the caret stays. */
export function withoutBreaks(
  field: HTMLInputElement | HTMLTextAreaElement,
): void {
  if (field.value.includes('\n')) {
    const { selectionStart: caret } = field;
    field.value = field.value.replaceAll('\n', ' ');
    field.setSelectionRange(caret, caret);
  }
}
