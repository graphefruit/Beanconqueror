import { pick } from 'lodash';

import { MACHINE_FACES } from '../../../app/brew/machines/machine-faces';
import type { ClockTime } from '../../../brew-session/rules/timer-status';
import { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import type { IMillBurr } from '../../../interfaces/mill/iMill';
import {
  chooseBean,
  chooseMill,
  openOne,
  storedOne,
} from '../brew-choice-rules';
import type { BrewDraft } from '../brew-draft';
import { otherGrinder } from '../brew-draft-mill-rules';
import type { BrewEntry, UndoStep } from '../brew-entry';
import { BrewWay, KeptEntry } from '../brew-entry-open-rules';
import { isBegun, shownValues, started } from '../brew-entry-rules';
import {
  thrownAway,
  undone,
  undoneChange,
  withChoice,
} from '../brew-entry-undo-rules';
import { prefillIndex } from '../brew-prefill-index';
import { machineChoice } from '../machine-choice-rules';
import {
  bean,
  brewAt,
  BREWS,
  espresso,
  Kitchen,
  kitchen,
  mill,
  NEW,
  open,
  settings,
  sourcesOf,
  v60,
  written,
} from './kitchen-to-brew-in';
import { PlayedBrew, shotWith } from './played-brew';

describe('a brew that was put aside', () => {
  /** Kenya on the V60 as somebody has left it: with a dose and a note of its own. */
  function putAside(stored = kitchen(), way: BrewWay = NEW): KeptEntry {
    const { entry, opened, fromArchive } = open(way, stored);
    const played = new PlayedBrew(entry)
      .types('grind_weight', { grind_weight: 19 })
      .types('note', { note: 'for guests' });
    return { entry: played.entry, opened, fromArchive, at: 100 };
  }
  const takeUp = (kept: KeptEntry, stored: Kitchen, changes = {}) =>
    open({ by: 'kept', kept }, stored, changes);

  it('goes on as it was left, with its time and what "Undo" takes back', () => {
    const { entry: left, ...rest } = putAside();
    const kept: KeptEntry = {
      ...rest,
      // Somebody has seen that as the brew was opened first.
      entry: { ...left, leftOut: [{ of: 'bean_type', name: 'java' }] },
      from: BREWS[3],
      time: { seconds: 240, milliseconds: 0 },
      undo: { before: putAside().entry, after: putAside().entry },
    };
    const { entry, opened, from, time, undo } = takeUp(kept, kitchen());

    expect(entry).toEqual({ ...kept.entry, leftOut: [] });
    expect(entry.photos).toBe(kept.entry.photos);
    expect(opened).toBe(kept.opened);
    expect(from).toBe(kept.from);
    expect(time).toBe(kept.time);
    expect(undo).toEqual(kept.undo);
    expect(isBegun(entry, opened, { measured: {} })).toBeTrue();
  });

  it('gets the first open bean for one that is gone, with its grind size, and keeps what was entered', () => {
    const gone = { of: 'bean_type', name: 'kenya', gone: 'archived' } as const;
    const { entry } = takeUp(
      putAside(),
      kitchen({ beans: [bean('brazil'), bean('kenya', true)] }),
    );

    expect(written(entry)).toBe(
      'brazil, v60, comandante: 24, 19 g, 96 °C, 260 g of water',
    );
    expect(entry.draft.values.note).toBe('for guests');
    expect(entry.leftOut).toEqual([gone]);

    const deleted = takeUp(putAside(), kitchen({ beans: [bean('brazil')] }));
    expect(deleted.entry.leftOut).toEqual([
      { of: 'bean_type', name: '', gone: 'deleted' },
    ]);
  });

  it('keeps a bean that its tag has brought from the archive, unless it is deleted', () => {
    const archived = kitchen({ beans: [bean('brazil'), bean('kenya', true)] });

    for (const way of [
      { by: 'bean', bean: 'kenya' },
      { by: 'method', method: 'v60', bean: 'kenya' },
    ] as const) {
      const kept = putAside(archived, way);
      const again = takeUp(kept, archived);
      expect(again.entry).toEqual(kept.entry);
      // Also as it is put aside once more.
      expect(takeUp({ ...again, at: 200 }, archived).entry).toEqual(kept.entry);

      const { entry } = takeUp(kept, kitchen({ beans: [bean('brazil')] }));
      expect(entry.draft.values.bean).toBe('brazil');
      expect(entry.leftOut.map(({ gone }) => gone)).toEqual(['deleted']);
    }
    expect('fromArchive' in open({ by: 'bean', bean: 'kenya' })).toBeFalse();
  });

  it('gets the first method for one that is gone, with the recipe of that', () => {
    const { entry: left, ...rest } = putAside();
    const played = new PlayedBrew(left).types('brew_quantity', {
      brew_quantity: 300,
    });
    const { entry, from } = takeUp(
      { ...rest, entry: played.entry, from: BREWS[3] },
      kitchen({ methods: [espresso(), v60({ finished: true })] }),
    );

    // The last espresso of this bean has brought its grinder, and there is no water in it.
    expect(written(entry)).toBe('kenya, espresso, niche: 14, 19 g, 93 °C');
    expect(entry.leftOut).toEqual([
      { of: 'method_of_preparation', name: 'v60', gone: 'archived' },
    ]);
    // Its machine is another one, which does not go on from there.
    expect(from).toBeUndefined();
  });

  it('gets the first grinder for one that is gone, and the grind size that goes with it', () => {
    const mills = [
      mill('comandante', { finished: true }),
      mill('niche', { has_timer: false }),
    ];
    const stored = kitchen({ mills });
    const taken = takeUp(putAside(), stored).entry;

    expect(written(taken)).toBe(
      'kenya, v60, niche: 19 g, 96 °C, 260 g of water',
    );
    expect(taken.leftOut).toEqual([
      { of: 'mill', name: 'comandante', gone: 'archived' },
    ]);

    // One that was typed stays, and says which grinder it is for; a timer goes with its own.
    const own = putAside();
    const typed = {
      ...own,
      entry: new PlayedBrew(own.entry)
        .types('grind_size', { grind_size: '25' })
        .types('mill_timer', { mill_timer: 12 }).entry,
    };
    const { draft } = takeUp(typed, stored).entry;
    expect(draft.values.grind_size).toBe('25');
    expect(draft.values.mill_timer).toBe(0);
    const { index } = sourcesOf(stored);
    const openMill = (uuid: string) => openOne(mills, uuid);
    expect(otherGrinder(draft, { index, openMill })?.mill).toBe('comandante');
  });

  describe('on burrs of its own', () => {
    const burrs = (...archived: string[]): IMillBurr[] =>
      ['comandante', 'red'].map((uuid) => ({
        config: { uuid, unix_timestamp: 1 },
        name: `${uuid} burrs`,
        archived: archived.includes(uuid),
        ...(uuid === 'red' ? { installed_at: 2 } : {}),
      }));
    /** Another grinder stands first in the list. */
    const withBurrs = (archived: readonly string[], changes = {}) =>
      kitchen({
        mills: [
          mill('atom'),
          mill('comandante', { burrs: burrs(...archived) }),
        ],
        brews: [...BREWS, brewAt(50, { ...BREWS[3], mill_burr: 'red' })],
        ...changes,
      });
    const onRed = putAside(withBurrs([]));

    it('keeps them, unless they are archived: then it gets the ones that are in the grinder', () => {
      const same = takeUp(onRed, withBurrs([])).entry;
      expect(same.draft.values.mill_burr).toBe('red');
      expect(same.leftOut).toEqual([]);

      const { entry } = takeUp(onRed, withBurrs(['red']));
      expect(entry.draft.values.mill).toBe('comandante');
      expect(entry.draft.values.mill_burr).toBe('comandante');
      expect(entry.leftOut).toEqual([
        { of: 'mill', name: 'red burrs', gone: 'archived' },
      ]);
    });

    it('is told of the grinder where both are archived', () => {
      const mills = [
        mill('atom'),
        mill('comandante', { finished: true, burrs: burrs('red') }),
      ];

      expect(takeUp(onRed, withBurrs([], { mills })).entry.leftOut).toEqual([
        { of: 'mill', name: 'comandante', gone: 'archived' },
      ]);
    });

    it('goes on with those that were in the grinder where nobody has chosen any', () => {
      const off = { settings: settings(false) };
      const mills = [mill('comandante', { burrs: burrs('comandante') })];
      const kept = putAside(withBurrs([], { ...off, mills }));
      expect(kept.entry.draft.values.mill_burr).toBe('red');

      const { entry } = takeUp(kept, withBurrs([], { ...off, mills }));
      expect(entry).toEqual(kept.entry);
    });
  });

  it('gets all three at once', () => {
    const { entry } = takeUp(
      putAside(),
      kitchen({
        beans: [bean('brazil'), bean('kenya', true)],
        methods: [espresso(), v60({ finished: true })],
        mills: [mill('comandante', { finished: true }), mill('niche')],
      }),
    );

    expect(written(entry)).toBe('brazil, espresso, niche: 13, 19 g, 92 °C');
    expect(entry.leftOut.map(({ name }) => name)).toEqual([
      'kenya',
      'v60',
      'comandante',
    ]);
  });

  it('gets the grinder of its new method for a gone one, also for one that somebody has chosen', () => {
    const { entry: left, ...rest } = putAside();
    const { draft } = left;
    const chosen = chooseMill(draft, { mill: 'atom' }, sourcesOf(kitchen()));
    const { entry } = takeUp(
      { ...rest, entry: withChoice(left, chosen) },
      kitchen({
        methods: [espresso(), v60({ finished: true })],
        mills: [
          mill('atom', { finished: true }),
          mill('comandante'),
          mill('niche'),
        ],
      }),
    );

    expect(written(entry)).toBe('kenya, espresso, niche: 14, 19 g, 93 °C');
  });

  it('gets the open bean of a blend alone, with the whole dose', () => {
    const blend = {
      ...BREWS[3],
      bean_parts: [
        { bean: 'kenya', grind_weight: 10 },
        { bean: 'java', grind_weight: 6 },
      ],
    };
    // Brazil stands first in the list, but is none of them.
    const beans = (kenya: boolean) => [
      bean('brazil'),
      bean('java'),
      bean('kenya', kenya),
    ];
    const brews = [...BREWS, brewAt(50, blend)];
    const { entry, opened } = open(
      NEW,
      kitchen({ beans: beans(false), brews }),
    );
    const again = takeUp(
      { entry, opened, at: 100 },
      kitchen({ beans: beans(true), brews }),
    );

    expect(written(again.entry)).toBe(
      'java, v60, comandante: 26, 16 g, 96 °C, 260 g of water',
    );
    expect(again.entry.leftOut.map(({ name }) => name)).toEqual(['kenya']);
  });

  it('fills nothing in where prefilling is off, and repeats what it repeats', () => {
    const beans = [bean('brazil'), bean('kenya', true)];
    const off = kitchen({ settings: settings(false) });
    const kenya: BrewWay = { by: 'bean', bean: 'kenya' };
    expect(written(takeUp(putAside(off, kenya), { ...off, beans }).entry)).toBe(
      'brazil, espresso, comandante: 19 g',
    );

    const repeat: BrewWay = { by: 'repeat', brew: BREWS[2] };
    expect(
      written(takeUp(putAside(off, repeat), { ...off, beans }).entry),
    ).toBe('brazil, espresso, niche: 13, 19 g, 93 °C');
  });

  it('shows nothing of that as changed or as entered', () => {
    const { entry } = takeUp(
      putAside(),
      kitchen({
        beans: [bean('brazil'), bean('kenya', true)],
        mills: [mill('comandante', { finished: true }), mill('niche')],
      }),
    );
    const { change, origins } = entry.draft;

    expect([change, entry.changed]).toEqual([undefined, undefined]);
    expect([origins.bean_type, origins.mill]).toEqual([undefined, undefined]);
    expect(origins.grind_weight.kind).toBe('own');
  });

  describe('with a time that somebody has typed', () => {
    const TYPED: ClockTime = { seconds: 240, milliseconds: 0 };
    const NOTHING: ClockTime = { seconds: 0, milliseconds: 0 };
    /** The V60 is archived, and the form of the espresso has a field for the time or none. */
    function onEspresso(hasTime: boolean): Kitchen {
      const { manage_parameters } = espresso();
      const switches = { ...manage_parameters, brew_time: hasTime };
      const own = { use_custom_parameters: true, manage_parameters: switches };
      return kitchen({ methods: [espresso(own), v60({ finished: true })] });
    }
    function timed(): KeptEntry {
      const { entry, ...rest } = putAside();
      const played = new PlayedBrew(entry).types('brew_time', {
        brew_time: TYPED.seconds,
      });
      return { ...rest, entry: played.entry, time: TYPED };
    }
    const shown = (entry: BrewEntry, time = NOTHING) =>
      shownValues(entry, { time }).values.brew_time;

    it('keeps it with another method, unless nobody would see it in the form of that', () => {
      const seen = takeUp(timed(), onEspresso(true));
      expect(shown(seen.entry, seen.time)).toBe(240);

      const unseen = takeUp(timed(), onEspresso(false));
      expect(unseen.entry.draft.values.method_of_preparation).toBe('espresso');
      expect('time' in unseen).toBeFalse();
      expect(shown(unseen.entry)).toBe(0);
    });

    it('does not bring it into a form that has no field for it any more', () => {
      const { manage_parameters, ...rest } = settings(true);
      const off = { ...manage_parameters, brew_time: false };
      const stored = kitchen({
        settings: { ...rest, manage_parameters: off },
      });

      expect('time' in takeUp(timed(), stored)).toBeFalse();
    });

    it('has it back by an undo only where the method that comes back shows it', () => {
      const { entry: before } = timed();
      const { entry: after, opened } = open(NEW, kitchen(), { uuid: 'anew' });
      const kept = { entry: after, opened, at: 100 };
      const undoIn = (stored: Kitchen, undo: UndoStep) =>
        takeUp({ ...kept, undo }, stored).undo;
      const step = { before, after, time: TYPED };

      for (const [stored, seconds] of [
        [kitchen(), 240],
        [onEspresso(true), 240],
        [onEspresso(false), 0],
      ] as const) {
        const undo = undoIn(stored, step);
        expect(shown(undone(undo.after, undo), undo.time)).toBe(seconds);
      }
      // The clock is set all the same, or a time that was typed since would stay in it.
      expect(undoIn(onEspresso(false), step).time).toEqual(NOTHING);
      // What has left the clock alone does so on its way back, too.
      const alone = undoIn(onEspresso(false), { before, after });
      expect('time' in alone).toBeFalse();
    });
  });

  describe('after another choice', () => {
    const stored = kitchen({
      beans: [bean('brazil'), bean('java'), bean('kenya')],
    });
    const shows = () => true;

    function choosesBean({ entry, ...kept }: KeptEntry, uuid: string) {
      const draft = chooseBean(entry.draft, { bean: uuid }, sourcesOf(stored));
      return { ...kept, entry: withChoice(entry, draft) };
    }

    it('can still take that back', () => {
      const kept = choosesBean(putAside(stored), 'java');
      const { entry } = takeUp(kept, stored);

      expect(entry).toEqual(kept.entry);
      expect(undoneChange(entry, shows).draft.values.bean).toBe('kenya');
    });

    it('cannot take back what would bring a bean that is gone', () => {
      const once = choosesBean(putAside(stored), 'java');
      const without = (...gone: string[]) => ({
        ...stored,
        beans: ['brazil', 'java', 'kenya'].map((uuid) =>
          bean(uuid, gone.includes(uuid)),
        ),
      });
      const twice = choosesBean(once, 'brazil');

      for (const [kept, gone] of [
        [once, 'kenya'],
        [twice, 'java'],
        // The first of the two would come back after the second.
        [twice, 'kenya'],
      ] as const) {
        const { entry } = takeUp(kept, without(gone));

        expect(written(entry)).toBe(written(kept.entry));
        expect(entry.draft.change).withContext(gone).toBeUndefined();
        expect(entry.changed).withContext(gone).toBeUndefined();
        expect(entry.leftOut).toEqual([]);
      }
    });
  });

  describe('with a shot that was thrown away', () => {
    const now = kitchen({ beans: [bean('brazil'), bean('kenya', true)] });

    it('begins anew with an open bean, and has the shot back with the bean of that', () => {
      const { entry, opened } = open(NEW);
      const undo = thrownAway(started(entry), shotWith({ beverage: 240 }));
      const again = takeUp({ entry: undo.after, opened, at: 100, undo }, now);

      expect(again.entry.draft.values.bean).toBe('brazil');
      const back = undone(again.entry, again.undo);
      expect(back.draft.values.bean).toBe('kenya');
      expect(back.draft.values.grind_size).toBe('26');
      expect(back.draft.brewed).toBeTrue();
    });

    it('has nothing back that is gone where the undo leads to a brew to come', () => {
      const { entry: before } = putAside();
      const { entry: after, opened } = open(
        { by: 'bean', bean: 'brazil' },
        kitchen(),
        { uuid: 'anew' },
      );
      const again = takeUp(
        { entry: after, opened, at: 100, undo: { before, after } },
        now,
      );

      const back = undone(again.entry, again.undo);
      expect(written(back)).toBe(
        'brazil, v60, comandante: 24, 19 g, 96 °C, 260 g of water',
      );
      expect(back.uuid).toBe('new brew');
    });
  });

  it('sets its machine aside with the method that is gone', () => {
    const { SANREMO_YOU: type } = PreparationDeviceType;
    const machine = { type, params: { selectedMode: 'P1', stopAtWeight: 36 } };
    const { entry: left, ...kept } = putAside(kitchen(), {
      by: 'method',
      method: 'espresso',
    });
    const methods = [espresso({ finished: true }), v60()];
    const { entry } = takeUp(
      { ...kept, entry: { ...left, machine, stopFrom: 'own' } },
      kitchen({ methods }),
      {
        atMachine: (before: BrewEntry, draft: BrewDraft) =>
          machineChoice(before, draft, {
            method: storedOne(methods, draft.values.method_of_preparation),
            faces: MACHINE_FACES,
            told: { connected: undefined },
            index: () => prefillIndex([]),
            brewsOf: () => [],
          }),
      },
    );

    expect(entry.draft.values.method_of_preparation).toBe('v60');
    expect('machine' in entry || 'stopFrom' in entry).toBeFalse();
    expect(pick(entry, ['aside', 'asideStopFrom'])).toEqual({
      aside: machine,
      asideStopFrom: 'own',
    });
  });

  it('says what changes at the machine with a bean or a method that is gone', () => {
    const { MOVE2: type } = PreparationDeviceType;
    const machine = { type, params: { stopAtWeight: 36 } };
    const other = { type, params: { stopAtWeight: 40 } };
    const atMachine = jasmine
      .createSpy('atMachine')
      .and.returnValue({ machine: other, stopFrom: 'bean' });
    const own = putAside();
    const kept = { ...own, entry: { ...own.entry, machine } };

    expect(takeUp(kept, kitchen(), { atMachine }).entry.machine).toBe(machine);
    expect(atMachine).not.toHaveBeenCalled();

    const { entry } = takeUp(
      kept,
      kitchen({ beans: [bean('brazil'), bean('kenya', true)] }),
      { atMachine },
    );
    expect(pick(entry, ['machine', 'stopFrom'])).toEqual({
      machine: other,
      stopFrom: 'bean',
    });
    const [before, draft] = atMachine.calls.mostRecent().args as [
      BrewEntry,
      BrewEntry['draft'],
    ];
    expect([before.draft.values.bean, draft.values.bean]).toEqual([
      'kenya',
      'brazil',
    ]);
  });
});
