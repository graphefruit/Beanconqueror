import { storedSeconds } from '../core/local-day';
import {
  field,
  isStoredObject,
  numberField,
  textField,
} from '../core/stored-entry-fields';

/** The time of a stored brew in unix seconds; one without a time counts as the oldest. */
export function brewSeconds(brew: Record<string, unknown>): number {
  const config = field(brew, 'config', null) as {
    unix_timestamp?: unknown;
  } | null;
  return storedSeconds(config?.unix_timestamp) ?? 0;
}

/** The grind size entered in a stored brew; undefined for none, which is also "0". */
export function enteredGrind(
  brew: Record<string, unknown>,
): string | undefined {
  const text = textField(brew, 'grind_size');
  const trimmed = text.trim();
  return trimmed === '' || trimmed === '0' ? undefined : text;
}

/** The last grind size that was entered. */
export interface LastGrind {
  readonly text: string;
  /** Unix seconds of its brew. */
  readonly at: number;
  /** Speed of the grinder in the same brew, where it has one. */
  readonly speed?: number;
  /** Bean feed of the grinder in the same brew, where it has one. */
  readonly feed?: number;
}

/**
 * The later one of `kept` and the grind size of `brew`, made at `at`; of the
 * same time `kept`, so the brew stored first counts.
 */
export function laterGrind(
  kept: LastGrind | undefined,
  brew: Record<string, unknown>,
  at: number,
): LastGrind | undefined {
  if (kept && kept.at >= at) {
    return kept;
  }
  const text = enteredGrind(brew);
  if (text === undefined) {
    return kept;
  }
  const speed = numberField(brew, 'mill_speed');
  const feed = numberField(brew, 'mill_feed');
  return speed > 0 || feed > 0
    ? {
        text,
        at,
        ...(speed > 0 ? { speed } : {}),
        ...(feed > 0 ? { feed } : {}),
      }
    : { text, at };
}

/** The grind size of the latest of `storedBrews` that has one. */
export function lastEnteredGrind(
  storedBrews: readonly unknown[],
): LastGrind | undefined {
  let last: LastGrind | undefined;
  for (const brew of storedBrews) {
    if (isStoredObject(brew)) {
      last = laterGrind(last, brew, brewSeconds(brew));
    }
  }
  return last;
}
