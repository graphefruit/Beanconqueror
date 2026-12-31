import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { HeaderComponent } from '../header.component';

@Component({
  imports: [HeaderComponent],
  template: `<app-header><h1 header-title>Beans</h1></app-header>`,
})
class ListHostComponent {}

describe('HeaderComponent', () => {
  it('shows the title as the level-1 heading of the screen', () => {
    const fixture = TestBed.createComponent(HeaderComponent);
    fixture.componentRef.setInput('title', 'Beans');
    fixture.detectChanges();

    const headings = (fixture.nativeElement as HTMLElement).querySelectorAll(
      'h1, [role="heading"]',
    );
    expect(headings.length).toBe(1);
    expect(headings[0].textContent.trim()).toBe('Beans');
  });

  it('leaves the place of the title to that of a list', () => {
    const fixture = TestBed.createComponent(ListHostComponent);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelectorAll('h1').length).toBe(1);
    expect(element.querySelector('.titles')).toBeNull();
  });
});
