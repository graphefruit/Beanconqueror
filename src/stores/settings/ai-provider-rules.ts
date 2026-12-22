import { AI_PROVIDER_ENUM } from '../../enums/settings/aiProvider';
import type { GeminiNanoStatus } from '../../services/aiBeanImport/gemini-nano';

/** Which on-device model this device offers. */
export interface OnDeviceAi {
  appleIntelligence: boolean;
  geminiNano: boolean;
}

/** The services reached with the user's own key; the label text goes to them. */
export function isCloudAiProvider(provider: AI_PROVIDER_ENUM): boolean {
  return (
    provider !== AI_PROVIDER_ENUM.NO_PROVIDER &&
    provider !== AI_PROVIDER_ENUM.APPLE_INTELLIGENCE &&
    provider !== AI_PROVIDER_ENUM.GEMINI_NANO
  );
}

/**
 * One provider in the sheet that chooses it: `label` and `hint` are text
 * keys; `head` names the group the provider starts.
 */
export interface AiProviderChoice {
  readonly value: AI_PROVIDER_ENUM;
  readonly label: string;
  readonly hint?: string;
  readonly head?: string;
}

const DISABLED: AiProviderChoice = {
  value: AI_PROVIDER_ENUM.NO_PROVIDER,
  label: 'AI_PROVIDER_DISABLED',
};

const ON_DEVICE: readonly AiProviderChoice[] = [
  {
    value: AI_PROVIDER_ENUM.APPLE_INTELLIGENCE,
    label: 'AI_PROVIDER_APPLE_INTELLIGENCE',
    hint: 'AI_PROVIDER_WITHOUT_KEY',
  },
  {
    value: AI_PROVIDER_ENUM.GEMINI_NANO,
    label: 'AI_PROVIDER_GEMINI_NANO',
    hint: 'AI_PROVIDER_WITHOUT_KEY',
  },
];

const WITH_OWN_KEY: readonly AiProviderChoice[] = [
  { value: AI_PROVIDER_ENUM.OPENAI, label: 'AI_PROVIDER_OPENAI' },
  { value: AI_PROVIDER_ENUM.GOOGLE, label: 'AI_PROVIDER_GOOGLE' },
  { value: AI_PROVIDER_ENUM.ANTHROPIC, label: 'AI_PROVIDER_ANTHROPIC' },
  { value: AI_PROVIDER_ENUM.MISTRAL, label: 'AI_PROVIDER_MISTRAL' },
  {
    value: AI_PROVIDER_ENUM.OPENROUTER,
    label: 'AI_PROVIDER_OPENROUTER',
    hint: 'AI_PROVIDER_OPENROUTER_HINT',
  },
  {
    value: AI_PROVIDER_ENUM.CUSTOM,
    label: 'AI_PROVIDER_CUSTOM',
    hint: 'AI_PROVIDER_CUSTOM_HINT',
  },
];

function headed(
  choices: readonly AiProviderChoice[],
  head: string,
): AiProviderChoice[] {
  return choices.map((choice, index) =>
    index === 0 ? { ...choice, head } : choice,
  );
}

/**
 * The providers to choose from: switching off, then the model of the device
 * (only where it can run here), then the services reached with the own key.
 */
export function aiProviderChoices(onDevice: OnDeviceAi): AiProviderChoice[] {
  const device = ON_DEVICE.filter(({ value }) =>
    isAiProviderOffered(value, onDevice),
  );
  return [
    DISABLED,
    ...headed(device, 'AI_PROVIDER_GROUP_DEVICE'),
    ...headed(WITH_OWN_KEY, 'AI_PROVIDER_GROUP_OWN_KEY'),
  ];
}

/** The name key of a provider, also of one this device cannot run. */
export function aiProviderLabel(provider: AI_PROVIDER_ENUM): string {
  return (
    [DISABLED, ...ON_DEVICE, ...WITH_OWN_KEY].find(
      ({ value }) => value === provider,
    )?.label ?? String(provider)
  );
}

const KEY_SHOWN_CHARS = 4;

/**
 * The end of a stored API key shown while it is hidden, so one can tell
 * which key it is; a key that short is not shown at all.
 */
export function apiKeyEnd(key: string | null | undefined): string {
  return key && key.length > KEY_SHOWN_CHARS ? key.slice(-KEY_SHOWN_CHARS) : '';
}

const APPENDIX_SHOWN_CHARS = 30;

/** The characters as one sees them: an emoji of several code points is one. */
function graphemes(text: string): string[] {
  return [...new Intl.Segmenter().segment(text)].map(({ segment }) => segment);
}

/** The start of the prompt appendix as the value of its row; empty without text. */
export function promptAppendixText(text: string | null | undefined): string {
  const lines = (text ?? '').trim().split('\n');
  const first = graphemes(lines[0].trim());
  if (first.length > APPENDIX_SHOWN_CHARS) {
    return `${first.slice(0, APPENDIX_SHOWN_CHARS).join('').trimEnd()}…`;
  }
  return lines.length > 1 ? `${first.join('')}…` : first.join('');
}

/** An on-device model only where the device has it; switching off and the cloud services everywhere. */
export function isAiProviderOffered(
  provider: AI_PROVIDER_ENUM,
  onDevice: OnDeviceAi,
): boolean {
  switch (provider) {
    case AI_PROVIDER_ENUM.APPLE_INTELLIGENCE:
      return onDevice.appleIntelligence;
    case AI_PROVIDER_ENUM.GEMINI_NANO:
      return onDevice.geminiNano;
    default:
      return true;
  }
}

/** The bean import offers the AI import once its provider can run here. */
export function isAiImportOffered(
  settings: {
    ai_provider: AI_PROVIDER_ENUM;
    cloud_ai_api_key: string;
    cloud_ai_model: string;
  },
  onDevice: OnDeviceAi,
): boolean {
  if (isCloudAiProvider(settings.ai_provider)) {
    return !!settings.cloud_ai_api_key && !!settings.cloud_ai_model;
  }
  return (
    settings.ai_provider !== AI_PROVIDER_ENUM.NO_PROVIDER &&
    isAiProviderOffered(settings.ai_provider, onDevice)
  );
}

/** The device has Gemini Nano or can download it; the import starts the download. */
export function canRunGeminiNano(status: GeminiNanoStatus): boolean {
  return status !== 'unavailable';
}

/**
 * CapgoLLM's readiness texts on iOS for a device with Apple Intelligence,
 * also while it is switched off or still loads its model; the import then
 * says so. Too old or not eligible devices answer anything else.
 */
const APPLE_INTELLIGENCE_ON_DEVICE = [
  'ready',
  'Apple Intelligence is not enabled',
  'Model is not ready',
];

export function canRunAppleIntelligence(readiness: string): boolean {
  return APPLE_INTELLIGENCE_ON_DEVICE.includes(readiness);
}
