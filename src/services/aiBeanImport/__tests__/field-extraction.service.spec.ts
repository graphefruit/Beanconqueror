import { TestBed } from '@angular/core/testing';

import { TranslateService } from '@ngx-translate/core';

import {
  BLEND_ORIGINS_PROMPT_TEMPLATE,
  FIELD_PROMPTS,
} from '../../../data/ai-import/ai-field-prompts';
import { IBeanParameter } from '../../../interfaces/parameter/iBeanParameter';
import { UIAlert } from '../../uiAlert';
import { UILog } from '../../uiLog';
import { UISettingsStorage } from '../../uiSettingsStorage';
import { AIImportExamplesService } from '../ai-import-examples.service';
import { FieldExtractionService } from '../field-extraction.service';
import { createExamples } from '../test-utils';

const LABEL = [
  'kaffee roesterei',
  'sunrise',
  'ethiopia guji',
  'washed heirloom',
  '1900 masl',
  'sca 87',
  '250g',
].join('\n');

/** The fields of the bean the person shows, all on unless overridden. */
function shown(overrides: Partial<IBeanParameter> = {}): IBeanParameter {
  return {
    roaster: true,
    bean_roasting_type: true,
    aromatics: true,
    decaffeinated: true,
    cupping_points: true,
    roastingDate: true,
    bean_information: true,
    region: true,
    variety: true,
    processing: true,
    elevation: true,
    farm: true,
    farmer: true,
    ...overrides,
  } as IBeanParameter;
}

/** The field a prompt asks for, by the first line of its template. */
function fieldOf(prompt: string): string {
  const blendHead = BLEND_ORIGINS_PROMPT_TEMPLATE.trim().split('\n')[0];
  if (prompt.trim().startsWith(blendHead)) {
    return 'blend';
  }
  const field = Object.keys(FIELD_PROMPTS).find((key) =>
    prompt.startsWith(FIELD_PROMPTS[key].promptTemplate.split('\n')[0]),
  );
  return field ?? 'unknown';
}

