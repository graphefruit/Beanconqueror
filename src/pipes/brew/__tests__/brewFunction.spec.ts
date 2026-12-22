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

  it('hands on what the brew answers for each of its questions', () => {
    const asked = {
      getFormattedTotalCoffeeTemperatureTime: () => 'temperature time',
      getFormattedTotalCoffeeBloomingTime: () => 'blooming time',
      getFormattedTotalCoffeeFirstDripTime: () => 'first drip time',
      getFormattedCoffeeBrewTime: () => 'coffee brew time',
      getFormattedTotalCoffeeBrewTime: () => 'brew time',
      getCalculatedBeanAge: () => 12,
      getExtractionYield: () => '20.5',
      isArchived: () => true,
      getPreparationToolName: (uuid: string) => `tool ${uuid}`,
    } as unknown as Brew;
    const answers = [
      [
        BREW_FUNCTION_PIPE_ENUM.FORMATTED_TOTAL_COFFEE_TEMPERATURE_TIME,
        'temperature time',
      ],
      [
        BREW_FUNCTION_PIPE_ENUM.FORMATTED_TOTAL_COFFEE_BLOOMING_TIME,
        'blooming time',
      ],
      [
        BREW_FUNCTION_PIPE_ENUM.FORMATTED_TOTAL_COFFEE_FIRST_DRIP_TIME,
        'first drip time',
      ],
      [BREW_FUNCTION_PIPE_ENUM.FORMATTED_COFFEE_BREW_TIME, 'coffee brew time'],
      [BREW_FUNCTION_PIPE_ENUM.FORMATTED_TOTAL_COFFEE_BREW_TIME, 'brew time'],
      [BREW_FUNCTION_PIPE_ENUM.GET_CALCULATED_BEAN_AGE, 12],
      [BREW_FUNCTION_PIPE_ENUM.GET_EXTRACTION_YIELD, '20.5'],
      [BREW_FUNCTION_PIPE_ENUM.IS_ARCHIVED, true],
    ] as const;
    for (const [question, answer] of answers) {
      expect(pipe.transform(asked, question))
        .withContext(question)
        .toBe(answer);
    }
    expect(
      pipe.transform(asked, [
        BREW_FUNCTION_PIPE_ENUM.GET_PREPARATION_TOOL_NAME,
        'kettle',
      ]),
    ).toBe('tool kettle');
  });
});
