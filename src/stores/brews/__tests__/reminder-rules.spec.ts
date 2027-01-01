import {
  allReminders,
  dueReminders,
  remindersOf,
  type BrewReminders,
  type Reminder,
  type ReminderFacts,
  type ReminderWhen,
} from '../reminder-rules';

const SWITCHES = { on: true, sound: true, vibration: false };

function reminder(when: ReminderWhen, changes: Partial<Reminder> = {}) {
  return { id: 'one', name: 'One', when, ...SWITCHES, ...changes };
}

/** What is due of one reminder; `reading` is of a brew in its tenth second. */
function isDue(
  when: ReminderWhen,
  reading: Partial<ReminderFacts['reading']>,
  facts: Partial<ReminderFacts> = {},
): boolean {
  const now = {
    reading: { seconds: 10, ...reading },
    target: 36,
    dose: 18,
    ignored: false,
    ...facts,
  };
  return dueReminders([reminder(when)], now, new Set()).length > 0;
}

describe('the reminders of a brew', () => {
  describe('are due', () => {
    it('before the target by what the brew has taken, not by what lies on the scale', () => {
      const when = { at: 'target', before: 3 } as const;

      expect(isDue(when, { counted: 32.9 })).toBeFalse();
      expect(isDue(when, { counted: 33 })).toBeTrue();
      expect(isDue(when, { counted: 20, weight: 50, onScale: 50 })).toBeFalse();
      expect(isDue(when, { counted: 40 }, { target: undefined })).toBeFalse();
      // Nothing has come yet, however small the target is.
      const far = { at: 'target', before: 10 } as const;
      expect(isDue(far, { counted: 0 }, { target: 8 })).toBeFalse();
      expect(isDue(far, { counted: 0.1 }, { target: 8 })).toBeTrue();
      expect(isDue(when, {})).toBeFalse();
    });

    it('at a weight, in grams or as a ratio to the dose', () => {
      expect(isDue({ at: 'weight', grams: 20 }, { counted: 20 })).toBeTrue();
      expect(isDue({ at: 'weight', grams: 20 }, { counted: 19 })).toBeFalse();
      const double = { at: 'weight', ratio: 2 } as const;
      expect(isDue(double, { counted: 36 })).toBeTrue();
      expect(isDue(double, { counted: 35 })).toBeFalse();
      expect(isDue(double, { counted: 36 }, { dose: 0 })).toBeFalse();
      expect(isDue(double, { counted: 36 }, { dose: undefined })).toBeFalse();
    });

    it('at a time, also where nobody weighs or the scale is ignored', () => {
      expect(isDue({ at: 'time', seconds: 10 }, {})).toBeTrue();
      expect(isDue({ at: 'time', seconds: 11 }, {})).toBeFalse();
      expect(
        isDue({ at: 'time', seconds: 10 }, {}, { ignored: true }),
      ).toBeTrue();
    });

    it('with too little flow, once something has flowed and from a second on', () => {
      const when = { at: 'lowFlow', below: 1, from: 8 } as const;

      expect(isDue(when, { counted: 5, flow: 0.8 })).toBeTrue();
      expect(isDue(when, { counted: 5, flow: 1 })).toBeFalse();
      expect(isDue(when, { counted: 0, flow: 0 })).toBeFalse();
      expect(isDue(when, { counted: 5, flow: 0.8, seconds: 7 })).toBeFalse();
      expect(isDue(when, { counted: 5 })).toBeFalse();
    });

    it('never by weight or flow while the scale is ignored', () => {
      const reading = { counted: 50, flow: 0.1 };
      for (const when of [
        { at: 'target', before: 0 },
        { at: 'weight', grams: 20 },
        { at: 'lowFlow', below: 1, from: 0 },
      ] as const) {
        expect(isDue(when, reading)).toBeTrue();
        expect(isDue(when, reading, { ignored: true })).toBeFalse();
      }
    });

    it('once, and only while they are on', () => {
      const when = { at: 'time', seconds: 5 } as const;
      const both = [reminder(when), reminder(when, { id: 'two', on: false })];
      const now = { reading: { seconds: 10 }, ignored: false };

      expect(dueReminders(both, now, new Set()).map(({ id }) => id)).toEqual([
        'one',
      ]);
      expect(dueReminders(both, now, new Set(['one']))).toEqual([]);
    });
  });

  describe('as a brew has stored them', () => {
    const read = (reminders: unknown) => remindersOf({ reminders });
    const TARGET = { on: true, before: 3, sound: false, vibration: true };

    it('are read whole, that at the target first', () => {
      const own = [
        reminder({ at: 'weight', grams: 20 }),
        reminder({ at: 'weight', ratio: 2 }, { id: 'two' }),
        reminder({ at: 'time', seconds: 5 }, { id: 'three' }),
        reminder({ at: 'lowFlow', below: 1, from: 8 }, { id: 'four' }),
      ];
      const stored: BrewReminders = { target: TARGET, own };

      expect(read(stored)).toEqual(stored);
      expect(allReminders(stored)).toEqual([
        {
          id: 'target',
          name: '',
          on: true,
          when: { at: 'target', before: 3 },
          sound: false,
          vibration: true,
        },
        ...own,
      ]);
    });

    it('are none where there is nothing of the kind, but some where all are off', () => {
      for (const none of [undefined, null, 'x', 7, [], {}, { own: [] }]) {
        expect(read(none)).withContext(JSON.stringify(none)).toBeUndefined();
      }
      const off = { target: { ...TARGET, on: false }, own: [] };
      expect(read(off)).toEqual(off);
    });

    it('leave out what nobody can read, and never break', () => {
      const fine = reminder({ at: 'time', seconds: 5 });
      const own = [
        7,
        null,
        'x',
        { ...fine, when: { at: 'moon', phase: 1 } },
        { ...fine, when: null },
        { ...fine, when: { at: 'time', seconds: -5 } },
        { ...fine, when: { at: 'weight' } },
        { ...fine, id: 7 },
        { ...fine, when: { at: 'time', seconds: '5' } },
      ];

      expect(read({ target: null, own })?.own).toEqual([fine]);
      expect(read({ target: TARGET, own: 'x' })?.own).toEqual([]);
      for (const before of [99, -1, 'x', null]) {
        expect(read({ target: { ...TARGET, before } })?.target.before).toBe(0);
      }
      expect(read({ target: { ...TARGET, before: '3' } })?.target.before).toBe(
        3,
      );
    });
  });
});
