import { TestBed } from '@angular/core/testing';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

import { hideSheetHandle, SheetHeadComponent } from '../sheet-head.component';

describe('SheetHeadComponent', () => {
  it('heads the sheet with its title and closes it from "✕" at the end', () => {
    TestBed.configureTestingModule({ imports: [TranslateModule.forRoot()] });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', { CLOSE: 'Schließen' });
    translate.use('de');
    const fixture = TestBed.createComponent(SheetHeadComponent);
    fixture.componentRef.setInput('title', 'Leitungswasser gefiltert');
    const closed = jasmine.createSpy('closed');
    fixture.componentInstance.closed.subscribe(closed);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;

    const [title, close] = [...element.children] as HTMLElement[];
    expect(title.tagName).toBe('H1');
    expect(title.textContent).toBe('Leitungswasser gefiltert');
    expect(title.getAttribute('tabindex')).toBe('-1');
    expect(close.getAttribute('aria-label')).toBe('Schließen');

    close.click();
    expect(closed).toHaveBeenCalledOnceWith(close);
  });

  it('takes the handle of a sheet out of the reading tree', () => {
    const modal = document.createElement('div');
    const handle = document.createElement('button');
    handle.className = 'modal-handle';
    modal.attachShadow({ mode: 'open' }).appendChild(handle);

    hideSheetHandle(modal);

    expect(handle.getAttribute('aria-hidden')).toBe('true');
  });
});
