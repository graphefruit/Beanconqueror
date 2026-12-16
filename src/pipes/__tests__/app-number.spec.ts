import { TestBed } from '@angular/core/testing';

import { TranslateService } from '@ngx-translate/core';

import { AppNumberPipe } from '../app-number';

describe('AppNumberPipe', () => {
  let language: string | undefined;
  let pipe: AppNumberPipe;

  beforeEach(() => {
    language = 'de';
    TestBed.configureTestingModule({
      providers: [
        AppNumberPipe,
        {
          provide: TranslateService,
          useValue: { getCurrentLang: () => language },
        },
      ],
    });
    pipe = TestBed.inject(AppNumberPipe);
  });

  it('shows a number in the language of the app', () => {
    expect(pipe.transform(1.5, 1)).toBe('1,5');
    expect(pipe.transform(1072, 0)).toBe('1.072');
    expect(pipe.transform(12, 1, 1)).toBe('12,0');
  });

  it('follows a change of the language', () => {
    expect(pipe.transform(1.5, 1)).toBe('1,5');
    language = 'en';
    expect(pipe.transform(1.5, 1)).toBe('1.5');
  });

  it('shows English before a language is set and nothing for no number', () => {
    language = undefined;
    expect(pipe.transform(1.5, 1)).toBe('1.5');
    expect(pipe.transform(null)).toBe('');
    expect(pipe.transform(Number.NaN)).toBe('');
  });
});
