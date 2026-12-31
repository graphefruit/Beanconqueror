import {
  parseAmount,
  WATER_MINERALS,
  WATER_UNIT_KEYS,
} from './water-card-rules';
import { amountTyped, UnitField, WaterDraft } from './water-form-rules';
import { convertHardness } from './water-hardness-rules';

/** A value as typed, and the key of its unit. */
interface TypedValue {
  readonly text: string;
  readonly unit: string;
}

/**
 * What a change of the unit wrote into a field, and what had been typed
 * before: as long as the field still holds what was written, the next change
 * starts from what was typed, and never from a rounded number.
 */
export type Conversions = Partial<
  Record<
    UnitField,
    { readonly typed: TypedValue; readonly written: TypedValue }
  >
>;

/** `shown` in `unit`, of which `typed` was typed. */
function inUnit(
  shown: TypedValue,
  typed: TypedValue,
  unit: string,
  language: string,
): string {
  if (unit === typed.unit) {
    return typed.text;
  }
  // Without a known unit there is nothing to convert.
  if (![unit, shown.unit].every((key) => WATER_UNIT_KEYS.includes(key))) {
    return shown.text;
  }
  const value = parseAmount(typed.text, language);
  const converted = convertHardness(value, typed.unit, unit);
  return converted === value ? typed.text : amountTyped(converted, language);
}

/**
 * `draft` with each of `fields` in `unit`, and what that wrote. A hardness is
 * converted, minerals keep their number. In the unit it was typed in, a value
 * is the typed text again.
 */
export function withUnit(
  draft: WaterDraft,
  fields: readonly UnitField[],
  unit: string,
  language = 'en',
  before: Conversions = {},
): { draft: WaterDraft; conversions: Conversions } {
  const next = { ...draft };
  const conversions = { ...before };
  for (const field of fields) {
    const key = `${field}_type` as const;
    next[key] = unit;
    if (WATER_MINERALS.includes(field)) {
      continue;
    }
    const shown = { text: draft[field], unit: draft[key] };
    const last = before[field];
    const typed =
      last?.written.text === shown.text && last.written.unit === shown.unit
        ? last.typed
        : shown;
    next[field] = inUnit(shown, typed, unit, language);
    const written = { text: next[field], unit };
    // A number that had no known unit is from now on one in `unit`.
    const known = WATER_UNIT_KEYS.includes(shown.unit) || unit === typed.unit;
    conversions[field] = { typed: known ? typed : written, written };
  }
  return { draft: next, conversions };
}

/**
 * The `fields` a change of the unit from `before` to `after` converted and
 * nobody changed since, with their numbers before; empty when there are none.
 */
export function numbersToBringBack(
  before: WaterDraft,
  after: WaterDraft,
  now: WaterDraft,
  fields: readonly UnitField[],
): Partial<WaterDraft> {
  return Object.fromEntries(
    fields
      .filter(
        (field) =>
          after[field] !== before[field] &&
          now[field] === after[field] &&
          now[`${field}_type`] === after[`${field}_type`],
      )
      .map((field) => [field, before[field]]),
  );
}
