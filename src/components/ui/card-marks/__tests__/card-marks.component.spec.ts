import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import {
  CardHeartComponent,
  CardRatingComponent,
  CardSignComponent,
} from '../card-marks.component';

@Component({
  imports: [CardHeartComponent, CardRatingComponent],
  template: `
    <app-card-rating [rating]="rating" />
    <app-card-heart
      [on]="on()"
      label="Favorit, Kiambu AA"
      (toggled)="on.set(!on())"
    />
  `,
})
class HostComponent {
  public readonly rating = {
    label: 'Bewertung',
    shown: '★ 4,5',
    spoken: '4,5 von 5',
  };
  public readonly on = signal(false);
}

describe('card marks', () => {
  it('shows the rating and says it with its label and scale', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const rating = (fixture.nativeElement as HTMLElement).querySelector(
      'app-card-rating',
    );

    expect(rating?.querySelector('[aria-hidden]')?.textContent).toBe('★ 4,5');
    expect(rating?.querySelector('.visually-hidden')?.textContent).toBe(
      'Bewertung 4,5 von 5',
    );
  });

  it('is a heart that keeps its name and tells its state', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const heart = (
      fixture.nativeElement as HTMLElement
    ).querySelector<HTMLButtonElement>('button.heart');

    expect(heart.getAttribute('aria-label')).toBe('Favorit, Kiambu AA');
    expect(heart.getAttribute('aria-pressed')).toBe('false');
    const icon = () =>
      (heart.querySelector('ion-icon') as HTMLElement & { name: string }).name;
    expect(icon()).toBe('heart-outline');

    heart.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(heart.getAttribute('aria-pressed')).toBe('true');
    expect(icon()).toBe('heart');
  });
});

describe('card sign', () => {
  it('shows its icon only to the eye and says `said` where given', async () => {
    const fixture = TestBed.createComponent(CardSignComponent);
    fixture.componentRef.setInput('icon', 'beanconqueror-nodo-snowflake');
    fixture.detectChanges();
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;

    const icon = host.querySelector('ion-icon');
    expect(icon.getAttribute('name')).toBe('beanconqueror-nodo-snowflake');
    expect(icon.getAttribute('aria-hidden')).toBe('true');
    expect(host.querySelector('.visually-hidden')).toBeNull();

    fixture.componentRef.setInput('said', 'Gefroren');
    fixture.detectChanges();
    expect(host.querySelector('.visually-hidden')?.textContent).toBe(
      'Gefroren',
    );
  });
});
