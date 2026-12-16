import { TestBed } from '@angular/core/testing';

import { TranslateService } from '@ngx-translate/core';

import { PluralKeyPipe } from '../plural-key';

describe('PluralKeyPipe', () => {
  let language: string | undefined;
  let pipe: PluralKeyPipe;

  beforeEach(() => {
    language = 'pl';
    TestBed.configureTestingModule({
      providers: [
        PluralKeyPipe,
        {
          provide: TranslateService,
          useValue: { getCurrentLang: () => language },
        },
      ],
    });
    pipe = TestBed.inject(PluralKeyPipe);
  });

  it('chooses the form for the count in the language of the app', () => {
    expect(pipe.transform('BEAN_AGE.DAYS', 4)).toBe('BEAN_AGE.DAYS_FEW');
    expect(pipe.transform('BEAN_AGE.DAYS', 5)).toBe('BEAN_AGE.DAYS_MANY');
  });

  it('follows a change of the language and uses English before one is set', () => {
    language = 'he';
    expect(pipe.transform('X', 2)).toBe('X_TWO');
    language = undefined;
    expect(pipe.transform('X', 1)).toBe('X_ONE');
  });
});
