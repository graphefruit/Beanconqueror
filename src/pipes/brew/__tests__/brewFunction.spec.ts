import { TestBed } from '@angular/core/testing';

import { TranslateService } from '@ngx-translate/core';

import { Brew } from '../../../classes/brew/brew';
import { BREW_FUNCTION_PIPE_ENUM } from '../../../enums/brews/brewFunctionPipe';
import { BrewFunction } from '../brewFunction';

describe('BrewFunction pipe', () => {
  let language: string | undefined;
  let pipe: BrewFunction;
  let ratio: jasmine.Spy;
  let gramsPerLiter: jasmine.Spy;
  let brew: Brew;

  beforeEach(() => {
    language = 'de';
    TestBed.configureTestingModule({
      providers: [
        BrewFunction,
        {
          provide: TranslateService,
          useValue: { getCurrentLang: () => language },
        },
      ],
    });
    pipe = TestBed.inject(BrewFunction);
    ratio = jasmine.createSpy('getBrewRatio');
    gramsPerLiter = jasmine.createSpy('getGramsPerLiter');
    brew = {
      getBrewRatio: ratio,
      getGramsPerLiter: gramsPerLiter,
    } as unknown as Brew;
  });

  it('asks the brew for ratio and grams per litre in the app language', () => {
    pipe.transform(brew, BREW_FUNCTION_PIPE_ENUM.GET_BREW_RATIO);
    pipe.transform(brew, [BREW_FUNCTION_PIPE_ENUM.GET_GRAMS_PER_LITER, 36]);

    expect(ratio).toHaveBeenCalledWith('de');
    expect(gramsPerLiter).toHaveBeenCalledWith('de');
  });

  it('uses English before a language is set', () => {
    language = undefined;
    pipe.transform(brew, BREW_FUNCTION_PIPE_ENUM.GET_BREW_RATIO);

    expect(ratio).toHaveBeenCalledWith('en');
  });
});
