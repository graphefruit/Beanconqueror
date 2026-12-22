import { Capacitor } from '@capacitor/core';
import { CapgoLLM } from '@capgo/capacitor-llm';

import { textSummary } from '../../classes/log/logSummary';
import {
  AndroidNativeCalls,
  BCAndroidNativeCalls,
} from '../../native/android-native-calls-plugin';

/**
 * Local type extension — the native Swift plugin already supports `instructions`
 * in `createChat()`, but the published TypeScript types don't expose the
 * parameter yet. Cast through `unknown` to avoid `any` while preserving full
 * type safety for every call-site in this file.
 */
interface LLMPluginWithInstructions {
  setModel(options: { path: string }): Promise<void>;
  createChat(options?: { instructions?: string }): Promise<{ id: string }>;
  sendMessage(options: {
    chatId: string;
    message: string;
  }): Promise<{ message: string }>;
  deleteChat(options: { chatId: string }): Promise<void>;
  addListener(
    eventName: string,
    callback: (event: { text?: string }) => void,
  ): Promise<{ remove: () => Promise<void> }>;
}

const LLM = CapgoLLM as unknown as LLMPluginWithInstructions;

export interface LLMCommunicationOptions {
  /** Timeout in milliseconds (default: 15000) */
  timeoutMs?: number;
  /** System-level instructions passed to the LLM session (higher priority than prompt content) */
  instructions?: string;
  /** Logger instance for error reporting */
  logger?: {
    error: (msg: string) => void;
    log: (msg: string) => void;
    debug?: (msg: string) => void;
  };
}

/**
 * Null-like values that LLMs return when a field is not found.
 * Comparison is case-insensitive.
 */
const NULL_LIKE_VALUES = new Set([
  'null',
  'not_found',
  'unknown',
  'none',
  'n/a',
  '',
]);

/**
 * Check if an LLM response value represents "not found" / null.
 *
 * @param value The value to check
 * @returns true if the value is null-like
 */
export function isNullLikeValue(value: string | null | undefined): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value !== 'string') return false;
  return NULL_LIKE_VALUES.has(value.trim().toLowerCase());
}

/**
 * Extract JSON from an LLM response that may wrap it in markdown code blocks
 * or surround it with explanations.
 *
 * @param response Raw LLM response text
 * @returns Parsed JSON value, or null if no JSON can be found
 */
export function extractJsonFromResponse<T = unknown>(
  response: string,
): T | null {
  const whole = tryParseJson(response);
  if (whole.ok) {
    return whole.value as T;
  }

  // Models add prose, fences or several snippets around the answer; the
  // longest parseable snippet is the answer, short ones like "[1]" are noise.
  let best: { length: number; value: unknown } | null = null;
  for (let start = 0; start < response.length; start++) {
    if (response[start] !== '{' && response[start] !== '[') {
      continue;
    }
    const end = findClosingBracket(response, start);
    if (end === -1) {
      continue;
    }
    const candidate = tryParseJson(response.slice(start, end + 1));
    if (candidate.ok) {
      if (!best || end + 1 - start > best.length) {
        best = { length: end + 1 - start, value: candidate.value };
      }
      start = end;
    }
  }
  return best ? (best.value as T) : null;
}

function tryParseJson(text: string): { ok: boolean; value?: unknown } {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false };
  }
}

/** Index of the bracket closing the one at `start`, ignoring brackets in strings; -1 if none. */
function findClosingBracket(text: string, start: number): number {
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i++) {
    const char = text[i];
    if (inString) {
      if (char === '\\') {
        i++;
      } else if (char === '"') {
        inString = false;
      }
    } else if (char === '"') {
      inString = true;
    } else if (char === '{' || char === '[') {
      depth++;
    } else if (char === '}' || char === ']') {
      depth--;
      if (depth === 0) {
        return i;
      }
    }
  }
  return -1;
}

/**
 * Send a prompt to the on-device LLM of the current platform and return the response.
 *
 * @param prompt The prompt to send
 * @param options Configuration options
 * @returns The LLM response text, or empty string on timeout/error
 */
