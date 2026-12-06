import { IConfig } from '../../interfaces/objectConfig/iObjectConfig';

/**
 * What BeanConqueror sent to which slot of a machine. The machine gives
 * loaded profiles not back, so this journal is all there is: a slot is "sent"
 * after an upload ran through (never confirmed), "unknown" while one runs and
 * after one that broke off. Slots 1–11 hold the built-in profiles until
 * something is sent there; 12–16 are unknown without a record.
 */
export interface SanremoSlotRecord {
  readonly config: IConfig;
  readonly kind: 'slot';
  /** uuid of the preparation method the machine belongs to. */
  readonly machine: string;
  /** 0–15, shown as Platz 1–16. */
  readonly slot: number;
  readonly state: 'sent' | 'unknown';
  /** uuid of the own profile, or id of a shipped one. */
  readonly profile: string | null;
  /** Name at the time it was sent, kept when the profile is renamed or deleted. */
  readonly name: string;
  /** The packed profile that was sent, to tell later changes. */
  readonly data: string;
  /** Milliseconds. */
  readonly at: number;
}

/** The firmware has 11 built-in profiles on slots 0–10. */
export const SANREMO_BUILTIN_SLOTS = 11;

/**
 * Slots of the keys P1–P3 as the machine has them from the factory (Damian
 * LRv3, Cremina Lever, Adaptive Ladder). The machine does not report them, so
 * BeanConqueror mirrors this assignment; a test shot tells whether it holds.
 */
export const SANREMO_KEY_SLOTS: readonly number[] = [0, 5, 10];

export type SanremoSlotOccupant =
  | { readonly kind: 'builtin'; readonly name: string }
  | {
      readonly kind: 'sent';
      readonly name: string;
      readonly at: number;
      readonly profile: string | null;
      readonly data: string;
    }
  | {
      readonly kind: 'unknown';
      readonly name: string | null;
      readonly at: number | null;
    };

/** The newest record of each slot of the machine. */
export function machineSlots(
  records: readonly SanremoSlotRecord[],
  machine: string,
): Map<number, SanremoSlotRecord> {
  const slots = new Map<number, SanremoSlotRecord>();
  for (const record of records) {
    const known = slots.get(record.slot);
    if (record.machine === machine && (!known || record.at >= known.at)) {
      slots.set(record.slot, record);
    }
  }
  return slots;
}

/** uuids of the records that a newer one of the same slot replaces. */
export function duplicateSlotRecords(
  records: readonly SanremoSlotRecord[],
): string[] {
  const newest = new Map<string, SanremoSlotRecord>();
  for (const record of records) {
    const key = `${record.machine}|${record.slot}`;
    const known = newest.get(key);
    if (!known || record.at >= known.at) {
      newest.set(key, record);
    }
  }
  const kept = new Set([...newest.values()]);
  return records
    .filter((record) => !kept.has(record))
    .map((record) => record.config.uuid);
}

export function slotOccupant(
  slots: ReadonlyMap<number, SanremoSlotRecord>,
  slot: number,
  builtinNames: readonly string[],
): SanremoSlotOccupant {
  const record = slots.get(slot);
  if (record?.state === 'sent') {
    return {
      kind: 'sent',
      name: record.name,
      at: record.at,
      profile: record.profile,
      data: record.data,
    };
  }
  if (record) {
    return { kind: 'unknown', name: record.name, at: record.at };
  }
  return slot < SANREMO_BUILTIN_SLOTS
    ? { kind: 'builtin', name: builtinNames[slot] ?? '' }
    : { kind: 'unknown', name: null, at: null };
}

/**
 * Only a slot that holds exactly this profile, as sent, may be loaded again
 * without asking; a built-in or unknown slot is never overwritten silently.
 */
export function isSameOnSlot(
  occupant: SanremoSlotOccupant,
  profile: string,
  data: string,
): boolean {
  return (
    occupant.kind === 'sent' &&
    occupant.profile === profile &&
    occupant.data === data
  );
}

/** The slots the profile was sent to, and whether it changed since. */
export function profilePlacements(
  slots: ReadonlyMap<number, SanremoSlotRecord>,
  profile: string,
  data: string,
): { readonly slot: number; readonly changed: boolean }[] {
  return [...slots.values()]
    .filter((record) => record.state === 'sent' && record.profile === profile)
    .map((record) => ({ slot: record.slot, changed: record.data !== data }))
    .sort((a, b) => a.slot - b.slot);
}

/** The record of a slot; with `existing` it replaces that one. */
export function slotRecord(
  machine: string,
  slot: number,
  profile: {
    readonly id: string;
    readonly name: string;
    readonly data: string;
  },
  state: SanremoSlotRecord['state'],
  at: number,
  existing?: SanremoSlotRecord,
): SanremoSlotRecord {
  return {
    config: existing?.config ?? { uuid: '', unix_timestamp: 0 },
    kind: 'slot',
    machine,
    slot,
    state,
    profile: profile.id,
    name: profile.name,
    data: profile.data,
    at,
  };
}

/** 1–3 for the slot of a key P1–P3, null for any other slot. */
export function keyOfSlot(slot: number): number | null {
  const key = SANREMO_KEY_SLOTS.indexOf(slot);
  return key >= 0 ? key + 1 : null;
}
