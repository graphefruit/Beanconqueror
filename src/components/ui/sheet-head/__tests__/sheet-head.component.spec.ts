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
    // 17, at most 24 at large text (a head of at most 96 at 200 %).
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

  it('offers one symbol before "✕", named, in the target of "✕"', () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(SheetHeadComponent);
    fixture.componentRef.setInput('title', 'Bluetooth-Geräte suchen');
    fixture.componentRef.setInput('closable', false);
    fixture.componentRef.setInput('actionIcon', 'refresh-outline');
    fixture.componentRef.setInput('actionName', 'Erneut suchen');
    const acted = jasmine.createSpy('acted');
    fixture.componentInstance.acted.subscribe(acted);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;

    const buttons = element.querySelectorAll('button');
    expect(buttons.length).toBe(1);
    expect(buttons[0].getAttribute('aria-label')).toBe('Erneut suchen');
    expect(buttons[0].classList).toContain('close');
    expect(buttons[0].querySelector<HTMLIonIconElement>('ion-icon')?.name).toBe(
      'refresh-outline',
    );
    buttons[0].click();
    expect(acted).toHaveBeenCalledTimes(1);
  });

  it('shows a count on that symbol only above 0; its name says it', () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(SheetHeadComponent);
    fixture.componentRef.setInput('title', 'Bohne wählen');
    fixture.componentRef.setInput('actionIcon', 'options-outline');
    fixture.componentRef.setInput(
      'actionName',
      'Sortieren und filtern, 2 Filter aktiv',
    );
    fixture.detectChanges();
    const count = () =>
      (fixture.nativeElement as HTMLElement).querySelector('.action .badge');
    expect(count()).toBeNull();

    fixture.componentRef.setInput('actionCount', 2);
    fixture.detectChanges();
    expect(count()?.textContent).toBe('2');
    expect(count()?.getAttribute('aria-hidden')).toBe('true');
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
