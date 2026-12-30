import { AI_PROVIDER_ENUM } from '../../../enums/settings/aiProvider';
import { createAIBeanImportError } from '../../../services/aiBeanImport/ai-bean-import-error';
import {
  AiImportAction,
  AiImportProblem,
  aiImportProblem,
  aiImportProblemView,
  aiImportSteps,
  aiProviderNameKey,
  readinessProblem,
} from '../bean-ai-import-rules';

/** An HTTP error of the provider, as the cloud request throws it. */
function http(status: number): Error {
  return Object.assign(
    new Error(`Cloud LLM API error (${status}): {"error":"sk-secret"}`),
    { status },
  );
}

function named(name: string, message: string): Error {
  return Object.assign(new Error(message), { name });
}

/** As the import service hands it on: the step and the cause inside. */
function failedAt(
  step: 'ocr' | 'page' | 'cloud_api' | 'processing',
  cause: unknown,
): Error {
  return createAIBeanImportError(`[${step}] failed`, step, cause);
}

describe('bean AI import rules', () => {
  describe('aiImportProblem', () => {
    const cases: [string, unknown, AiImportProblem][] = [
      [
        'no text on the photos',
        failedAt('ocr', new Error('No text found on the photos')),
        { kind: 'noText' },
      ],
      [
        'a product page that cannot be read',
        failedAt('page', new Error('Product page could not be read')),
        { kind: 'pageUnreadable' },
      ],
      [
        'a rejected key (401)',
        failedAt('cloud_api', http(401)),
        { kind: 'key', status: 401 },
      ],
      [
        'a forbidden key (403)',
        failedAt('cloud_api', http(403)),
        { kind: 'key', status: 403 },
      ],
      [
        'an unknown model (404)',
        failedAt('cloud_api', http(404)),
        { kind: 'model', status: 404 },
      ],
      [
        'the limit (429)',
        failedAt('cloud_api', http(429)),
        { kind: 'limit', status: 429 },
      ],
      [
        'a failure of the provider (503)',
        failedAt('cloud_api', http(503)),
        { kind: 'providerDown', status: 503 },
      ],
      [
        'a bad request (400)',
        failedAt('cloud_api', http(400)),
        { kind: 'rejected', status: 400 },
      ],
      [
        'a payment required (402)',
        failedAt('cloud_api', http(402)),
        { kind: 'rejected', status: 402 },
      ],
      [
        'a time-out of the provider (408)',
        failedAt('cloud_api', http(408)),
        { kind: 'noAnswer', status: 408 },
      ],
      [
        'a time-out',
        failedAt(
          'cloud_api',
          named(
            'TimeoutError',
            'Cloud LLM request timed out after 120 seconds',
          ),
        ),
        { kind: 'noAnswer' },
      ],
      [
        'no network in Chrome',
        failedAt('cloud_api', new TypeError('Failed to fetch')),
        { kind: 'noAnswer' },
      ],
      [
        'no network in Safari',
        failedAt('cloud_api', new TypeError('Load failed')),
        { kind: 'noAnswer' },
      ],
      [
        'an answer that is no JSON',
        failedAt(
          'cloud_api',
          new Error('Failed to parse JSON from cloud LLM response'),
        ),
        { kind: 'unreadable' },
      ],
      [
        'a failure of the model on the device',
        failedAt('processing', new Error('Model crashed')),
        { kind: 'unreadable' },
      ],
      ['a thrown text', 'broken', { kind: 'unreadable' }],
      ['nothing at all', undefined, { kind: 'unreadable' }],
    ];
    for (const [what, error, problem] of cases) {
      it(`names ${what}`, () => {
        expect(aiImportProblem(error)).toEqual(problem);
      });
    }

    // The message of a native error is in the language of the device.
    const native: [string, string, AiImportProblem][] = [
      [
        'NSURLErrorDomain',
        'Es besteht anscheinend keine Verbindung zum Internet.',
        { kind: 'noAnswer' },
      ],
      [
        'UnknownHostException',
        'Unable to resolve host "api.example": No address associated with hostname',
        { kind: 'noAnswer' },
      ],
      [
        'ConnectException',
        'Failed to connect to api.example/10.0.0.2:443',
        { kind: 'noAnswer' },
      ],
      [
        'SocketTimeoutException',
        'failed to connect to api.example/10.0.0.2 (port 443) after 10000ms',
        { kind: 'noAnswer' },
      ],
      ['SocketException', 'Connection reset', { kind: 'noAnswer' }],
      ['JSONException', 'End of input at character 0', { kind: 'unreadable' }],
    ];
    for (const [code, message, problem] of native) {
      it(`takes the native error ${code} as ${problem.kind}`, () => {
        const cause = Object.assign(new Error(message), { code });

        expect(aiImportProblem(failedAt('cloud_api', cause))).toEqual(problem);
      });
    }

    it('reads the status of an error that wraps itself no deeper than five', () => {
      let error: object = http(401);
      for (let i = 0; i < 6; i++) {
        error = { originalError: error };
      }

      expect(aiImportProblem(error)).toEqual({ kind: 'unreadable' });
    });
  });

  describe('readinessProblem', () => {
    const cases: [string | undefined, AiImportProblem][] = [
      ['CLOUD_AI_NOT_CONFIGURED', { kind: 'setup' }],
      ['APPLE_INTELLIGENCE_USE_ON_DEVICE', { kind: 'setup' }],
      ['AI_IMPORT_REQUIRES_APPLE_INTELLIGENCE', { kind: 'appleOff' }],
      ['AI_IMPORT_GEMINI_NANO_DOWNLOAD_STARTED', { kind: 'nanoLoading' }],
      ['AI_IMPORT_GEMINI_NANO_DOWNLOADING', { kind: 'nanoLoading' }],
      [
        'AI_IMPORT_GEMINI_NANO_DOWNLOAD_FAILED',
        { kind: 'unavailable', text: 'AI_IMPORT_GEMINI_NANO_DOWNLOAD_FAILED' },
      ],
      [
        undefined,
        { kind: 'unavailable', text: 'AI_IMPORT_REQUIRES_GEMINI_NANO' },
      ],
    ];
    for (const [reason, problem] of cases) {
      it(`takes ${reason} as ${problem.kind}`, () => {
        expect(readinessProblem(reason)).toEqual(problem);
      });
    }
  });

  describe('aiImportProblemView', () => {
    const cases: [
      AiImportProblem,
      string,
      AiImportAction[],
      { kept: boolean; status?: number; setting?: string },
    ][] = [
      [
        { kind: 'noText' },
        'AI_IMPORT_NO_TEXT_TITLE',
        ['camera', 'close'],
        { kept: true },
      ],
      [
        { kind: 'pageUnreadable' },
        'AI_IMPORT_PAGE_UNREADABLE_TITLE',
        ['retry', 'manual'],
        { kept: true },
      ],
      [
        { kind: 'key', status: 401 },
        'AI_IMPORT_KEY_TITLE',
        ['settings', 'close'],
        { kept: false, status: 401, setting: 'ai.apiKey' },
      ],
      [
        { kind: 'model', status: 404 },
        'AI_IMPORT_MODEL_TITLE',
        ['settings', 'close'],
        { kept: false, status: 404, setting: 'ai.model' },
      ],
      [
        { kind: 'limit', status: 429 },
        'AI_IMPORT_LIMIT_TITLE',
        ['retry', 'close'],
        { kept: true, status: 429 },
      ],
      [
        { kind: 'rejected', status: 400 },
        'AI_IMPORT_REJECTED_TITLE',
        ['settings', 'close'],
        { kept: false, status: 400, setting: 'ai.apiKey' },
      ],
      [
        { kind: 'providerDown', status: 503 },
        'AI_IMPORT_PROVIDER_DOWN_TITLE',
        ['retry', 'close'],
        { kept: true, status: 503 },
      ],
      [
        { kind: 'noAnswer' },
        'AI_IMPORT_NO_ANSWER_TITLE',
        ['retry', 'close'],
        { kept: true },
      ],
      [
        { kind: 'unreadable' },
        'AI_IMPORT_UNREADABLE_TITLE',
        ['retry', 'manual'],
        { kept: true },
      ],
      [
        { kind: 'setup' },
        'AI_IMPORT_SETUP_TITLE',
        ['settings', 'close'],
        { kept: false, setting: 'ai.provider' },
      ],
      [
        { kind: 'appleOff' },
        'AI_IMPORT_APPLE_OFF_TITLE',
        ['close'],
        { kept: false },
      ],
      [
        { kind: 'nanoLoading' },
        'AI_IMPORT_NANO_LOADING_TITLE',
        ['close'],
        { kept: false },
      ],
      [
        { kind: 'unavailable', text: 'AI_IMPORT_REQUIRES_GEMINI_NANO' },
        'AI_IMPORT_NOT_AVAILABLE',
        ['close'],
        { kept: false },
      ],
    ];
    for (const [problem, title, actions, rest] of cases) {
      it(`shows ${problem.kind} with its way on`, () => {
        const view = aiImportProblemView(problem);

        expect(view.title).toBe(title);
        expect(view.actions.map((one) => one.action)).toEqual(actions);
        expect(view.kept).toBe(rest.kept);
        expect(view.status).toBe(rest.status);
        expect(view.setting).toBe(rest.setting);
      });
    }

    it('lists how to switch Apple Intelligence on', () => {
      expect(aiImportProblemView({ kind: 'appleOff' }).steps?.length).toBe(4);
    });

    it('says why another device is not ready in its own words', () => {
      expect(
        aiImportProblemView({
          kind: 'unavailable',
          text: 'AI_IMPORT_GEMINI_NANO_DOWNLOAD_FAILED',
        }).text,
      ).toBe('AI_IMPORT_GEMINI_NANO_DOWNLOAD_FAILED');
    });
  });

  describe('aiImportSteps', () => {
    it('detects the language only on the device', () => {
      expect(aiImportSteps(true, 'language')).toEqual([
        {
          key: 'AI_IMPORT_WAIT_READ',
          state: 'done',
          stateKey: 'AI_IMPORT_WAIT_DONE',
        },
        {
          key: 'AI_IMPORT_WAIT_LANGUAGE',
          state: 'running',
          stateKey: 'AI_IMPORT_WAIT_RUNNING',
        },
        { key: 'AI_IMPORT_WAIT_ANALYSE', state: 'waiting', stateKey: '' },
      ]);
    });

    it('reads the product page between the photos and the analysis', () => {
      expect(
        aiImportSteps(false, 'page', true).map(({ key, state }) => [
          key,
          state,
        ]),
      ).toEqual([
        ['AI_IMPORT_WAIT_READ', 'done'],
        ['AI_IMPORT_WAIT_PAGE', 'running'],
        ['AI_IMPORT_WAIT_ANALYSE', 'waiting'],
      ]);
    });

    it('reads and analyses in the cloud', () => {
      expect(aiImportSteps(false, 'read')).toEqual([
        {
          key: 'AI_IMPORT_WAIT_READ',
          state: 'running',
          stateKey: 'AI_IMPORT_WAIT_RUNNING',
        },
        { key: 'AI_IMPORT_WAIT_ANALYSE', state: 'waiting', stateKey: '' },
      ]);
      expect(aiImportSteps(false, 'analyse').map((one) => one.state)).toEqual([
        'done',
        'running',
      ]);
    });
  });

  it('names the cloud provider, and any other as "the provider"', () => {
    expect(aiProviderNameKey(AI_PROVIDER_ENUM.OPENAI)).toBe(
      'AI_PROVIDER_OPENAI',
    );
    expect(aiProviderNameKey(AI_PROVIDER_ENUM.CUSTOM)).toBe(
      'AI_PROVIDER_CUSTOM',
    );
    expect(aiProviderNameKey(AI_PROVIDER_ENUM.GEMINI_NANO)).toBe(
      'AI_IMPORT_THE_PROVIDER',
    );
  });
});