export async function sendLLMPrompt(
  prompt: string,
  options: LLMCommunicationOptions = {},
): Promise<string> {
  switch (Capacitor.getPlatform()) {
    case 'ios':
      return sendAppleIntelligencePrompt(prompt, options);
    case 'android':
      return sendGeminiNanoPrompt(prompt, options);
    default:
      return '';
  }
}

/**
 * Send a prompt to Apple Intelligence (iOS) and return the response.
 * Handles model setup, chat creation, listeners, timeout, and cleanup.
 *
 * @param prompt The prompt to send
 * @param options Configuration options
 * @returns The LLM response text, or empty string on timeout/error
 */
async function sendAppleIntelligencePrompt(
  prompt: string,
  options: LLMCommunicationOptions = {},
): Promise<string> {
  const { timeoutMs = 15000, instructions, logger } = options;

  // Set up Apple Intelligence model
  await LLM.setModel({ path: 'Apple Intelligence' });

  // Create chat session (pass instructions when provided — the native plugin
  // feeds them to LanguageModelSession where they receive higher priority)
  const { id: chatId } = await LLM.createChat(
    instructions ? { instructions } : undefined,
  );

  // Track the response and listeners
  let latestSnapshot = '';
  let resolved = false;
  let textListener: any;
  let finishedListener: any;

  const cleanup = async () => {
    try {
      await textListener?.remove();
      await finishedListener?.remove();
      await LLM.deleteChat({ chatId });
    } catch (e) {
      // Suppress "not implemented" error from deleteChat on iOS
      if (!String(e).includes('not implemented')) {
        logger?.debug?.('Cleanup warning: ' + e);
      }
    }
  };

  // Create promise first so resolvePromise is available for listeners
  let resolvePromise!: (value: string) => void;
  const responsePromise = new Promise<string>((resolve) => {
    resolvePromise = resolve;
  });

  const resolveOnce = (value: string) => {
    if (!resolved) {
      resolved = true;
      logger?.log('[Apple Intelligence] response: ' + textSummary(value));
      void cleanup();
      resolvePromise(value);
    }
  };

  // Set up listeners
  textListener = await LLM.addListener('textFromAi', (event: any) => {
    if (event.text) {
      latestSnapshot = event.text;
    }
  });

  finishedListener = await LLM.addListener('aiFinished', () => {
    resolveOnce(latestSnapshot);
  });

  // Timeout fallback
  setTimeout(() => {
    if (!resolved) {
      logger?.log('LLM timeout, using latest snapshot');
      resolveOnce(latestSnapshot || '');
    }
  }, timeoutMs);

  // Send message (don't await - let the promise handle completion)
  logger?.log('[Apple Intelligence] prompt: ' + textSummary(prompt));
  LLM.sendMessage({
    chatId,
    message: prompt,
  }).catch((e) => {
    // After an error the plugin says nothing more, also not "aiFinished".
    logger?.error('[Apple Intelligence] error: ' + e);
    resolveOnce(latestSnapshot);
  });

  return responsePromise;
}

/**
 * Send a prompt to Gemini Nano (Android) and return the response.
 *
 * @param prompt The prompt to send
 * @param options Configuration options
 * @param generate Native generate call, replaceable in tests
 * @returns The LLM response text, or empty string on timeout/error
 */
export async function sendGeminiNanoPrompt(
  prompt: string,
  options: LLMCommunicationOptions = {},
  generate: BCAndroidNativeCalls['geminiNanoGenerate'] = (generateOptions) =>
    AndroidNativeCalls.geminiNanoGenerate(generateOptions),
): Promise<string> {
  const { timeoutMs = 15000, instructions, logger } = options;

  logger?.log('[Gemini Nano] prompt: ' + textSummary(prompt));
  let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<string>((resolve) => {
    timeoutHandle = setTimeout(() => {
      logger?.log('LLM timeout');
      resolve('');
    }, timeoutMs);
  });
  const generatePromise = generate({ prompt, instructions, timeoutMs }).then(
    ({ text }) => text,
    (e) => {
      logger?.error('[Gemini Nano] error: ' + e);
      return '';
    },
  );
  const response = await Promise.race([generatePromise, timeoutPromise]);
  clearTimeout(timeoutHandle);
  logger?.log('[Gemini Nano] response: ' + textSummary(response));
  return response;
}
