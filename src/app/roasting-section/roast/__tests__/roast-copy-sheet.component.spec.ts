import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { RoastCopySheetComponent } from '../roast-copy-sheet.component';

describe('RoastCopySheetComponent', () => {
  it('lists each value with its label, a dash for none and where it comes from', async () => {
    TestBed.configureTestingModule({
      providers: [provideTranslateService(), provideZonelessChangeDetection()],
    });
    TestBed.inject(TranslateService).setTranslation('en', {
      NAME: 'Name',
      NOTES: 'Notes',
      DEGREE: 'Degree',
      VALUE: '{{value}} of 5',
      STAYS: 'stays with the green coffee',
    });
    TestBed.inject(TranslateService).use('en');
    const fixture = TestBed.createComponent(RoastCopySheetComponent);
    fixture.componentRef.setInput('rows', [
      { label: 'NAME', text: 'Kenya' },
      { label: 'NOTES', text: '', note: 'STAYS' },
      { label: 'DEGREE', key: 'VALUE', params: { value: '2' } },
    ]);
    fixture.detectChanges();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(
      [...element.querySelectorAll('.row')].map((row) =>
        row.textContent?.replace(/\s+/g, ' ').trim(),
      ),
    ).toEqual([
      'Name Kenya',
      'Notes – stays with the green coffee',
      'Degree 2 of 5',
    ]);
  });
});
