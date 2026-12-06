import { AI_PROVIDER_ENUM } from '../../enums/settings/aiProvider';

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