describe('FieldExtractionService', () => {
  let params: IBeanParameter;
  let answers: Record<string, string | Error>;
  let asked: string[];
  let spinner: jasmine.Spy;
  let logError: jasmine.Spy;
  let translations: Record<string, string>;
  let service: FieldExtractionService;

  beforeEach(() => {
    params = shown();
    asked = [];
    translations = {};
    answers = {
      name_and_roaster: '{"name": "SUNRISE", "roaster": "KAFFEE ROESTEREI"}',
      weight: '250g',
      bean_roasting_type: 'FILTER',
      aromatics: 'Peach, Jasmine',
      decaffeinated: 'false',
      cupping_points: '87',
      roastingDate: 'NOT_FOUND',
      beanMix: 'SINGLE_ORIGIN',
      country: '"Ethiopia"',
      region: 'Region: Guji',
      variety: '```\nHeirloom\n```',
      processing: 'Washed NOT_FOUND',
      elevation: '1900 MASL',
      farm: 'NOT_FOUND',
      farmer: '',
    };
    spinner = jasmine.createSpy('setLoadingSpinnerMessage');
    logError = jasmine.createSpy('error');
    TestBed.configureTestingModule({
      providers: [
        {
          provide: TranslateService,
          useValue: { instant: (key: string) => translations[key] ?? key },
        },
        {
          provide: UILog,
          useValue: {
            log: () => undefined,
            warn: () => undefined,
            error: logError,
          },
        },
        { provide: UIAlert, useValue: { setLoadingSpinnerMessage: spinner } },
        {
          provide: UISettingsStorage,
          useValue: {
            getSettings: () => ({ bean_manage_parameters: params }),
          },
        },
        {
          provide: AIImportExamplesService,
          useValue: {
            getMergedExamples: () => Promise.resolve(createExamples()),
          },
        },
      ],
    });
    service = TestBed.inject(FieldExtractionService);
    spyOn(
      service as unknown as { sendLLMMessage: (p: string) => Promise<string> },
      'sendLLMMessage',
    ).and.callFake((prompt: string) => {
      const field = fieldOf(prompt);
      asked.push(field);
      const answer = answers[field];
      return answer instanceof Error
        ? Promise.reject(answer)
        : Promise.resolve(answer ?? 'NOT_FOUND');
    });
  });

  it('reads a single origin bean field by field from the label', async () => {
    const bean = await service.extractAllFields(LABEL, ['en']);

    expect(bean.name).toBe('Sunrise');
    expect(bean.roaster).toBe('Kaffee Roesterei');
    expect(bean.weight).toBe(250);
    expect(bean.aromatics).toBe('Peach, Jasmine');
    expect(bean.decaffeinated).toBeFalse();
    expect(bean.cupping_points).toBe('87');
    expect(bean.bean_information.length).toBe(1);
    expect(bean.bean_information[0]).toEqual(
      jasmine.objectContaining({
        country: 'Ethiopia',
        region: 'Guji',
        variety: 'Heirloom',
        processing: 'Washed',
        elevation: '1900 MASL',
        farm: '',
        farmer: '',
      }),
    );
  });

  it('asks only for the fields the person shows', async () => {
    params = shown({
      roaster: false,
      bean_roasting_type: false,
      aromatics: false,
      decaffeinated: false,
      cupping_points: false,
      roastingDate: false,
      region: false,
      variety: false,
      processing: false,
      elevation: false,
      farm: false,
      farmer: false,
    });

    const bean = await service.extractAllFields(LABEL, ['en']);

    expect(asked).toEqual(['name_and_roaster', 'weight', 'beanMix', 'country']);
    expect(bean.roaster).toBe('');
    expect(bean.bean_information[0].country).toBe('Ethiopia');
  });

  it('asks nothing about the origin when the person hides it', async () => {
    params = shown({ bean_information: false });

    const bean = await service.extractAllFields(LABEL, ['en']);

    expect(asked).not.toContain('beanMix');
    expect(asked).not.toContain('country');
    expect(bean.bean_information.length).toBe(1);
  });

  it('drops answers that fail their check or are not on the label', async () => {
    answers.weight = 'heavy';
    answers.cupping_points = '92';
    answers.decaffeinated = 'NOT_FOUND';
    answers.bean_roasting_type = 'NOT_FOUND';
    answers.country = 'NOT_FOUND';
    answers.region = 'NOT_FOUND';
    answers.variety = 'NOT_FOUND';
    answers.processing = 'NOT_FOUND';
    answers.elevation = '2500 MASL';

    const bean = await service.extractAllFields(LABEL, ['en']);

    expect(bean.weight).toBe(0);
    expect(bean.cupping_points).toBe('');
    expect(bean.bean_information[0].country).toBe('');
    expect(bean.bean_information[0].elevation).toBe('');
  });

  it('goes on with the next field when one fails', async () => {
    answers.weight = new Error('timeout');
    answers.name_and_roaster = new Error('timeout');

    const bean = await service.extractAllFields(LABEL, ['en']);

    expect(bean.name).toBe('');
    expect(bean.weight).toBe(0);
    expect(bean.bean_information[0].country).toBe('Ethiopia');
    expect(logError).toHaveBeenCalled();
  });

  it('leaves name and roaster empty when their answer is no JSON', async () => {
    answers.name_and_roaster = 'Sunrise by Kaffee Roesterei';

    const bean = await service.extractAllFields(LABEL, ['en']);

    expect(bean.name).toBe('');
    expect(bean.roaster).toBe('');
  });

  describe('a blend', () => {
    beforeEach(() => {
      answers.beanMix = 'BLEND';
    });

    it('reads all origins at once and keeps the shown fields and the shares', async () => {
      params = shown({ farm: false });
      answers.blend = JSON.stringify([
        {
          country: 'Ethiopia',
          region: 'NOT_FOUND',
          farm: 'Konga',
          elevation: '1900 masl',
          percentage: 60,
        },
        { country: 'Brazil', variety: 42, percentage: 400 },
      ]);

      const bean = await service.extractAllFields(LABEL, ['en']);

      expect(asked).toContain('blend');
      expect(asked).not.toContain('country');
      expect(bean.bean_information.length).toBe(2);
      expect(bean.bean_information[0]).toEqual(
        jasmine.objectContaining({
          country: 'Ethiopia',
          region: '',
          farm: '',
          elevation: '1900 MASL',
          percentage: 60,
        }),
      );
      expect(bean.bean_information[1].country).toBe('Brazil');
      expect(bean.bean_information[1].variety).toBe('');
      expect(bean.bean_information[1].percentage).toBeFalsy();
    });

    it('takes a single object as the one origin', async () => {
      answers.blend = '```json\n{"country": "Kenya"}\n```';

      const bean = await service.extractAllFields(LABEL, ['en']);

      expect(bean.bean_information.map((one) => one.country)).toEqual([
        'Kenya',
      ]);
    });

    for (const [what, answer] of [
      ['no JSON', 'two origins'],
      ['an empty list', '[]'],
    ]) {
      it(`keeps one empty origin for ${what}`, async () => {
        answers.blend = answer;

        const bean = await service.extractAllFields(LABEL, ['en']);

        expect(bean.bean_information.length).toBe(1);
        expect(bean.bean_information[0].country).toBe('');
      });
    }
  });

  describe('the progress in the spinner', () => {
    it('names the step and the field by their translations', async () => {
      translations = {
        AI_IMPORT_STEP_ANALYZING: 'Analysing',
        AI_IMPORT_STEP_NAME_AND_ROASTER: 'name and roaster',
        AI_IMPORT_FIELD_WEIGHT: 'weight',
      };

      await service.extractAllFields(LABEL, ['en']);

      expect(spinner).toHaveBeenCalledWith('Analysing - name and roaster');
      expect(spinner).toHaveBeenCalledWith('Analysing - weight');
    });

    it('spells out a step and a field without a translation', async () => {
      await service.extractAllFields(LABEL, ['en']);

      expect(spinner).toHaveBeenCalledWith(
        'AI_IMPORT_STEP_ANALYZING - NAME AND ROASTER',
      );
      expect(spinner).toHaveBeenCalledWith(
        'AI_IMPORT_STEP_ANALYZING - Bean Roasting Type',
      );
    });

    it('never stops the import when the spinner fails', async () => {
      spinner.and.throwError('gone');

      const bean = await service.extractAllFields(LABEL, ['en']);

      expect(bean.name).toBe('Sunrise');
    });
  });

  it('hands back an empty bean when the import fails as a whole', async () => {
    const examples = TestBed.inject(AIImportExamplesService);
    spyOn(examples, 'getMergedExamples').and.rejectWith(new Error('offline'));

    const bean = await service.extractAllFields(LABEL, ['en']);

    expect(bean.name).toBe('');
    expect(bean.bean_information.length).toBe(1);
    expect(logError).toHaveBeenCalledWith(
      jasmine.stringContaining('Field extraction failed unexpectedly: offline'),
    );
  });
});
