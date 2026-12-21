import { TestBed } from '@angular/core/testing';

import { refreshTextScale } from '../../../classes/angular/text-scale';
import { HeaderButtonComponent } from '../header-button.component';

/**
 * Keyboards (Enter, Space) and screen readers (double tap with TalkBack)
 * activate a button with a click and nothing else.
 */
describe('HeaderButtonComponent', () => {
  for (const longPressEnabled of [false, true]) {
    it(`reports a click alone${longPressEnabled ? ' when it also takes a long press' : ''}`, () => {
      const fixture = TestBed.createComponent(HeaderButtonComponent);
      fixture.componentRef.setInput('icon', 'beanconqueror-add');
      fixture.componentRef.setInput('ariaLabel', 'Add brew');
      fixture.componentRef.setInput('longPressEnabled', longPressEnabled);
      fixture.detectChanges();
      const clicks: Event[] = [];
      fixture.componentInstance.clicked.subscribe((event) =>
        clicks.push(event),
      );

      (fixture.nativeElement as HTMLElement)
        .querySelector<HTMLElement>('ion-button')
        .click();

      expect(clicks.length).toBe(1);
    });
  }

  it('says that it opens a dialog only where it does', () => {
    const fixture = TestBed.createComponent(HeaderButtonComponent);
    fixture.componentRef.setInput('icon', 'beanconqueror-view');
    fixture.detectChanges();
    const button = (fixture.nativeElement as HTMLElement).querySelector(
      'ion-button',
    );
    expect(button.getAttribute('aria-haspopup')).toBeNull();

    fixture.componentRef.setInput('hasPopup', 'dialog');
    fixture.detectChanges();
    expect(button.getAttribute('aria-haspopup')).toBe('dialog');
  });

  it('shows a count on the symbol only above 0, hidden from screen readers', () => {
    const fixture = TestBed.createComponent(HeaderButtonComponent);
    fixture.componentRef.setInput('icon', 'options-outline');
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.badge')).toBeNull();

    fixture.componentRef.setInput('count', 2);
    fixture.detectChanges();
    const badge = element.querySelector('.badge');
    expect(badge.textContent.trim()).toBe('2');
    expect(badge.getAttribute('aria-hidden')).toBe('true');

    fixture.componentRef.setInput('count', 0);
    fixture.detectChanges();
    expect(element.querySelector('.badge')).toBeNull();
  });

  it('moves the count over the corner from 130 % text on, so the symbol stays free', () => {
    const root = document.documentElement;
    try {
      const fixture = TestBed.createComponent(HeaderButtonComponent);
      fixture.componentRef.setInput('icon', 'options-outline');
      fixture.componentRef.setInput('count', 2);
      root.style.fontSize = '24px';
      refreshTextScale(document);
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;
      document.body.appendChild(host);
      expect(host.classList).toContain('large-text');
      const badge = host.querySelector<HTMLElement>('.badge');
      expect(getComputedStyle(badge).top).toBe('-8px');
      expect(parseFloat(getComputedStyle(badge).fontSize)).toBeLessThanOrEqual(
        15.6,
      );

      root.style.fontSize = '';
      refreshTextScale(document);
      fixture.detectChanges();
      expect(host.classList).not.toContain('large-text');
      host.remove();
    } finally {
      root.style.fontSize = '';
      refreshTextScale(document);
    }
  });
});
