import { AI_PROVIDER_ENUM } from '../../enums/settings/aiProvider';

/** At most this many photos of a pack go into one AI import. */
export const AI_IMPORT_MAX_PHOTOS = 4;

/** A step of the AI import while it waits: text, product page, language, analysis. */
export type AiImportStage = 'read' | 'page' | 'language' | 'analyse';

/** What came of the product page given with the photos. */
export type ProductPageResult = 'read' | 'unreadable';

/** Why the AI import stopped, from the answer of the provider or the device. */
export type AiImportProblem =
  | { readonly kind: 'noText' }
  /** The product page, the only source, cannot be read or shows no coffee. */
  | { readonly kind: 'pageUnreadable' }
  | {
      readonly kind: 'key' | 'model' | 'limit' | 'rejected' | 'providerDown';
      /** The HTTP status the provider answered with. */
      readonly status: number;
    }
  | { readonly kind: 'noAnswer'; readonly status?: number }
  | { readonly kind: 'unreadable' }
  | { readonly kind: 'setup' }
  | { readonly kind: 'appleOff' }
  | { readonly kind: 'nanoLoading' }
  /** Not ready for another reason; `text` is the key of the sentence. */
  | { readonly kind: 'unavailable'; readonly text: string };

/** The settings of the import a problem leads to. */
export type AiImportSetting = 'ai.provider' | 'ai.apiKey' | 'ai.model';

export type AiImportAction =
  'camera' | 'close' | 'settings' | 'retry' | 'manual';

export interface AiImportProblemView {
  readonly title: string;
  readonly text: string;
  /** Numbered steps below the sentence, e.g. how to switch Apple Intelligence on. */
  readonly steps?: readonly string[];
  /** The HTTP status of the provider, shown small for the support. */
  readonly status?: number;
  /**
   * "Your photos are kept": the photos were taken and every way on keeps
   * them. Not where the leading way leaves for the settings, which ends the
   * page and its photos. The page leaves it out where it holds no photo.
   */
  readonly kept: boolean;
  /** The ways on, the first one leading. */
  readonly actions: readonly {
    readonly action: AiImportAction;
    readonly label: string;
  }[];
  /** The setting that "Settings" opens at. */
  readonly setting?: AiImportSetting;
}

/** What an error of a step carries; the import wraps the error of its cause. */
interface ErrorLike {
  readonly name?: unknown;
  readonly message?: unknown;
  /** Names the kind of an error of the native request. */
  readonly code?: unknown;
  readonly status?: unknown;
  readonly step?: unknown;
  readonly originalError?: unknown;
}

/** The error and the errors it wraps, outermost first. */
function errorChain(error: unknown): ErrorLike[] {
  const chain: ErrorLike[] = [];
  let current = error;
  while (current !== null && typeof current === 'object' && chain.length < 5) {
    const link: ErrorLike = current;
    chain.push(link);
    current = link.originalError;
  }
  return chain;
}

/** Network gone, no answer in time or the connection refused. */
const NO_ANSWER = /timed? ?out|network|failed to fetch|load failed|offline/i;
/**
 * The same from the native request, whose message is in the language of the
 * device: the domain of the error on iOS, its class on Android.
 */
const NO_ANSWER_CODES: ReadonlySet<unknown> = new Set([
  'NSURLErrorDomain',
  'UnknownHostException',
  'ConnectException',
  'SocketTimeoutException',
  'SocketException',
]);

/**
 * The cause of a failed import: the step that read no text or no product
 * page, the HTTP status of the provider (401/403 key, 404 model, 429 limit,
 * 408 no answer, other 4xx rejected, 5xx disturbed), a time-out or no
 * network; an answer that is not JSON, or anything else, is "not readable".
 */
export function aiImportProblem(error: unknown): AiImportProblem {
  const chain = errorChain(error);
  const step = chain[0]?.step;
  if (step === 'ocr') {
    return { kind: 'noText' };
  }
  if (step === 'page') {
    return { kind: 'pageUnreadable' };
  }
  const status = chain
    .map((one) => one.status)
    .find((value): value is number => typeof value === 'number');
  if (status === 401 || status === 403) {
    return { kind: 'key', status };
  }
  if (status === 404) {
    return { kind: 'model', status };
  }
  if (status === 429) {
    return { kind: 'limit', status };
  }
  if (status === 408) {
    return { kind: 'noAnswer', status };
  }
  if (status !== undefined) {
    return { kind: status >= 500 ? 'providerDown' : 'rejected', status };
  }
  const noAnswer = chain.some(
    (one) =>
      one.name === 'TimeoutError' ||
      NO_ANSWER_CODES.has(one.code) ||
      (typeof one.message === 'string' && NO_ANSWER.test(one.message)),
  );
  return noAnswer ? { kind: 'noAnswer' } : { kind: 'unreadable' };
}

