import { Component, signal, ViewEncapsulation } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { CardRatingComponent } from '../card-marks.component';

@Component({
  imports: [CardRatingComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrl: '../../../../theme/bq-tokens.scss',
  template: `<app-card-rating
    style="color: rgb(1, 2, 3)"
    [rating]="{ label: 'Rating', shown: shown(), spoken: '4 of 5' }"
  />`,
})
class HostComponent {
  public readonly shown = signal('★ 4');
}

describe('CardRatingComponent with the tokens of the app', () => {
  it('draws the star in brass and the number in the ink of the card', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    const seen = (fixture.nativeElement as HTMLElement).querySelector(
      'app-card-rating [aria-hidden]',
    );

    expect(seen.textContent).toBe('★ 4');
    expect(getComputedStyle(seen).color).toBe('rgb(1, 2, 3)');
    const star = seen.querySelector('.star');
    expect(star?.textContent.trim()).toBe('★');
    expect(star && getComputedStyle(star).color).toBe('rgb(130, 86, 52)');
  });

  it('has no star where the scale is not one of stars', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.shown.set('8/10');
    await fixture.whenStable();
    const seen = (fixture.nativeElement as HTMLElement).querySelector(
      'app-card-rating [aria-hidden]',
    );

    expect(seen.textContent).toBe('8/10');
    expect(seen.querySelector('.star')).toBeNull();
  });
});
