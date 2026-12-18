import { AI_PROVIDER_ENUM } from '../../../enums/settings/aiProvider';
import {
  aiProviderChoices,
  aiProviderLabel,
  apiKeyEnd,
  canRunAppleIntelligence,
  canRunGeminiNano,
  isAiImportOffered,
  isAiProviderOffered,
  isCloudAiProvider,
  promptAppendixText,
} from '../ai-provider-rules';

const CLOUD = [
  AI_PROVIDER_ENUM.OPENAI,
  AI_PROVIDER_ENUM.GOOGLE,
  AI_PROVIDER_ENUM.ANTHROPIC,
  AI_PROVIDER_ENUM.MISTRAL,
  AI_PROVIDER_ENUM.OPENROUTER,
  AI_PROVIDER_ENUM.CUSTOM,
];
const NOWHERE = { appleIntelligence: false, geminiNano: false };

describe('isCloudAiProvider', () => {
  it('counts only the services reached with the own key as cloud', () => {
    for (const provider of CLOUD) {
      expect(isCloudAiProvider(provider)).withContext(provider).toBeTrue();
    }
    for (const provider of [
      AI_PROVIDER_ENUM.NO_PROVIDER,
      AI_PROVIDER_ENUM.APPLE_INTELLIGENCE,
      AI_PROVIDER_ENUM.GEMINI_NANO,
    ]) {
      expect(isCloudAiProvider(provider)).withContext(provider).toBeFalse();
    }
  });
});

describe('isAiProviderOffered', () => {
  it('offers an on-device model only where the device has it', () => {
    expect(
      isAiProviderOffered(AI_PROVIDER_ENUM.GEMINI_NANO, NOWHERE),
    ).toBeFalse();
    expect(
      isAiProviderOffered(AI_PROVIDER_ENUM.GEMINI_NANO, {
        ...NOWHERE,
        geminiNano: true,
      }),
    ).toBeTrue();
    expect(
      isAiProviderOffered(AI_PROVIDER_ENUM.APPLE_INTELLIGENCE, {
        ...NOWHERE,
        geminiNano: true,
      }),
    ).toBeFalse();
    expect(
      isAiProviderOffered(AI_PROVIDER_ENUM.APPLE_INTELLIGENCE, {
        ...NOWHERE,
        appleIntelligence: true,
      }),
    ).toBeTrue();
  });

  it('offers switching off and every cloud service everywhere', () => {
    for (const provider of [AI_PROVIDER_ENUM.NO_PROVIDER, ...CLOUD]) {
      expect(isAiProviderOffered(provider, NOWHERE))
        .withContext(provider)
        .toBeTrue();
    }
  });
});

describe('isAiImportOffered', () => {
  const settings = (
    ai_provider: AI_PROVIDER_ENUM,
    cloud_ai_api_key = '',
    cloud_ai_model = '',
  ) => ({ ai_provider, cloud_ai_api_key, cloud_ai_model });

  it('offers the import with Gemini Nano in the Android app only', () => {
    const nano = settings(AI_PROVIDER_ENUM.GEMINI_NANO);

    expect(isAiImportOffered(nano, { ...NOWHERE, geminiNano: true })).toBe(
      true,
    );
    expect(
      isAiImportOffered(nano, { ...NOWHERE, appleIntelligence: true }),
    ).toBeFalse();
  });

  it('offers the import with Apple Intelligence in the iOS app only', () => {
    const apple = settings(AI_PROVIDER_ENUM.APPLE_INTELLIGENCE);

    expect(
      isAiImportOffered(apple, { ...NOWHERE, appleIntelligence: true }),
    ).toBeTrue();
    expect(
      isAiImportOffered(apple, { ...NOWHERE, geminiNano: true }),
    ).toBeFalse();
  });

  it('offers a cloud import once key and model are set', () => {
    expect(
      isAiImportOffered(settings(AI_PROVIDER_ENUM.OPENAI, 'key'), NOWHERE),
    ).toBeFalse();
    expect(
      isAiImportOffered(
        settings(AI_PROVIDER_ENUM.OPENAI, 'key', 'gpt-4o-mini'),
        NOWHERE,
      ),
    ).toBeTrue();
  });

  it('offers no import when AI is switched off', () => {
    expect(
      isAiImportOffered(settings(AI_PROVIDER_ENUM.NO_PROVIDER, 'k', 'm'), {
        appleIntelligence: true,
        geminiNano: true,
      }),
    ).toBeFalse();
  });
});

describe('canRunGeminiNano', () => {
  it('counts a device that has the model or can download it', () => {
    expect(canRunGeminiNano('available')).toBeTrue();
    expect(canRunGeminiNano('downloadable')).toBeTrue();
    expect(canRunGeminiNano('downloading')).toBeTrue();
    expect(canRunGeminiNano('unavailable')).toBeFalse();
  });
});