/** Why the import cannot start, from the key the readiness check names. */
export function readinessProblem(reason: string | undefined): AiImportProblem {
  switch (reason) {
    case 'CLOUD_AI_NOT_CONFIGURED':
    case 'APPLE_INTELLIGENCE_USE_ON_DEVICE':
      return { kind: 'setup' };
    case 'AI_IMPORT_REQUIRES_APPLE_INTELLIGENCE':
      return { kind: 'appleOff' };
    case 'AI_IMPORT_GEMINI_NANO_DOWNLOAD_STARTED':
    case 'AI_IMPORT_GEMINI_NANO_DOWNLOADING':
      return { kind: 'nanoLoading' };
    default:
      return {
        kind: 'unavailable',
        text: reason ?? 'AI_IMPORT_REQUIRES_GEMINI_NANO',
      };
  }
}

const CLOSE = { action: 'close', label: 'CLOSE' } as const;
const OK = { action: 'close', label: 'OK' } as const;
const RETRY = { action: 'retry', label: 'AI_IMPORT_RETRY' } as const;
const BY_HAND = { action: 'manual', label: 'AI_IMPORT_BY_HAND' } as const;

/** Title, sentence and the ways on of a problem. */
export function aiImportProblemView(
  problem: AiImportProblem,
): AiImportProblemView {
  switch (problem.kind) {
    case 'noText':
      return {
        title: 'AI_IMPORT_NO_TEXT_TITLE',
        text: 'AI_IMPORT_NO_TEXT_TEXT',
        kept: true,
        actions: [{ action: 'camera', label: 'AI_IMPORT_NEW_PHOTO' }, CLOSE],
      };
    case 'pageUnreadable':
      return {
        title: 'AI_IMPORT_PAGE_UNREADABLE_TITLE',
        text: 'AI_IMPORT_PAGE_UNREADABLE_TEXT',
        kept: true,
        actions: [RETRY, BY_HAND],
      };
    case 'unreadable':
      return {
        title: 'AI_IMPORT_UNREADABLE_TITLE',
        text: 'AI_IMPORT_UNREADABLE_TEXT',
        kept: true,
        actions: [RETRY, BY_HAND],
      };
    default:
      return answerView(problem);
  }
}

/** A problem with the answer of the provider: its status is shown small. */
function answered(
  keys: readonly [title: string, text: string],
  status: number | undefined,
  actions: AiImportProblemView['actions'],
  setting?: AiImportSetting,
): AiImportProblemView {
  return {
    title: keys[0],
    text: keys[1],
    status,
    // A way to the settings ends the page, and with it the photos.
    kept: setting === undefined,
    actions,
    ...(setting ? { setting } : {}),
  };
}

/** The problems with the answer of the provider. */
function answerView(problem: AiImportProblem): AiImportProblemView {
  switch (problem.kind) {
    case 'key':
      return answered(
        ['AI_IMPORT_KEY_TITLE', 'AI_IMPORT_KEY_TEXT'],
        problem.status,
        [{ action: 'settings', label: 'AI_IMPORT_CHECK_KEY' }, CLOSE],
        'ai.apiKey',
      );
    case 'model':
      return answered(
        ['AI_IMPORT_MODEL_TITLE', 'AI_IMPORT_MODEL_TEXT'],
        problem.status,
        [{ action: 'settings', label: 'AI_IMPORT_CHOOSE_MODEL' }, CLOSE],
        'ai.model',
      );
    case 'rejected':
      return answered(
        ['AI_IMPORT_REJECTED_TITLE', 'AI_IMPORT_REJECTED_TEXT'],
        problem.status,
        [{ action: 'settings', label: 'AI_IMPORT_CHECK_SETTINGS' }, CLOSE],
        'ai.apiKey',
      );
    case 'limit':
      return answered(
        ['AI_IMPORT_LIMIT_TITLE', 'AI_IMPORT_LIMIT_TEXT'],
        problem.status,
        [RETRY, CLOSE],
      );
    case 'providerDown':
      return answered(
        ['AI_IMPORT_PROVIDER_DOWN_TITLE', 'AI_IMPORT_PROVIDER_DOWN_TEXT'],
        problem.status,
        [RETRY, CLOSE],
      );
    case 'noAnswer':
      return answered(
        ['AI_IMPORT_NO_ANSWER_TITLE', 'AI_IMPORT_NO_ANSWER_TEXT'],
        problem.status,
        [RETRY, CLOSE],
      );
    default:
      return notReadyView(problem);
  }
}

