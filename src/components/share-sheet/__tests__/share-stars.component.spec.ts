import { TestBed } from '@angular/core/testing';

import { ShareStarsComponent } from '../share-stars.component';

describe('ShareStarsComponent', () => {
  function stars(value: number): HTMLElement {
    const fixture = TestBed.createComponent(ShareStarsComponent);
    fixture.componentRef.setInput('stars', value);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const kinds = (host: HTMLElement) =>
    [...host.querySelectorAll('[data-star]')].map((star) =>
      star.getAttribute('data-star'),
    );

  it('draws five stars, full ones filled and empty ones outlined, out of the reading', () => {
    const host = stars(3);

    expect(kinds(host)).toEqual(['full', 'full', 'full', 'empty', 'empty']);
    expect(host.getAttribute('aria-hidden')).toBe('true');
    const [full, , , empty] = [...host.querySelectorAll('path')];
    expect(getComputedStyle(full).fill).not.toBe('none');
    expect(getComputedStyle(empty).fill).toBe('none');
  });

  it('fills the first half of a half star', () => {
    const host = stars(3.5);

    expect(kinds(host)).toEqual(['full', 'full', 'full', 'half', 'empty']);
    const half = host.querySelector('[data-star="half"]');
    const filled = half.querySelectorAll('svg')[1];
    expect(getComputedStyle(filled).clipPath).toBe('inset(0px 50% 0px 0px)');
  });
});
