import { TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { SaveLineComponent } from '../save-line.component';

describe('SaveLineComponent', () => {
  it('saves on a tap and stays off while busy', () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', { SAVE: 'Speichern' });
    translate.use('de');
    const fixture = TestBed.createComponent(SaveLineComponent);
    const save = jasmine.createSpy('save');
    fixture.componentInstance.save.subscribe(save);
    fixture.detectChanges();
    const button = (
      fixture.nativeElement as HTMLElement
    ).querySelector<HTMLIonButtonElement>('ion-button');

    expect(button.textContent?.trim()).toBe('Speichern');
    expect(button.disabled).toBeFalse();
    button.click();
    expect(save).toHaveBeenCalledTimes(1);

    fixture.componentRef.setInput('busy', true);
    fixture.detectChanges();
    expect(button.disabled).toBeTrue();
  });

  it('shows a sign before its text only where it has one', () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(SaveLineComponent);
    const sign = () =>
      (fixture.nativeElement as HTMLElement).querySelector('ion-icon');
    fixture.detectChanges();
    expect(sign()).toBeNull();

    fixture.componentRef.setInput('icon', 'flash-outline');
    fixture.detectChanges();
    expect(sign().getAttribute('aria-hidden')).toBe('true');
    expect(sign().slot).toBe('start');
  });

  it('is a pill of 48 in 600 as the main action of a detail', () => {
    // The tokens of the app (bq-tokens.scss), which tests do not load.
    const tokens = { '--bq-space-12': '48px', '--bq-radius-pill': '9999px' };
    for (const [name, value] of Object.entries(tokens)) {
      document.documentElement.style.setProperty(name, value);
    }
    try {
      TestBed.configureTestingModule({
        providers: [provideTranslateService()],
      });
      const fixture = TestBed.createComponent(SaveLineComponent);
      fixture.componentRef.setInput('detail', true);
      fixture.detectChanges();
      const button = (fixture.nativeElement as HTMLElement).querySelector(
        'ion-button',
      );
      const style = getComputedStyle(button);
      expect(style.minHeight).toBe('48px');
      expect(style.fontWeight).toBe('600');
      expect(style.getPropertyValue('--border-radius').trim()).toBe('9999px');
    } finally {
      for (const name of Object.keys(tokens)) {
        document.documentElement.style.removeProperty(name);
      }
    }
  });
});
