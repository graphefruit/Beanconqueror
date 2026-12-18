/** The languages of the app that the language of the system can choose. */
const SYSTEM_LANGUAGES = [
  'de',
  'es',
  'tr',
  'zh',
  'fr',
  'id',
  'nl',
  'no',
  'pt',
  'el',
  'cs',
  'ja',
  'fa',
];

/**
 * The app language for `normalizedSystemLanguage`, the language of the
 * system in lower case with `-` between its parts: Traditional Chinese for
 * Taiwan or the Hant script, English for a language the app lacks.
 */
export function appLanguageOfSystem(normalizedSystemLanguage: string): string {
  if (
    normalizedSystemLanguage.startsWith('zh-tw') ||
    normalizedSystemLanguage.includes('-hant')
  ) {
    return 'zh_TW';
  }
  const systemLanguage = normalizedSystemLanguage.split('-')[0];
  return SYSTEM_LANGUAGES.includes(systemLanguage) ? systemLanguage : 'en';
}
