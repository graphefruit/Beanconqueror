import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { SelectOnFocusDirective } from '../select-on-focus.directive';
import { tapField, typeKeys } from './tap-field';

@Component({
  imports: [SelectOnFocusDirective],
  template: `<input [appSelectOnFocus]="on()" value="36,0" />`,
})
class HostComponent {
  public readonly on = signal(true);
}

describe('SelectOnFocusDirective', () => {
  let fixture: ComponentFixture<HostComponent>;
  let field: HTMLInputElement;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function selection(): number[] {
    return [field.selectionStart, field.selectionEnd];
  }

  beforeEach(() => {
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    document.body.append(element());
    field = element().querySelector('input');
    field.setSelectionRange(2, 2);
  });

  afterEach(() => element().remove());

  it('selects the whole text as the field gets the focus', () => {
    field.focus();

    expect(selection()).toEqual([0, 4]);
  });

  it('keeps it selected through the tap that brings the focus, so typing replaces it', () => {
    tapField(field, 2);
    expect(selection()).toEqual([0, 4]);

    typeKeys('4');
    expect(field.value).toBe('4');
  });

  it('leaves the caret to the next tap, whatever brought the focus', () => {
    tapField(field, 2);
    tapField(field, 3);
    expect(selection()).toEqual([3, 3]);

    field.blur();
    field.focus();
    tapField(field, 1);
    expect(selection()).toEqual([1, 1]);
  });

  it('leaves the field alone where it is off', () => {
    fixture.componentInstance.on.set(false);
    fixture.detectChanges();
    tapField(field, 2);

    expect(selection()).toEqual([2, 2]);
  });
});
