import { Component, CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { OneLineDirective } from '../one-line.directive';

/** Stands in for the text area of Ionic, whose field lies in it. */
@Component({
  imports: [OneLineDirective],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `<ion-textarea appOneLine><textarea></textarea></ion-textarea>`,
})
class HostComponent {}

describe('OneLineDirective', () => {
  let field: HTMLTextAreaElement;

  beforeEach(() => {
    const element = TestBed.createComponent(HostComponent)
      .nativeElement as HTMLElement;
    document.body.append(element);
    field = element.querySelector('textarea');
  });

  afterEach(() => field.closest('ion-textarea').parentElement.remove());

  function press(init: KeyboardEventInit = {}): KeyboardEvent {
    const event = new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
      ...init,
    });
    field.dispatchEvent(event);
    return event;
  }

  it('ends the entry with Enter instead of breaking the line', () => {
    field.focus();
    expect(press().defaultPrevented).toBeTrue();
    expect(document.activeElement).not.toBe(field);
  });

  it('leaves Enter to a keyboard that still puts a word together', () => {
    field.focus();
    expect(press({ isComposing: true }).defaultPrevented).toBeFalse();
    expect(document.activeElement).toBe(field);
  });

  it('turns breaks that are pasted in into spaces before anybody reads them, the caret stays', () => {
    const read: string[] = [];
    field.addEventListener('input', () => read.push(field.value));
    field.value = 'Kiambu\nAA\n2026';
    field.setSelectionRange(9, 9);
    field.dispatchEvent(new Event('input', { bubbles: true }));

    expect(read).toEqual(['Kiambu AA 2026']);
    expect(field.selectionStart).toBe(9);
  });
});