describe('canRunAppleIntelligence', () => {
  it('counts a device with Apple Intelligence, also while it is off or loads', () => {
    expect(canRunAppleIntelligence('ready')).toBeTrue();
    expect(
      canRunAppleIntelligence('Apple Intelligence is not enabled'),
    ).toBeTrue();
    expect(canRunAppleIntelligence('Model is not ready')).toBeTrue();
  });

  it('leaves out devices that are too old or not eligible', () => {
    for (const readiness of [
      'Device is not eligible for Apple Intelligence',
      'Apple Intelligence requires iOS 26.0 or later',
      'Apple Intelligence is not available on this device',
      'Error: unknown',
      '',
    ]) {
      expect(canRunAppleIntelligence(readiness))
        .withContext(readiness)
        .toBeFalse();
    }
  });
});

describe('aiProviderChoices', () => {
  const heads = (onDevice: typeof NOWHERE) =>
    aiProviderChoices(onDevice)
      .filter((choice) => choice.head)
      .map(({ value, head }) => [value, head]);

  it('offers switching off first, then the services reached with the own key', () => {
    const choices = aiProviderChoices(NOWHERE);

    expect(choices.map(({ value }) => value)).toEqual([
      AI_PROVIDER_ENUM.NO_PROVIDER,
      ...CLOUD,
    ]);
    expect(heads(NOWHERE)).toEqual([
      [AI_PROVIDER_ENUM.OPENAI, 'AI_PROVIDER_GROUP_OWN_KEY'],
    ]);
  });

  it('groups the model of the device under its own head, said to need no key', () => {
    const onDevice = { appleIntelligence: true, geminiNano: false };
    const choices = aiProviderChoices(onDevice);

    expect(choices[1]).toEqual({
      value: AI_PROVIDER_ENUM.APPLE_INTELLIGENCE,
      label: 'AI_PROVIDER_APPLE_INTELLIGENCE',
      hint: 'AI_PROVIDER_WITHOUT_KEY',
      head: 'AI_PROVIDER_GROUP_DEVICE',
    });
    expect(heads(onDevice)).toEqual([
      [AI_PROVIDER_ENUM.APPLE_INTELLIGENCE, 'AI_PROVIDER_GROUP_DEVICE'],
      [AI_PROVIDER_ENUM.OPENAI, 'AI_PROVIDER_GROUP_OWN_KEY'],
    ]);
  });

  it('explains OpenRouter and the own endpoint in a line below', () => {
    const hints = aiProviderChoices(NOWHERE)
      .filter((choice) => choice.hint)
      .map(({ value, hint }) => [value, hint]);

    expect(hints).toEqual([
      [AI_PROVIDER_ENUM.OPENROUTER, 'AI_PROVIDER_OPENROUTER_HINT'],
      [AI_PROVIDER_ENUM.CUSTOM, 'AI_PROVIDER_CUSTOM_HINT'],
    ]);
  });
});

describe('aiProviderLabel', () => {
  it('names every provider, also an on-device one the device cannot run', () => {
    expect(aiProviderLabel(AI_PROVIDER_ENUM.GEMINI_NANO)).toBe(
      'AI_PROVIDER_GEMINI_NANO',
    );
    expect(aiProviderLabel(AI_PROVIDER_ENUM.NO_PROVIDER)).toBe(
      'AI_PROVIDER_DISABLED',
    );
    expect(aiProviderLabel(AI_PROVIDER_ENUM.CUSTOM)).toBe('AI_PROVIDER_CUSTOM');
  });

  it('shows an unknown stored value as it is', () => {
    expect(aiProviderLabel('OLLAMA' as AI_PROVIDER_ENUM)).toBe('OLLAMA');
  });
});

describe('apiKeyEnd', () => {
  it('is the last four characters, by which one tells a key', () => {
    expect(apiKeyEnd('sk-proj-4fTq9xV27Qx2')).toBe('7Qx2');
  });

  it('is nothing for a key of four characters or fewer, so it is never shown whole', () => {
    expect(apiKeyEnd('abcd')).toBe('');
    expect(apiKeyEnd('ab')).toBe('');
    expect(apiKeyEnd('')).toBe('');
  });

  it('is nothing for a missing key of old data', () => {
    expect(apiKeyEnd(null)).toBe('');
    expect(apiKeyEnd(undefined)).toBe('');
  });
});

describe('promptAppendixText', () => {
  it('is empty without text, also of blanks only', () => {
    expect(promptAppendixText('')).toBe('');
    expect(promptAppendixText(' \n  ')).toBe('');
  });

  it('is empty for a text missing in old or imported data', () => {
    expect(promptAppendixText(null)).toBe('');
    expect(promptAppendixText(undefined)).toBe('');
  });

  it('never cuts a character or emoji in two', () => {
    const family = '👨‍👩‍👧';
    const text = `${'a'.repeat(29)}${family} and more`;

    expect(promptAppendixText(text)).toBe(`${'a'.repeat(29)}${family}…`);
    expect(promptAppendixText(`${'😀'.repeat(31)}`)).toBe(
      `${'😀'.repeat(30)}…`,
    );
  });

  it('shows a short text as it is', () => {
    expect(promptAppendixText('  Roast date as DD.MM.YY ')).toBe(
      'Roast date as DD.MM.YY',
    );
  });

  it('shows the start of the first line of a longer text', () => {
    expect(
      promptAppendixText(
        '\nThe roast date is written as day, month and year\nSecond line',
      ),
    ).toBe('The roast date is written as d…');
    expect(promptAppendixText('First line\nSecond line')).toBe('First line…');
  });
});
