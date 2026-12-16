/** Custom dimensions as set up in Matomo (site 2). */
export const CUSTOM_DIMENSION = {
  APP_VERSION: 8,
  SYSTEM_VERSION: 9,
  PLATFORM: 10,
  APP_MODE: 11,
  LANGUAGE: 12,
} as const;

export interface CustomDimensionInput {
  appVersion?: string;
  osVersion?: string;
  platform?: string;
  mode?: string;
  language?: string;
}

// Versions, platform, mode and language codes only: anything else (free text,
// device names) is never sent.
const TOKEN = /^[A-Za-z0-9._-]{1,32}$/;

/** The Matomo dimension ids with their values; unknown values are left out. */
export function customDimensions(
  _input: CustomDimensionInput,
): Array<[number, string]> {
  const values: Array<[number, string | undefined]> = [
    [CUSTOM_DIMENSION.APP_VERSION, _input.appVersion],
    [CUSTOM_DIMENSION.SYSTEM_VERSION, _input.osVersion],
    [CUSTOM_DIMENSION.PLATFORM, _input.platform],
    [CUSTOM_DIMENSION.APP_MODE, _input.mode],
    [CUSTOM_DIMENSION.LANGUAGE, _input.language],
  ];
  return values.filter(
    (_entry): _entry is [number, string] =>
      typeof _entry[1] === 'string' && TOKEN.test(_entry[1]),
  );
}
