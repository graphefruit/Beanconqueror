import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { TranslateService, TranslationObject } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';

import { PluralKeyPipe } from '../../../pipes/plural-key';
import { provideAppTranslation } from '../non-empty-translate-loader';

const FILES: Record<string, TranslationObject> = {
  en: {
    HELLO: 'Hello',
    BYE: 'Bye',
    LATER: 'See you',
    DAYS_ONE: '{{count}} day',
    DAYS_OTHER: '{{count}} days',
  },
  de: {
    HELLO: 'Hallo',
    BYE: '',
    DAYS_ONE: '{{count}} Tag',
    DAYS_OTHER: '{{count}} Tage',
  },
  ru: {
    DAYS_ONE: '{{count}} день',
    DAYS_FEW: '{{count}} дня',
    DAYS_MANY: '{{count}} дней',
    DAYS_OTHER: '{{count}} дня',
  },
};

describe('the translation of the app', () => {
  let http: HttpTestingController;
  let translate: TranslateService;

  /** Answers every pending request for a language file. */
  function flushFiles(): void {
    for (const request of http.match((r) => r.url.startsWith('./assets/'))) {
      const lang = /i18n\/(\w+)\.json/.exec(request.request.url)?.[1] ?? '';
      request.flush(FILES[lang]);
    }
  }

  async function use(lang: string): Promise<void> {
    const switched = firstValueFrom(translate.use(lang));
    flushFiles();
    await switched;
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideAppTranslation(),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    translate = TestBed.inject(TranslateService);
    await use('en');
  });

  afterEach(() => http.verify());

  it('starts in English with English as the fallback', () => {
    expect(translate.getCurrentLang()).toBe('en');
    expect(translate.getFallbackLang()).toBe('en');
    expect(translate.instant('HELLO')).toBe('Hello');
  });

  it('switches the language at runtime and tells its listeners', async () => {
    const changes: string[] = [];
    translate.onLangChange.subscribe(({ lang }) => changes.push(lang));

    await use('de');
    expect(translate.getCurrentLang()).toBe('de');
    expect(translate.instant('HELLO')).toBe('Hallo');

    await use('en');
    expect(translate.instant('HELLO')).toBe('Hello');
    expect(changes).toEqual(['de', 'en']);
  });

  it('shows the English text for a missing and for an empty translation', async () => {
    await use('de');

    expect(translate.instant('LATER')).toBe('See you');
    expect(translate.instant('BYE')).toBe('Bye');
  });

  it('picks the plural form of the current language', async () => {
    const pipe = TestBed.runInInjectionContext(() => new PluralKeyPipe());
    const say = (count: number): string =>
      translate.instant(pipe.transform('DAYS', count), { count }) as string;

    expect([1, 2].map(say)).toEqual(['1 day', '2 days']);

    await use('de');
    expect([1, 2].map(say)).toEqual(['1 Tag', '2 Tage']);

    await use('ru');
    expect([1, 3, 5, 21].map(say)).toEqual([
      '1 день',
      '3 дня',
      '5 дней',
      '21 день',
    ]);
  });
});
