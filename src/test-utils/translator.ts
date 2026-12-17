/**
 * Translates as the app does from a loaded translation file, for rules that
 * take their texts as a function: nested keys, `{{name}}` parameters. A key
 * without a text throws, so a spec names a missing translation.
 */
export function fileTranslator(
  file: object,
): (key: string, params?: Record<string, unknown>) => string {
  return (key, params = {}) => {
    const text = key
      .split('.')
      .reduce<unknown>(
        (part, name) => (part as Record<string, unknown> | undefined)?.[name],
        file,
      );
    if (typeof text !== 'string') {
      throw new Error(`No text for ${key}`);
    }
    return text.replace(/{{\s*(\w+)\s*}}/g, (_, name: string) => {
      const value = params[name];
      return typeof value === 'number' ? String(value) : (value as string);
    });
  };
}
