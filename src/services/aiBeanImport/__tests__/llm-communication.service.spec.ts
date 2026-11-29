// The plugin object is a proxy that cannot be spied on; the web
// implementation behind it can.
import { CapgoLLMWeb } from '@capgo/capacitor-llm/dist/esm/web';

import {
  extractJsonFromResponse,
  sendLLMPrompt,
} from '../llm-communication.service';

describe('sendLLMPrompt', () => {
  it('returns the whole answer but logs only the start of prompt and answer', async () => {
    const prompt = 'Label: Roastery Example, Ethiopia Guji. '.repeat(10);
    const answer =
      '{"name":"Ethiopia Guji","roaster":"Roastery Example"}'.repeat(4);
    const listeners = new Map<string, (event: { text?: string }) => void>();
    spyOn(CapgoLLMWeb.prototype, 'setModel').and.resolveTo();
    spyOn(CapgoLLMWeb.prototype, 'createChat').and.resolveTo({ id: 'chat' });
    spyOn(CapgoLLMWeb.prototype, 'addListener').and.callFake(((
      eventName: string,
      callback: (event: { text?: string }) => void,
    ) => {
      listeners.set(eventName, callback);
      return Promise.resolve({ remove: () => Promise.resolve() });
    }) as never);
    spyOn(CapgoLLMWeb.prototype, 'sendMessage').and.callFake(() => {
      listeners.get('textFromAi')({ text: answer });
      listeners.get('aiFinished')({});
      return Promise.resolve();
    });
    const logger = {
      log: jasmine.createSpy('log'),
      error: jasmine.createSpy('error'),
    };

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
