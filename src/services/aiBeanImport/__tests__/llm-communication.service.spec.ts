// The plugin object is a proxy that cannot be spied on; the web
// implementation behind it can.
import { Capacitor } from '@capacitor/core';
import { CapgoLLMWeb } from '@capgo/capacitor-llm/dist/esm/web';

import { GeminiNanoGenerateOptions } from '../../../native/android-native-calls-plugin';
import {
  extractJsonFromResponse,
  sendGeminiNanoPrompt,
  sendLLMPrompt,
} from '../llm-communication.service';

describe('sendLLMPrompt', () => {
  const prompt = 'Label: Roastery Example, Ethiopia Guji. '.repeat(10);
  let logger: { log: jasmine.Spy; error: jasmine.Spy };

  /** Apple Intelligence on an iPhone; `answer` is what it does with a prompt. */
  function onIphone(
    answer: (send: (event: string, text?: string) => void) => Promise<void>,
  ): void {
    const listeners = new Map<string, (event: { text?: string }) => void>();
    spyOn(Capacitor, 'getPlatform').and.returnValue('ios');
    spyOn(CapgoLLMWeb.prototype, 'setModel').and.resolveTo();
    spyOn(CapgoLLMWeb.prototype, 'createChat').and.resolveTo({ id: 'chat' });
    spyOn(CapgoLLMWeb.prototype, 'addListener').and.callFake(((
      eventName: string,
      callback: (event: { text?: string }) => void,
    ) => {
      listeners.set(eventName, callback);
      return Promise.resolve({ remove: () => Promise.resolve() });
    }) as never);
    spyOn(CapgoLLMWeb.prototype, 'sendMessage').and.callFake(() =>
      answer((event, text) => listeners.get(event)({ text })),
    );
  }

  beforeEach(() => {
    logger = {
      log: jasmine.createSpy('log'),
      error: jasmine.createSpy('error'),
    };
  });

  it('returns the whole answer but logs only the start of prompt and answer', async () => {
    const answer =
      '{"name":"Ethiopia Guji","roaster":"Roastery Example"}'.repeat(4);
    onIphone((send) => {
      send('textFromAi', answer);
      send('aiFinished');
      return Promise.resolve();
    });

    expect(await sendLLMPrompt(prompt, { logger })).toBe(answer);

    expect(logger.log.calls.allArgs()).toEqual([
      [
        `[Apple Intelligence] prompt: ${prompt.slice(0, 100)}… (${prompt.length} chars)`,
      ],
      [
        `[Apple Intelligence] response: ${answer.slice(0, 100)}… (${answer.length} chars)`,
      ],
    ]);
  });

  it('goes on at once when Apple Intelligence refuses a prompt', async () => {
    // It says "aiFinished" only after an answer, never after an error.
    onIphone(() => Promise.reject(new Error('Failed to get response')));
    const waited = new Promise<string>((resolve) =>
      setTimeout(() => resolve('waited for the time limit'), 100),
    );

    expect(
      await Promise.race([sendLLMPrompt(prompt, { logger }), waited]),
    ).toBe('');

    expect(logger.error).toHaveBeenCalledOnceWith(
      jasmine.stringContaining('[Apple Intelligence] error'),
    );
  });
});

describe('extractJsonFromResponse', () => {
  const bean = { name: 'Guji {Natural}', roaster: 'Example "Roastery"' };
  const beanJson = JSON.stringify(bean);
  const cases: [string, string, unknown][] = [
    ['plain object', beanJson, bean],
    ['plain array', '[{"country":"Ethiopia"}]', [{ country: 'Ethiopia' }]],
    ['json code block', '```json\n' + beanJson + '\n```', bean],
    ['upper-case fence label', '```JSON\n' + beanJson + '\n```', bean],
    [
      'explanation before the JSON',
      'Here is the extracted data:\n\n' + beanJson,
      bean,
    ],
    [
      'notes after the JSON',
      beanJson + '\n\nNote: the roast date {was} not found.',
      bean,
    ],
    [
      'explanation around a code block',
      'Sure! Here you go:\n```json\n' + beanJson + '\n```\nLet me know.',
      bean,
    ],
    [
      'a non-JSON block before the JSON block',
      '```\nOCR looked noisy\n```\n```json\n' + beanJson + '\n```',
      bean,
    ],
    [
      'a short bracket note before the JSON',
      'Label [1] side read:\n' + beanJson,
      bean,
    ],
    [
      'an array with explanation',
      'Origins:\n[{"country":"Kenya"},{"country":"Brazil"}]\nDone.',
      [{ country: 'Kenya' }, { country: 'Brazil' }],
    ],
    [
      'escaped quotes and brackets in strings',
      'Result: {"aromatics":"jam \\"}\\" and [berry]"} end',
      { aromatics: 'jam "}" and [berry]' },
    ],
    ['no JSON at all', 'I could not read the label.', null],
    ['truncated JSON', '```json\n{"name":"Guji","origins":[{"cou', null],
    ['empty answer', '', null],
  ];

  for (const [label, response, expected] of cases) {
    it(`reads ${label}`, () => {
      expect(extractJsonFromResponse(response)).toEqual(expected);
    });
  }
});

