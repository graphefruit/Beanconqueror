import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { RecognisedMarkComponent } from '../recognised-mark.component';

describe('RecognisedMarkComponent', () => {
  it('shows a tick to the eye and says ", recognised"', async () => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), provideTranslateService()],
    });
    TestBed.inject(TranslateService).setTranslation('en', {
      A11Y: { CELL_RECOGNISED: 'recognised' },
    });
    TestBed.inject(TranslateService).use('en');
    const fixture = TestBed.createComponent(RecognisedMarkComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('svg')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
    expect(element.querySelector('.visually-hidden')?.textContent).toBe(
      ', recognised',
    );
  });
});
