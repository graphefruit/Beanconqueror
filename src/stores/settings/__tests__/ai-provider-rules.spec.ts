import { AI_PROVIDER_ENUM } from '../../../enums/settings/aiProvider';
import {
  canRunAppleIntelligence,
  canRunGeminiNano,
  isAiImportOffered,
  isAiProviderOffered,
  isCloudAiProvider,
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
