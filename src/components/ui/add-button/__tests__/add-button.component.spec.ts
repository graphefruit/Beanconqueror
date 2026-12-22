import { Component, DestroyRef, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { IonContent } from '@ionic/angular';

import { AddButtonComponent, ScrollAway } from '../add-button.component';

@Component({
  imports: [AddButtonComponent],
  template: `<app-add-button
    label="Mühle hinzufügen"
    [away]="away()"
    [typing]="typing()"
    (pressed)="pressed = pressed + 1"
  />`,
})
class HostComponent {
  public readonly away = signal(false);
  public readonly typing = signal(false);
  public pressed = 0;
}

describe('AddButtonComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  function host(): HTMLElement {
    return (fixture.nativeElement as HTMLElement).querySelector(
      'app-add-button',
    );
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('is a button named for its list, its icon hidden', () => {
    const button = host().querySelector('button');
    expect(button.getAttribute('aria-label')).toBe('Mühle hinzufügen');
    expect(button.querySelector('ion-icon').getAttribute('aria-hidden')).toBe(
      'true',
    );
    button.click();
    expect(fixture.componentInstance.pressed).toBe(1);
  });

  it('floats round, 56 wide, in the bottom end corner (V5 T4)', () => {
    const button = host().querySelector('button');
    const style = getComputedStyle(button);
    expect(style.width).toBe('56px');
    expect(style.height).toBe('56px');
    expect(style.borderRadius).toBe('50%');
    expect(getComputedStyle(host()).position).toBe('fixed');
  });

  it('leaves the reach of touch, keyboard and screen readers while away', async () => {
    expect(host().classList).not.toContain('away');
    expect(host().hasAttribute('inert')).toBeFalse();

    fixture.componentInstance.away.set(true);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(host().classList).toContain('away');
    expect(host().hasAttribute('inert')).toBeTrue();
  });

  // Messages stand above its place (UIToast), also while it is away.
  it('keeps its place while away, only the button slides out', async () => {
    // Read where the slide ends, with the space the app's theme defines.
    const still = document.createElement('style');
    still.textContent =
      ':root { --bq-space-4: 16px; } app-add-button, app-add-button * { transition: none !important; }';
    document.head.append(still);
    try {
      const place = host().getBoundingClientRect().top;

      fixture.componentInstance.away.set(true);
      fixture.detectChanges();
      await fixture.whenStable();

      expect(getComputedStyle(host()).transform).toBe('none');
      expect(host().getBoundingClientRect().top).toBe(place);
      const button = getComputedStyle(host().querySelector('button'));
      expect(button.opacity).toBe('0');
      expect(button.transform).not.toBe('none');
    } finally {
      still.remove();
    }
  });

  // Hidden, it is no stop of Tab nor of a screen reader; it comes back once
  // the search is left or empty with the keyboard closed (ListHeadComponent).
  it('makes room while the search is used and leaves every reach meanwhile', async () => {
    fixture.componentInstance.typing.set(true);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(host().classList).toContain('away');
    expect(host().hasAttribute('inert')).toBeTrue();
  });
});

describe('ScrollAway', () => {
  it('goes away while scrolling down and comes back while scrolling up', () => {
    const scroll = new ScrollAway();
    expect(scroll.away()).toBeFalse();

    scroll.scrolled(4);
    expect(scroll.away()).toBeFalse();
    scroll.scrolled(40);
    expect(scroll.away()).toBeTrue();
    scroll.scrolled(400);
    expect(scroll.away()).toBeTrue();
    // A small step back is no change of direction.
    scroll.scrolled(394);
    expect(scroll.away()).toBeTrue();
    scroll.scrolled(380);
    expect(scroll.away()).toBeFalse();
    scroll.scrolled(370);
    expect(scroll.away()).toBeFalse();
    // Down again from the lowest point.
    scroll.scrolled(379);
    expect(scroll.away()).toBeTrue();
  });

  it('is there at the top of the list, also when it bounces above it', () => {
    const scroll = new ScrollAway();
    scroll.scrolled(300);
    expect(scroll.away()).toBeTrue();

    scroll.scrolled(-20);
    expect(scroll.away()).toBeFalse();
  });

  it('follows the scrolling of an element until it is let go', () => {
    const scroll = new ScrollAway();
    const element = document.createElement('div');
    const stop = scroll.follow(element);

    Object.defineProperty(element, 'scrollTop', {
      configurable: true,
      value: 200,
    });
    element.dispatchEvent(new Event('scroll'));
    expect(scroll.away()).toBeTrue();

    stop();
    Object.defineProperty(element, 'scrollTop', {
      configurable: true,
      value: 0,
    });
    element.dispatchEvent(new Event('scroll'));
    expect(scroll.away()).toBeTrue();
  });

  it('follows the scrolling of a list content until its screen ends', async () => {
    const scroll = new ScrollAway();
    const element = document.createElement('div');
    const content = {
      getScrollElement: () => Promise.resolve(element),
    } as unknown as IonContent;
    let ended: () => void = () => undefined;
    const destroyRef = {
      destroyed: false,
      onDestroy: (callback: () => void) => (ended = callback),
    } as unknown as DestroyRef;

    await scroll.followContent(content, destroyRef);
    Object.defineProperty(element, 'scrollTop', { value: 200 });
    element.dispatchEvent(new Event('scroll'));
    expect(scroll.away()).toBeTrue();

    ended();
    scroll.scrolled(0);
    element.dispatchEvent(new Event('scroll'));
    expect(scroll.away()).toBeFalse();
    // Without a content there is nothing to follow.
    await scroll.followContent(undefined, destroyRef);
  });
});
