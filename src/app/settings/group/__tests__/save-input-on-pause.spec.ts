import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { saveInputOnPause } from '../save-input-on-pause';

@Component({ template: '<input aria-label="Url" />' })
class PageComponent {
  public constructor() {
    saveInputOnPause();
  }
}

describe('saveInputOnPause', () => {
  it('ends the editing of a field when the app goes to the background', () => {
    const fixture = TestBed.createComponent(PageComponent);
    const input = (fixture.nativeElement as HTMLElement).querySelector('input');
    input.focus();
    const blurred = jasmine.createSpy('blur');
    input.addEventListener('blur', blurred);
    const hidden = spyOnProperty(document, 'hidden').and.returnValue(false);

    document.dispatchEvent(new Event('visibilitychange'));
    expect(blurred).not.toHaveBeenCalled();

    hidden.and.returnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(blurred).toHaveBeenCalledTimes(1);

    fixture.destroy();
    input.focus();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(blurred).toHaveBeenCalledTimes(1);
  });
});
