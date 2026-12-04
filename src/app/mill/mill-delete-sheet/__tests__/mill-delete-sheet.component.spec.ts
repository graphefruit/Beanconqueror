import { TestBed } from '@angular/core/testing';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

import {
  MILL_DELETE_CHOSEN,
  MillDeleteSheetComponent,
} from '../mill-delete-sheet.component';

describe('MillDeleteSheetComponent', () => {
  it('names the brews and closes with the answer chosen', async () => {
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      MILL_DELETE_SHEET_TITLE_OTHER: 'Wird in {{count}} Brühungen verwendet',
      MILL_DELETE_SHEET_TEXT_OTHER:
        'Löschen entfernt auch diese {{count}} Brühungen.',
      MILL_DELETE_SHEET_ARCHIVE: 'Stattdessen archivieren',
      MILL_DELETE_SHEET_DELETE_OTHER: 'Mühle und {{count}} Brühungen löschen',
    });
    translate.use('de');
    const fixture = TestBed.createComponent(MillDeleteSheetComponent);
    fixture.componentRef.setInput('brews', 3);
    fixture.detectChanges();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const modal = document.createElement('ion-modal');
    const dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    (modal as unknown as { dismiss: typeof dismiss }).dismiss = dismiss;
    modal.appendChild(element);

    expect(element.querySelector('[role="heading"]').textContent.trim()).toBe(
      'Wird in 3 Brühungen verwendet',
    );
    expect(element.querySelector('p').textContent).toBe(
      'Löschen entfernt auch diese 3 Brühungen.',
    );
    const [, archive, remove] = [
      ...element.querySelectorAll<HTMLElement>('ion-button'),
    ];
    expect(archive.textContent.trim()).toBe('Stattdessen archivieren');
    expect(remove.textContent.trim()).toBe('Mühle und 3 Brühungen löschen');

    remove.click();
    await fixture.whenStable();
    expect(dismiss).toHaveBeenCalledOnceWith('delete', MILL_DELETE_CHOSEN);
    archive.click();
    expect(dismiss).toHaveBeenCalledWith('archive', MILL_DELETE_CHOSEN);
  });
});
