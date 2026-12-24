import { TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import english from '../../../../assets/i18n/en.json';
import { BaristaLivePage } from '../barista-live.page';

describe('BaristaLivePage', () => {
  it('says in its one heading what it is, and leads back to the profile', async () => {
    TestBed.configureTestingModule({
      providers: [provideTranslateService()],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', english);
    translate.use('en');
    const fixture = TestBed.createComponent(BaristaLivePage);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    const headings = element.querySelectorAll('[role=heading][aria-level="1"]');
    const back = element.querySelector('ion-back-button');
    expect([...headings].map(({ textContent }) => textContent)).toEqual([
      'Baristamode',
    ]);
    expect(back.getAttribute('aria-label')).toBe('Back');
    expect(back.defaultHref).toBe('/home/profile');
  });
});
