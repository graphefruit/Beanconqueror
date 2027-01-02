import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { RecognisedMarkComponent } from '../recognised-mark.component';

describe('RecognisedMarkComponent', () => {
  it('is a word that is said apart from the label before it', async () => {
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

    expect(element.textContent).toBe(', recognised');
    expect(element.querySelector('.visually-hidden')?.textContent).toBe(', ');
  });
});
