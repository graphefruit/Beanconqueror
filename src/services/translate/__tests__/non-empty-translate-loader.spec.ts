import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { TranslationObject } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';

import {
  dropEmptyTranslations,
  NonEmptyTranslateLoader,
  withPluralForms,
} from '../non-empty-translate-loader';

describe('dropEmptyTranslations', () => {
  const cases: {
    name: string;
    loaded: TranslationObject;
    kept: TranslationObject;
  }[] = [
    {
      name: 'drops an empty text',
      loaded: { VIEW: '', CLOSE: 'Chiudi' },
      kept: { CLOSE: 'Chiudi' },
    },
    {
      name: 'drops an empty text inside a group',
      loaded: { SCALE: { LOG: '', TARE: 'Tara' } },
      kept: { SCALE: { TARE: 'Tara' } },
    },
    {
      name: 'keeps a group whose texts are all empty as an empty group',
      loaded: { A11Y: { CLOSE: '' } },
      kept: { A11Y: {} },
    },
    {
      name: 'keeps a text of blanks',
      loaded: { SEPARATOR: ' ' },
      kept: { SEPARATOR: ' ' },
    },
    {
      name: 'keeps lists with their empty lines',
      loaded: { DESCRIPTION: ['Prima', '', 'Dopo'] },
      kept: { DESCRIPTION: ['Prima', '', 'Dopo'] },
    },
    {
      name: 'keeps null',
      loaded: { NOTHING: null },
      kept: { NOTHING: null },
    },
  ];

  for (const { name, loaded, kept } of cases) {
    it(name, () => {
      expect<unknown>(dropEmptyTranslations(loaded)).toEqual(kept);
    });
  }

  it('leaves the loaded texts unchanged', () => {
    const loaded: TranslationObject = { VIEW: '', SCALE: { LOG: '' } };

    dropEmptyTranslations(loaded);

    expect<unknown>(loaded).toEqual({ VIEW: '', SCALE: { LOG: '' } });
  });
});

describe('withPluralForms', () => {
  it('fills the missing forms of a group with its own plural text', () => {
    expect<unknown>(
      withPluralForms({ X_ONE: 'a', X_OTHER: 'b {{count}}' }),
    ).toEqual({
      X_ONE: 'a',
      X_TWO: 'b {{count}}',
      X_FEW: 'b {{count}}',
      X_MANY: 'b {{count}}',
      X_OTHER: 'b {{count}}',
    });
  });

  it('keeps the forms a language has', () => {
    const loaded = {
      X_ONE: '1',
      X_TWO: '2',
      X_FEW: '3',
      X_MANY: '5',
      X_OTHER: '100',
    };

    expect<unknown>(withPluralForms(loaded)).toEqual(loaded);
  });

  it('fills groups inside an area', () => {
    expect<unknown>(
      withPluralForms({ PROFILE_HUB: { HITS_OTHER: '{{count}} результатов' } }),
    ).toEqual({
      PROFILE_HUB: {
        HITS_ONE: '{{count}} результатов',
        HITS_TWO: '{{count}} результатов',
        HITS_FEW: '{{count}} результатов',
        HITS_MANY: '{{count}} результатов',
        HITS_OTHER: '{{count}} результатов',
      },
    });
  });

  it('leaves a group without a plural text to English', () => {
    expect<unknown>(withPluralForms({ X_ONE: 'a' })).toEqual({ X_ONE: 'a' });
  });

  it('leaves the loaded texts unchanged', () => {
    const loaded: TranslationObject = { X_OTHER: 'b' };

    withPluralForms(loaded);

    expect<unknown>(loaded).toEqual({ X_OTHER: 'b' });
  });
});

describe('NonEmptyTranslateLoader', () => {
  let http: HttpTestingController;
  let loader: NonEmptyTranslateLoader;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        NonEmptyTranslateLoader,
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    loader = TestBed.inject(NonEmptyTranslateLoader);
  });

  afterEach(() => http.verify());

  it('loads the language file of the app without its empty texts', async () => {
    const loaded = firstValueFrom(loader.getTranslation('it'));

    http
      .expectOne('./assets/i18n/it.json')
      .flush({ VIEW: '', CLOSE: 'Chiudi' });

    expect<unknown>(await loaded).toEqual({ CLOSE: 'Chiudi' });
  });

  it('fills a form left empty in Lokalise with the plural text of the language', async () => {
    const loaded = firstValueFrom(loader.getTranslation('ru'));

    http
      .expectOne('./assets/i18n/ru.json')
      .flush({ X_ONE: '{{count}} день', X_FEW: '', X_OTHER: '{{count}} дней' });

    expect<unknown>(await loaded).toEqual({
      X_ONE: '{{count}} день',
      X_TWO: '{{count}} дней',
      X_FEW: '{{count}} дней',
      X_MANY: '{{count}} дней',
      X_OTHER: '{{count}} дней',
    });
  });

  it('passes a failed load on', async () => {
    const loaded = firstValueFrom(loader.getTranslation('xx'));

    http
      .expectOne('./assets/i18n/xx.json')
      .flush('', { status: 404, statusText: 'Not Found' });

    await expectAsync(loaded).toBeRejected();
  });
});
