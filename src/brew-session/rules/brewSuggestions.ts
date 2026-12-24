import type { IBrew } from '../../interfaces/brew/iBrew';
import { storedSeconds } from '../../stores/core/local-day';

/** The free text fields of a brew that suggest what earlier brews hold. */
export type SuggestedBrewField = 'pressure_profile' | 'coffee_type';

/**
 * What the brews hold in `field`, trimmed, without empty ones and each text once. That of
 * the newest brew comes first, as a field shows only some of them; of brews without a time
 * the one that was stored last. Older or imported brews can lack the field.
 */
export function storedBrewTexts(
  brews: readonly Partial<Pick<IBrew, SuggestedBrewField | 'config'>>[],
  field: SuggestedBrewField,
): string[] {
  /** Each text with the time of its newest brew. */
  const newest = new Map<string, number>();
  for (let i = brews.length - 1; i >= 0; i--) {
    const { config, [field]: stored } = brews[i];
    const text = typeof stored === 'string' ? stored.trim() : '';
    if (text !== '') {
      const time = storedSeconds(config?.unix_timestamp) ?? 0;
      newest.set(text, Math.max(time, newest.get(text) ?? 0));
    }
  }
  return [...newest].sort(([, a], [, b]) => b - a).map(([text]) => text);
}
