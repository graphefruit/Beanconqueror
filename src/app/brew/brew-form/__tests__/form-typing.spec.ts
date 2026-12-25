import { ElementRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { FormTyping } from '../form-typing';

describe('typing in a form', () => {
  let page: HTMLElement;
  let outside: HTMLInputElement;
  let typing: FormTyping;

  beforeEach(() => {
    page = document.createElement('div');
    page.innerHTML =
      '<input id="dose"><textarea id="note"></textarea><button id="key">Key</button>';
    outside = document.createElement('input');
    document.body.append(page, outside);
    TestBed.configureTestingModule({
      providers: [
        FormTyping,
        { provide: ElementRef, useValue: new ElementRef(page) },
      ],
    });
    typing = TestBed.inject(FormTyping);
  });
  afterEach(() => {
    page.remove();
    outside.remove();
  });

  const find = (id: string) => page.querySelector<HTMLElement>(`#${id}`);
  const isTypingAt = (element: HTMLElement) => {
    element.focus();
    return typing.isTyping();
  };

  it('is what somebody does in a field of it, and nowhere else', () => {
    expect(typing.isTyping()).toBeFalse();
    expect(isTypingAt(find('dose'))).toBeTrue();
    expect(isTypingAt(find('key'))).toBeFalse();
    expect(isTypingAt(find('note'))).toBeTrue();
    expect(isTypingAt(outside)).toBeFalse();

    find('dose').focus();
    find('dose').blur();
    expect(typing.isTyping()).toBeFalse();
  });

  it('does not end on the way from one field to the next', () => {
    const seen: boolean[] = [];
    find('dose').focus();
    page.addEventListener('focusout', () => seen.push(typing.isTyping()));
    find('note').focus();
    expect(seen).toEqual([true]);
  });
});
