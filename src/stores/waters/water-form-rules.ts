import { IWater } from '../../interfaces/water/iWater';
import { numberText } from '../core/number-text';
import { DeepReadonly } from '../core/read-only';
import {
  parseAmount,
  WATER_HARDNESS,
  WATER_MINERALS,
  WaterField,
} from './water-card-rules';

/** The values of a water that have a unit of their own. */
export type UnitField = Exclude<WaterField, 'tds'>;
type UnitKey = `${UnitField}_type`;

/**
 * What the water form edits: name, note, each value as typed and the key of
 * the unit of each value but the dissolved solids, which are ppm.
 */
export type WaterDraft = { name: string; note: string } & Record<
  WaterField,
  string
> &
  Record<UnitKey, string>;

const FIELDS: readonly WaterField[] = [...WATER_HARDNESS, ...WATER_MINERALS];
export const UNIT_FIELDS = FIELDS.filter(
  (field): field is UnitField => field !== 'tds',
);

type StoredWater = Pick<
  DeepReadonly<IWater>,
  'name' | 'note' | WaterField | UnitKey
>;

/**
 * A number as a field shows it, with the decimal sign of `language` and no
 * grouping, which `parseAmount` would read as a decimal sign.
 */
export function amountTyped(value: number, language: string): string {
  return numberText(value, language, { max: 10, grouping: false });
}

/** A stored value as the form shows it: empty for none, as typed otherwise. */
function typed(value: unknown, language: string): string {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value !== 0
      ? amountTyped(value, language)
      : '';
  }
  return typeof value === 'string' ? value : '';
}

/**
 * The draft of `water`; of a new one with nothing in it. Minerals without a
 * unit, as 8.x stored every one, read as mg/l: the form offers no other
 * unit for them (V4 K3).
 */
export function waterDraft(
  water: StoredWater | undefined,
  language = 'en',
): WaterDraft {
  const draft: Record<string, string> = {
    name: water?.name ?? '',
    note: water?.note ?? '',
  };
  for (const field of FIELDS) {
    draft[field] = typed(water?.[field], language);
  }
  for (const field of UNIT_FIELDS) {
    const unit = water?.[`${field}_type`] as unknown;
    const text = typeof unit === 'string' ? unit : 'UNKNOWN';
    draft[`${field}_type`] =
      WATER_MINERALS.includes(field) && ['', 'UNKNOWN'].includes(text)
        ? 'MG_L'
        : text;
  }
  return draft as WaterDraft;
}

/**
 * The fields "Save" writes. A value whose text and unit were not changed
 * keeps what is stored, so a value is only rewritten when it was changed
 * (K3-08); a changed one is written with the unit it was typed in.
 */
export function savedWater(
  draft: WaterDraft,
  stored: StoredWater | undefined,
  language = 'en',
): Partial<IWater> {
  const before = waterDraft(stored, language);
  const fields: Record<string, unknown> = {
    name: draft.name.trim(),
    note: draft.note,
  };
  for (const field of FIELDS) {
    fields[field] =
      stored && draft[field] === before[field]
        ? stored[field]
        : parseAmount(draft[field]);
  }
  for (const field of UNIT_FIELDS) {
    const key = `${field}_type` as const;
    fields[key] =
      stored && draft[key] === before[key] && draft[field] === before[field]
        ? stored[key]
        : draft[key];
  }
  return fields;
}

/**
 * The units a new custom water starts with (V4 K3): hardness and alkalinity
 * by language, German in °dH, any other in ppm as CaCO₃; minerals in mg/l.
 */
export function newWaterUnits(language: string): Record<UnitKey, string> {
  const hardness = language.startsWith('de') ? 'DH' : 'PPM';
  const units: Record<string, string> = {};
  for (const field of UNIT_FIELDS) {
    units[`${field}_type`] = WATER_MINERALS.includes(field) ? 'MG_L' : hardness;
  }
  return units;
}

/** The unit all `fields` of `draft` share; undefined where they differ. */
export function sharedUnit(
  draft: WaterDraft,
  fields: readonly UnitField[],
): string | undefined {
  const units = new Set(fields.map((field) => draft[`${field}_type`]));
  return units.size === 1 ? [...units][0] : undefined;
}

/** `draft` with each of `fields` in `unit`. */
export function withUnit(
  draft: WaterDraft,
  fields: readonly UnitField[],
  unit: string,
): WaterDraft {
  const next = { ...draft };
  for (const field of fields) {
    next[`${field}_type`] = unit;
  }
  return next;
}
