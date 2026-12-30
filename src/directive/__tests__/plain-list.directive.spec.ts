import { Component, CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { PlainListDirective } from '../plain-list.directive';

@Component({
  imports: [PlainListDirective],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `<ion-list plainList role="list"><span>Row</span></ion-list>`,
})
class HostComponent {}

describe('PlainListDirective', () => {
  it('takes the list role off the card once Ionic has set it', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    const list = (fixture.nativeElement as HTMLElement).querySelector(
      'ion-list',
    );
    expect(list.getAttribute('role')).toBe('none');
  });
});
