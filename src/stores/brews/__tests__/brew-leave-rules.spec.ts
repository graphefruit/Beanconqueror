import { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import type { IBrew } from '../../../interfaces/brew/iBrew';
import type { DraftField, FieldContent } from '../brew-draft';
import type { BrewEntry } from '../brew-entry';
import type { BrewWay, KeptEntry } from '../brew-entry-open-rules';
import { thrownAway } from '../brew-entry-undo-rules';
import { Leaving, leavingOf, LeftBrew } from '../brew-leave-rules';
import { brewAt, NEW, open } from './kitchen-to-brew-in';
import { PlayedBrew, shotWith } from './played-brew';

/** A brew as it was opened, to be put aside. */
function brewBy(way: BrewWay = NEW, uuid = 'mine'): KeptEntry {
  const { entry, opened, from } = open(way, undefined, { uuid });
  return { entry, opened, from, at: 200 };
}

function changed(brew: KeptEntry, changes: Partial<BrewEntry>): KeptEntry {
  return { ...brew, entry: { ...brew.entry, ...changes } };
}

function typed(
  field: DraftField,
  content: FieldContent,
  brew = brewBy(),
): KeptEntry {
  const { entry } = new PlayedBrew(brew.entry).types(field, content);
  return { ...brew, entry };
}

const DOSE = typed('grind_weight', { grind_weight: 19 });
const NOTE = typed('note', { note: 'for guests' });
/** Somebody has typed 4:00 and nothing else; the time lies in the clock. */
const TIME: KeptEntry = {
  ...typed('brew_time', { brew_time: 240 }),
  time: { seconds: 240, milliseconds: 0 },
};
const WITH_PHOTO = changed(brewBy(), {
  photos: { config: { uuid: 'mine' }, attachments: ['photos/1.jpg'] },
});
/** It ran, was thrown away, and can still be had back. */
const RESET: KeptEntry = {
  ...brewBy(),
  undo: thrownAway(brewBy().entry, shotWith({ beverage: 36 })),
};

/** One that waits for the next "+" since this morning. */
const DRAFT: KeptEntry = {
  ...typed('note', { note: 'this morning' }, brewBy(NEW, 'another')),
  at: 100,
};

const STORED = brewBy({
  by: 'edit',
  brew: brewAt(50, { bean: 'kenya', brew_time: 28 }) as unknown as IBrew,
});

describe('what becomes of a brew whose form is left', () => {
  const left = (changes: Partial<LeftBrew> = {}): LeftBrew => ({
    phase: 'before',
    brew: brewBy(),
    isChanged: false,
    ...changes,
  });

  type Case = readonly [
    brew: string,
    left: LeftBrew,
    byClosing: Leaving,
    onToAPage: Leaving,
  ];

  const table = (cases: readonly Case[]) => {
    for (const [brew, facts, byClosing, onToAPage] of cases) {
      it(`goes by where it stands: ${brew}`, () => {
        expect(leavingOf('close', facts)).withContext('✕').toEqual(byClosing);
        expect(leavingOf('page', facts))
          .withContext('on to a page')
          .toEqual(onToAPage);
      });
    }
  };

  describe('a new one', () => {
    table([
      ['untouched', left(), 'closes', 'closes'],
      [
        'untouched, while another one waits as the draft',
        left({ draft: DRAFT }),
        'closes',
        'closes',
      ],
      ['a dose typed', left({ brew: DOSE }), { about: 'draft' }, 'keeps'],
      ['a note typed', left({ brew: NOTE }), { about: 'draft' }, 'keeps'],
      ['only 4:00 typed', left({ brew: TIME }), { about: 'draft' }, 'keeps'],
      ['a photo', left({ brew: WITH_PHOTO }), { about: 'draft' }, 'keeps'],
      [
        'reset, with its shot still to be had back',
        left({ brew: RESET }),
        { about: 'draft' },
        'keeps',
      ],
      [
        'begun, while another one waits as the draft',
        left({ brew: DOSE, draft: DRAFT }),
        { about: 'draft', replaces: DRAFT },
        { about: 'draft', replaces: DRAFT },
      ],
      ['waits, untouched', left({ phase: 'waiting' }), 'closes', 'stays'],
      [
        'waits, a dose typed',
        left({ phase: 'waiting', brew: DOSE }),
        { about: 'draft' },
        'stays',
      ],
      ['starts, untouched', left({ phase: 'starting' }), 'closes', 'stays'],
      [
        'starts, a dose typed',
        left({ phase: 'starting', brew: DOSE }),
        { about: 'draft' },
        'stays',
      ],
      ['runs', left({ phase: 'running' }), { about: 'recording' }, 'stays'],
      ['over', left({ phase: 'done' }), { about: 'shot' }, { about: 'shot' }],
    ]);
  });

  describe('the draft that was taken up', () => {
    const takenUp = typed('note', { note: 'this morning' });
    const draft = takenUp;
    const again = (brew: KeptEntry, phase: LeftBrew['phase'] = 'before') =>
      left({ brew, takenUp, draft, phase });

    table([
      ['just as it was', again(takenUp), 'closes', 'closes'],
      [
        'changed since',
        again(typed('grind_weight', { grind_weight: 19 }, takenUp)),
        { about: 'draft' },
        'keeps',
      ],
      [
        'a photo added since, in the same list',
        again(changed(takenUp, { photos: WITH_PHOTO.entry.photos })),
        { about: 'draft' },
        'keeps',
      ],
      [
        'a time typed since',
        again({ ...takenUp, time: { seconds: 5, milliseconds: 0 } }),
        { about: 'draft' },
        'keeps',
      ],
      [
        'a shot thrown away since',
        again({ ...takenUp, undo: RESET.undo }),
        { about: 'draft' },
        'keeps',
      ],
      ['over', again(takenUp, 'done'), { about: 'shot' }, { about: 'shot' }],
      [
        'emptied since',
        again(typed('note', 'emptied', takenUp)),
        'drops',
        'drops',
      ],
      [
        'emptied since, and waits',
        again(typed('note', 'emptied', takenUp), 'waiting'),
        'drops',
        'stays',
      ],
    ]);

    const other = (before: KeptEntry, brew: KeptEntry) =>
      left({ brew, takenUp: before, draft: before });
    const withoutPhoto = changed(WITH_PHOTO, { photos: brewBy().entry.photos });
    table([
      [
        'its only photo taken off',
        other(WITH_PHOTO, withoutPhoto),
        'drops',
        'drops',
      ],
      [
        'its dose typed back to what the form had opened with',
        other(DOSE, typed('grind_weight', { grind_weight: 16 }, DOSE)),
        'drops',
        'drops',
      ],
      [
        'nothing left of it as it was taken up, as its bean is gone',
        other(brewBy(), brewBy()),
        'drops',
        'drops',
      ],
    ]);

    it('is the same one with what its machine has answered since', () => {
      const chosen = (profile: string) => ({
        type: PreparationDeviceType.METICULOUS,
        params: { profile } as never,
      });
      const answered = changed(takenUp, { machine: chosen('last') });
      const opened = { ...takenUp.opened, machine: chosen('last') };
      const byMachine = again({ ...answered, opened });
      expect(leavingOf('close', byMachine)).toBe('closes');

      const other = changed(answered, { machine: chosen('another') });
      const byHand = again({ ...other, opened });
      expect(leavingOf('close', byHand)).toEqual({ about: 'draft' });
    });

    it('is asked for as any other brew once it waits no more', () => {
      const facts = left({ brew: takenUp, takenUp });
      expect(leavingOf('close', facts)).toEqual({ about: 'draft' });
    });
  });

  describe('a stored one', () => {
    const stored = (changes: Partial<LeftBrew> = {}) =>
      left({ brew: STORED, phase: 'done', ...changes });

    table([
      ['as it was', stored({ draft: DRAFT }), 'closes', 'closes'],
      [
        'changed',
        stored({ isChanged: true }),
        { about: 'changes' },
        { about: 'changes' },
      ],
      [
        'its shot thrown away',
        stored({ isChanged: true, phase: 'before', draft: DRAFT }),
        { about: 'changes' },
        { about: 'changes' },
      ],
      [
        'waits to be recorded anew',
        stored({ isChanged: true, phase: 'waiting' }),
        { about: 'changes' },
        'stays',
      ],
      [
        'is recorded anew',
        stored({ isChanged: true, phase: 'running' }),
        { about: 'newRecording' },
        'stays',
      ],
    ]);
  });
});
