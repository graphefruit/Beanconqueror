import { WATER_UNIT } from '../../enums/water/waterUnit';
import { IWater } from '../../interfaces/water/iWater';
import { DeepReadonly } from '../core/read-only';
import { WATER_HARDNESS, WATER_MINERALS, WaterField } from './water-card-rules';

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

/** A stored value as the form shows it: empty for none, as typed otherwise. */
function typed(value: unknown): string {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value !== 0 ? String(value) : '';
  }
  return typeof value === 'string' ? value : '';
}

/** The draft of `water`; of a new one with nothing in it. */
export function waterDraft(water: StoredWater | undefined): WaterDraft {
  const draft: Record<string, string> = {
    name: water?.name ?? '',
    note: water?.note ?? '',
  };
  for (const field of FIELDS) {
    draft[field] = typed(water?.[field]);
  }
  for (const field of UNIT_FIELDS) {
    const unit = water?.[`${field}_type`] as unknown;
    draft[`${field}_type`] = typeof unit === 'string' ? unit : 'UNKNOWN';
  }
  return draft as WaterDraft;
}

/**
 * A typed value as a number: a decimal comma counts as a point; anything
 * that is no number, or below 0, is no value (0), as for a new water.
 */
export function parseAmount(text: string): number {
  const value = parseFloat(text.trim().replace(',', '.'));
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/**
 * The fields "Save" writes. A value whose text was not changed keeps what is
 * stored, so a value is only rewritten when it was changed (K3-08).
 */
export function savedWater(
  draft: WaterDraft,
  stored: StoredWater | undefined,
): Partial<IWater> {
  const before = waterDraft(stored);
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
      stored && draft[key] === before[key]
        ? stored[key]
        : (draft[key] as WATER_UNIT);
  }
  return fields as Partial<IWater>;
}
