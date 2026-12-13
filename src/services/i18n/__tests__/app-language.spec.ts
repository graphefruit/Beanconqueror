import { computed, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { appLanguage, appText } from '../app-language';

describe('appLanguage and appText', () => {
  let translate: TranslateService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideTranslateService(), provideZonelessChangeDetection()],
    });
    translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', { HELLO: 'Hello {{name}}' });
    translate.setTranslation('de', { HELLO: 'Hallo {{name}}' });
    translate.use('en');
  });

  it('follows the language of the app', () => {
    const language = TestBed.runInInjectionContext(() => appLanguage());
    expect(language()).toBe('en');

    translate.use('de');
    expect(language()).toBe('de');
  });

  it('gives a computed text that follows a change of the language', () => {
    const text = TestBed.runInInjectionContext(() => appText());
    const greeting = computed(() => text('HELLO', { name: 'Ada' }));
    expect(greeting()).toBe('Hello Ada');

    translate.use('de');
    expect(greeting()).toBe('Hallo Ada');
  });
});
