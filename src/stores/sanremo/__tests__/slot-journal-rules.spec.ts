import {
  duplicateSlotRecords,
  isSameOnSlot,
  keyOfSlot,
  machineSlots,
  profilePlacements,
  SANREMO_KEY_SLOTS,
  SanremoSlotRecord,
  slotOccupant,
  slotRecord,
} from '../slot-journal-rules';

const BUILTINS = ['Damian LRv3', 'PSPH', 'ExDos'];

function record(
  uuid: string,
  values: Partial<SanremoSlotRecord> = {},
): SanremoSlotRecord {
  return {
    config: { uuid, unix_timestamp: 1 },
    kind: 'slot',
    machine: 'you',
    slot: 0,
    state: 'sent',
    profile: 'p1',
    name: 'Blooming 18 g',
    data: 'AAA',
    at: 100,
    ...values,
  };
}

describe('Sanremo slot journal', () => {
  it('keeps the newest record per slot of one machine', () => {
    const slots = machineSlots(
      [
        record('old', { at: 100 }),
        record('new', { at: 200, name: 'Turbo' }),
        record('other machine', { machine: 'shop', at: 300 }),
        record('slot 12', { slot: 11 }),
      ],
      'you',
    );

    expect([...slots.keys()].sort()).toEqual([0, 11]);
    expect(slots.get(0).config.uuid).toBe('new');
  });

  it('finds the older records of a slot, which a sync or an import can leave', () => {
    expect(
      duplicateSlotRecords([
        record('old', { at: 100 }),
        record('new', { at: 200 }),
        record('elsewhere', { machine: 'shop' }),
      ]),
    ).toEqual(['old']);
  });

  it('says what lies on a slot: built in, sent by BeanConqueror or unknown', () => {
    const slots = machineSlots(
      [
        record('sent', { slot: 1, name: 'Turbo', at: 5 }),
        record('broken off', { slot: 2, state: 'unknown', name: 'Lever' }),
      ],
      'you',
    );

    expect(slotOccupant(slots, 0, BUILTINS)).toEqual({
      kind: 'builtin',
      name: 'Damian LRv3',
    });
    expect(slotOccupant(slots, 1, BUILTINS)).toEqual(
      jasmine.objectContaining({ kind: 'sent', name: 'Turbo', at: 5 }),
    );
    expect(slotOccupant(slots, 2, BUILTINS)).toEqual({
      kind: 'unknown',
      name: 'Lever',
      at: 100,
    });
    expect(slotOccupant(slots, 12, BUILTINS)).toEqual({
      kind: 'unknown',
      name: null,
      at: null,
    });
  });

  it('never takes a built-in or unknown slot for the profile, so overwriting it is asked', () => {
    const slots = machineSlots(
      [
        record('sent', { slot: 1 }),
        record('unknown', { slot: 2, state: 'unknown' }),
      ],
      'you',
    );

    expect(
      isSameOnSlot(slotOccupant(slots, 0, BUILTINS), 'p1', 'AAA'),
    ).toBeFalse();
    expect(
      isSameOnSlot(slotOccupant(slots, 2, BUILTINS), 'p1', 'AAA'),
    ).toBeFalse();
    expect(
      isSameOnSlot(slotOccupant(slots, 1, BUILTINS), 'p1', 'BBB'),
    ).toBeFalse();
    expect(
      isSameOnSlot(slotOccupant(slots, 1, BUILTINS), 'p1', 'AAA'),
    ).toBeTrue();
  });

  it('lists the slots of a profile and whether it changed since it was sent', () => {
    const slots = machineSlots(
      [
        record('a', { slot: 11, data: 'OLD' }),
        record('b', { slot: 0 }),
        record('c', { slot: 3, profile: 'p2' }),
        record('d', { slot: 4, state: 'unknown' }),
      ],
      'you',
    );

    expect(profilePlacements(slots, 'p1', 'AAA')).toEqual([
      { slot: 0, changed: false },
      { slot: 11, changed: true },
    ]);
  });

  it('writes a record for a slot, in place of the one it had', () => {
    const before = record('kept', { slot: 3, name: 'Old' });
    const next = slotRecord(
      'you',
      3,
      { id: 'p9', name: 'New', data: 'NEW' },
      'unknown',
      500,
      before,
    );

    expect(next).toEqual({
      config: before.config,
      kind: 'slot',
      machine: 'you',
      slot: 3,
      state: 'unknown',
      profile: 'p9',
      name: 'New',
      data: 'NEW',
      at: 500,
    });
    expect(
      slotRecord('you', 3, { id: 'p9', name: 'New', data: 'NEW' }, 'sent', 1)
        .config.uuid,
    ).toBe('');
  });

  it('names the keys P1 to P3 by the slots they start', () => {
    expect(SANREMO_KEY_SLOTS.map(keyOfSlot)).toEqual([1, 2, 3]);
    expect(keyOfSlot(11)).toBeNull();
  });
});