/** The problems before the camera: nothing taken yet, so no "photos are kept". */
function notReadyView(problem: AiImportProblem): AiImportProblemView {
  switch (problem.kind) {
    case 'setup':
      return {
        title: 'AI_IMPORT_SETUP_TITLE',
        text: 'AI_IMPORT_SETUP_TEXT',
        kept: false,
        actions: [
          { action: 'settings', label: 'AI_IMPORT_SET_UP' },
          { action: 'close', label: 'CANCEL' },
        ],
        setting: 'ai.provider',
      };
    case 'appleOff':
      return {
        title: 'AI_IMPORT_APPLE_OFF_TITLE',
        text: 'AI_IMPORT_APPLE_OFF_TEXT',
        steps: [
          'AI_IMPORT_APPLE_OFF_STEP_SETTINGS',
          'AI_IMPORT_APPLE_OFF_STEP_SIRI',
          'AI_IMPORT_APPLE_OFF_STEP_ON',
          'AI_IMPORT_APPLE_OFF_STEP_WAIT',
        ],
        kept: false,
        actions: [OK],
      };
    case 'nanoLoading':
      return {
        title: 'AI_IMPORT_NANO_LOADING_TITLE',
        text: 'AI_IMPORT_NANO_LOADING_TEXT',
        kept: false,
        actions: [OK],
      };
    default:
      return {
        title: 'AI_IMPORT_NOT_AVAILABLE',
        text: problem.kind === 'unavailable' ? problem.text : '',
        kept: false,
        actions: [OK],
      };
  }
}

/** A step as the waiting page lists it: its name and how far it is. */
export interface AiImportStepRow {
  readonly key: string;
  readonly state: 'done' | 'running' | 'waiting';
  /** The key of "Done" or "Running …"; empty while the step waits. */
  readonly stateKey: string;
}

const STATE_KEYS: Readonly<Record<AiImportStepRow['state'], string>> = {
  done: 'AI_IMPORT_WAIT_DONE',
  running: 'AI_IMPORT_WAIT_RUNNING',
  waiting: '',
};

const STAGE_KEYS: Readonly<Record<AiImportStage, string>> = {
  read: 'AI_IMPORT_WAIT_READ',
  page: 'AI_IMPORT_WAIT_PAGE',
  language: 'AI_IMPORT_WAIT_LANGUAGE',
  analyse: 'AI_IMPORT_WAIT_ANALYSE',
};

/**
 * The steps of the import while it waits: the language is detected only on
 * the device; the cloud reads the text on the device, then the product page
 * where one is given, and analyses both.
 */
export function aiImportSteps(
  onDevice: boolean,
  current: AiImportStage,
  withPage = false,
  withPhotos = true,
): readonly AiImportStepRow[] {
  const stages: readonly AiImportStage[] = onDevice
    ? ['read', 'language', 'analyse']
    : withPage && !withPhotos
      ? ['page', 'analyse']
      : withPage
        ? ['read', 'page', 'analyse']
        : ['read', 'analyse'];
  const at = stages.indexOf(current);
  return stages.map((stage, index) => {
    const state = index < at ? 'done' : index === at ? 'running' : 'waiting';
    return { key: STAGE_KEYS[stage], state, stateKey: STATE_KEYS[state] };
  });
}

const PROVIDER_NAMES: Readonly<Partial<Record<AI_PROVIDER_ENUM, string>>> = {
  [AI_PROVIDER_ENUM.OPENAI]: 'AI_PROVIDER_OPENAI',
  [AI_PROVIDER_ENUM.GOOGLE]: 'AI_PROVIDER_GOOGLE',
  [AI_PROVIDER_ENUM.ANTHROPIC]: 'AI_PROVIDER_ANTHROPIC',
  [AI_PROVIDER_ENUM.MISTRAL]: 'AI_PROVIDER_MISTRAL',
  [AI_PROVIDER_ENUM.OPENROUTER]: 'AI_PROVIDER_OPENROUTER',
  [AI_PROVIDER_ENUM.CUSTOM]: 'AI_PROVIDER_CUSTOM',
};

/** The key of the name of a cloud provider, for "OpenAI does not take the key". */
export function aiProviderNameKey(provider: AI_PROVIDER_ENUM): string {
  return PROVIDER_NAMES[provider] ?? 'AI_IMPORT_THE_PROVIDER';
}
