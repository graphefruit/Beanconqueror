import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import {
  CardHeartComponent,
  CardRatingComponent,
  CardSignComponent,
  CardSignKind,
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
  const WORDS = {
    FROZEN_BEANS: 'Gefroren',
    BEAN_CARD_THAWED: 'Aufgetaut',
    A11Y: { SELF_ROASTED: 'Selbst geröstet' },
  };
  const SIGNS: [CardSignKind, string, string, string][] = [
    ['frozen', 'nodo-snowflake', 'Gefroren', '--bq-ice'],
    ['thawed', 'iconoven-thaw', 'Aufgetaut', '--bq-brass'],
    ['selfRoasted', 'nodo-flame', 'Selbst geröstet', '--bq-brass'],
  ];

  for (const [kind, name, word, colour] of SIGNS) {
    it(`leads "${word}" with its sign, or stands alone before a line that names it`, async () => {
      TestBed.configureTestingModule({
        providers: [provideTranslateService()],
      });
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation('de', WORDS);
      translate.use('de');
      const fixture = TestBed.createComponent(CardSignComponent);
      fixture.componentRef.setInput('kind', kind);
      await fixture.whenStable();
      const host = fixture.nativeElement as HTMLElement;
      host.style.setProperty(colour, 'rgb(1, 2, 3)');
      const icon = host.querySelector('ion-icon');

      expect((icon as HTMLElement & { name: string }).name).toBe(
        `beanconqueror-${name}`,
      );
      expect(icon.getAttribute('aria-hidden')).toBe('true');
      expect(getComputedStyle(icon).color).toBe('rgb(1, 2, 3)');
      expect(host.textContent.trim()).toBe(word);

      fixture.componentRef.setInput('word', false);
      await fixture.whenStable();
      expect(host.textContent.trim()).toBe('');
    });
  }
});