describe('llm-communication.service', () => {
  describe('sendGeminiNanoPrompt', () => {
    let logger: jasmine.SpyObj<{
      error: (msg: string) => void;
      log: (msg: string) => void;
    }>;

    beforeEach(() => {
      logger = jasmine.createSpyObj('logger', ['error', 'log']);
    });

    it('returns the generated text', async () => {
      const generate = jasmine
        .createSpy('generate')
        .and.resolveTo({ text: 'FILTER' });

      const result = await sendGeminiNanoPrompt(
        'What roast type is this coffee intended for?',
        { logger },
        generate,
      );

      expect(result).toBe('FILTER');
    });

    it('passes prompt and instructions to the native call', async () => {
      const generate = jasmine
        .createSpy('generate')
        .and.resolveTo({ text: 'en' });

      await sendGeminiNanoPrompt(
        'Detect the language',
        { instructions: 'Answer with an ISO code' },
        generate,
      );

      expect(generate).toHaveBeenCalledOnceWith({
        prompt: 'Detect the language',
        instructions: 'Answer with an ISO code',
        timeoutMs: 15000,
      } satisfies GeminiNanoGenerateOptions);
    });

    it('logs only the start of prompt and answer', async () => {
      const prompt = 'Label: Roastery Example, Ethiopia Guji. '.repeat(10);
      const answer = '{"name":"Ethiopia Guji"}'.repeat(8);
      const generate = jasmine
        .createSpy('generate')
        .and.resolveTo({ text: answer });

      expect(await sendGeminiNanoPrompt(prompt, { logger }, generate)).toBe(
        answer,
      );

      expect(logger.log.calls.allArgs()).toEqual([
        [
          `[Gemini Nano] prompt: ${prompt.slice(0, 100)}… (${prompt.length} chars)`,
        ],
        [
          `[Gemini Nano] response: ${answer.slice(0, 100)}… (${answer.length} chars)`,
        ],
      ]);
    });

    it('is what the Android app sends its prompts to', async () => {
      spyOn(Capacitor, 'getPlatform').and.returnValue('android');

      // Outside the app the Android plugin is missing and answers an error.
      expect(await sendLLMPrompt('prompt', { logger })).toBe('');

      expect(logger.error).toHaveBeenCalledWith(
        jasmine.stringContaining('[Gemini Nano] error'),
      );
    });

    it('returns an empty string and logs when the native call fails', async () => {
      const generate = jasmine
        .createSpy('generate')
        .and.rejectWith(new Error('AICore busy'));

      const result = await sendGeminiNanoPrompt('prompt', { logger }, generate);

      expect(result).toBe('');
      expect(logger.error).toHaveBeenCalledWith(
        jasmine.stringContaining('AICore busy'),
      );
    });

    it('returns an empty string when the native call times out', async () => {
      jasmine.clock().install();
      try {
        const generate = jasmine
          .createSpy('generate')
          .and.returnValue(new Promise<{ text: string }>(() => undefined));

        const resultPromise = sendGeminiNanoPrompt(
          'prompt',
          { timeoutMs: 1000, logger },
          generate,
        );
        jasmine.clock().tick(1000);

        expect(await resultPromise).toBe('');
        expect(logger.log).toHaveBeenCalledWith('LLM timeout');
      } finally {
        jasmine.clock().uninstall();
      }
    });
  });
});
