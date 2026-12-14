import { TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { hideSheetHandle, SheetHeadComponent } from '../sheet-head.component';

describe('SheetHeadComponent', () => {
  it('heads the sheet with its title and closes it from "✕" at the end', () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', { CLOSE: 'Schließen' });
    translate.use('de');
    const fixture = TestBed.createComponent(SheetHeadComponent);
    fixture.componentRef.setInput('title', 'Leitungswasser gefiltert');
    const closed = jasmine.createSpy('closed');
    fixture.componentInstance.closed.subscribe(closed);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;

    const [text, close] = [...element.children] as HTMLElement[];
    const title = text.firstElementChild as HTMLElement;
    expect(title.tagName).toBe('H1');
    expect(title.textContent).toBe('Leitungswasser gefiltert');
    expect(title.getAttribute('tabindex')).toBe('-1');
    expect(close.getAttribute('aria-label')).toBe('Schließen');
    // 17, at most 24 at large text (V5 T2: a head of at most 96 at 200 %).
    document.body.appendChild(element);
    expect(getComputedStyle(title).fontSize).toBe('17px');
    document.documentElement.style.fontSize = '32px';
    expect(getComputedStyle(title).fontSize).toBe('24px');
    document.documentElement.style.removeProperty('font-size');
    element.remove();

    close.click();
    expect(closed).toHaveBeenCalledOnceWith(close);
  });

  it('leaves "✕" out while the sheet must not close', () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(SheetHeadComponent);
    fixture.componentRef.setInput('title', 'Wird geladen');
    fixture.componentRef.setInput('closable', false);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('h1')?.textContent).toBe('Wird geladen');
    expect(element.querySelector('button')).toBeNull();

    fixture.componentRef.setInput('closable', true);
    fixture.detectChanges();
    expect(element.querySelector('button.close')).not.toBeNull();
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
