import type { IBrew } from '../../../interfaces/brew/iBrew';
import type { DraftValues } from '../brew-draft';
import {
  changeBean,
  changePreparation,
  changeSource,
  enterValue,
  type PreparationSources,
} from '../brew-draft-change-rules';
import type { BrewEntry } from '../brew-entry';
import type { BrewWay } from '../brew-entry-open-rules';
import { brewOf } from '../brew-entry-save-rules';
import { filledFrom } from '../brew-entry-source-rules';
import { BREW_ORDER_FIELDS } from '../brew-field-order-rules';
import { prefillIndex } from '../brew-prefill-index';
import {
  brewAt,
  espresso,
  kitchen,
  mill,
  NEW,
  open,
  settings,
  v60,
} from './kitchen-to-brew-in';

const ESPRESSO = {
  bean: 'kenya',
  mill: 'niche',
  method_of_preparation: 'espresso',
  grind_weight: 18,
};
const V60 = { ...ESPRESSO, method_of_preparation: 'v60', grind_weight: 16 };
type Brews = readonly Record<string, unknown>[];

const openWith = (brews: Brews, way: BrewWay = NEW): BrewEntry =>
  open(way, kitchen({ brews })).entry;
const wishOf = ({ draft }: BrewEntry) => [
  draft.values.target_weight,
  draft.values.target_ratio,
];

/** The target of a brew and its reminders go from one brew to the next. */
describe('what somebody wants of a brew', () => {
  describe('as the target of a new one', () => {
    it('is that of the last brew with one, also where a later brew has none', () => {
      const entry = openWith([
        brewAt(10, { ...ESPRESSO, target_weight: 36, grind_size: '13' }),
        brewAt(20, { ...ESPRESSO, grind_size: '14' }),
      ]);

      expect(wishOf(entry)).toEqual([36, 0]);
      expect(entry.draft.values.grind_size).toBe('14');
      expect(entry.draft.origins.target_weight).toEqual({
        kind: 'prefilled',
        rule: 'last-with-target',
        brew: 'at 10',
        at: 10,
      });
      // The line below the title names the brew that all the rest is from.
      expect(filledFrom(entry.draft)?.brew).toBe('at 20');
    });

    it('is that of the same bean before any other, and never of another method', () => {
      const brazil = { ...ESPRESSO, bean: 'brazil' };
      const ofKenya = brewAt(10, { ...ESPRESSO, target_weight: 36 });
      const ofBrazil = brewAt(20, { ...brazil, target_weight: 42 });
      const ofV60 = brewAt(25, { ...V60, target_weight: 250 });
      const last = brewAt(30, ESPRESSO);

      expect(wishOf(openWith([ofKenya, ofBrazil, ofV60, last]))[0]).toBe(36);
      expect(wishOf(openWith([ofBrazil, ofV60, last]))[0]).toBe(42);
      expect(wishOf(openWith([ofV60, last]))[0]).toBe(0);
    });

    it('is never what was measured, which a filter with one begins without', () => {
      const brews = [
        brewAt(10, { ...V60, target_weight: 250, brew_quantity: 256 }),
      ];
      const entry = openWith(brews);

      expect(wishOf(entry)).toEqual([250, 0]);
      expect(entry.draft.values.brew_quantity).toBe(0);
      const without = openWith([brewAt(10, { ...V60, brew_quantity: 256 })]);
      expect(without.draft.values.brew_quantity).toBe(256);
      expect(wishOf(without)[0]).toBe(0);
    });

    it('is none of a brew that is repeated without one', () => {
      const brews = [
        brewAt(10, ESPRESSO),
        brewAt(20, { ...ESPRESSO, target_weight: 36 }),
      ];

      expect(wishOf(openWith(brews, { by: 'repeat', brew: brews[0] }))[0]).toBe(
        0,
      );
    });

    it('is read where it was stored as a text, and is none below zero', () => {
      const stored = (target_weight: unknown) => [
        brewAt(10, { ...ESPRESSO, target_weight } as Partial<DraftValues>),
      ];

      expect(wishOf(openWith(stored('36')))[0]).toBe(36);
      for (const none of [-5, null, 'x', Number.NaN]) {
        expect(wishOf(openWith(stored(none)))[0]).toBe(0);
        const [brew] = stored(none);
        const repeated = openWith([brew], { by: 'repeat', brew });
        expect(wishOf(repeated)[0]).toBe(0);
      }
      const [brew] = [
        brewAt(10, { ...ESPRESSO, target_weight: 250, target_ratio: -2 }),
      ];
      expect(wishOf(openWith([brew]))).toEqual([250, 0]);
    });

    it('is none where nothing is filled in', () => {
      const entry = open(
        NEW,
        kitchen({
          settings: settings(false),
          brews: [brewAt(10, { ...ESPRESSO, target_weight: 36 })],
        }),
      ).entry;

      expect(wishOf(entry)[0]).toBe(0);
    });
  });

  describe('as another bean or method is chosen', () => {
    const brews = [
      brewAt(5, { ...V60, target_weight: 250, brew_quantity: 256 }),
      brewAt(10, { ...ESPRESSO, bean: 'brazil', target_weight: 42 }),
      brewAt(20, { ...ESPRESSO, target_weight: 36 }),
    ];
    const sources: PreparationSources = {
      index: () => prefillIndex(brews),
      openMill: () => mill('niche'),
      shows: () => true,
      fills: () => true,
      milliseconds: true,
    };

    it('follows that, and leaves the water of the filter empty', () => {
      const { draft } = openWith(brews);
      const brazil = changeBean(draft, { bean: 'brazil' }, sources);
      const filter = changePreparation(draft, 'v60', sources);

      expect(draft.values.target_weight).toBe(36);
      expect(brazil.values.target_weight).toBe(42);
      expect(filter.values.target_weight).toBe(250);
      expect(filter.values.brew_quantity).toBe(0);
    });

    describe('never stands beside the water of an earlier filter', () => {
      const A = brewAt(10, { ...V60, target_weight: 250, brew_quantity: 256 });
      const B = brewAt(20, { ...V60, brew_quantity: 300 });
      const stored = [
        A,
        B,
        brewAt(5, {
          ...V60,
          bean: 'brazil',
          target_weight: 240,
          brew_quantity: 244,
        }),
      ];
      const all = { ...sources, index: () => prefillIndex(stored), tools: [] };
      const both = ({ values }: BrewEntry['draft']) => [
        values.target_weight,
        values.brew_quantity,
      ];
      const cleared = (draft: BrewEntry['draft']) =>
        enterValue(draft, 'target_weight', 'emptied', 'own');

      it('as another brew is chosen to take the values from', () => {
        const { draft } = openWith(stored);
        expect(both(draft)).toEqual([250, 0]);

        const likeB = changeSource(draft, B, all);
        expect(both(likeB)).toEqual([0, 300]);
        expect(both(changeSource(likeB, A, all))).toEqual([250, 0]);
        // Somebody wants no target, so the water is what the brew leads to.
        expect(both(changeSource(cleared(draft), A, all))).toEqual([0, 256]);
      });

      it('as another bean is chosen after that', () => {
        const likeB = changeSource(openWith(stored).draft, B, all);

        expect(both(changeBean(likeB, { bean: 'brazil' }, all))).toEqual([
          240, 0,
        ]);
      });

      it('but comes with another method that has no target in the end', () => {
        const shot = brewAt(30, { ...ESPRESSO, target_weight: 36 });
        const toV60 = (
          brewsThen: Brews,
          changes: Partial<PreparationSources> = {},
          from = (draft: BrewEntry['draft']) => draft,
        ) =>
          both(
            changePreparation(from(openWith(brewsThen).draft), 'v60', {
              ...all,
              index: () => prefillIndex(brewsThen),
              ...changes,
            }),
          );

        expect(toV60([B, shot])).toEqual([0, 300]);
        // The fields of that method have none.
        const shows = (field: string) => field !== 'target_weight';
        expect(toV60([A, B, shot], { shows })).toEqual([0, 300]);
        expect(toV60([A, B, shot], {}, cleared)).toEqual([0, 300]);
        expect(toV60([A, B, shot])).toEqual([250, 0]);
      });
    });

    it('stays where somebody has typed it, and is suggested', () => {
      const { draft } = openWith(brews);
      const typed = enterValue(
        draft,
        'target_weight',
        { target_weight: 40 },
        'own',
      );
      const next = changeBean(typed, { bean: 'brazil' }, sources);

      expect(next.values.target_weight).toBe(40);
      const kept = next.change.fields.find(
        ({ field }) => field === 'target_weight',
      );
      expect(kept?.suggestion?.values.target_weight).toBe(42);
    });
  });

  describe('as it is stored', () => {
    const storedOf = (entry: BrewEntry) =>
      brewOf(entry, undefined, BREW_ORDER_FIELDS) as Partial<IBrew>;

    it('is the same again in the brew that repeats it, also as a ratio', () => {
      const ratio = 36 / 19;
      const wished = { target_weight: 36, target_ratio: ratio };
      const first = brewAt(10, { ...ESPRESSO, grind_weight: 19, ...wished });
      const again = storedOf(openWith([first], { by: 'repeat', brew: first }));

      expect(again).toEqual(jasmine.objectContaining(wished));
    });

    it('is beside what was measured of a filter', () => {
      const edited = brewAt(10, {
        ...V60,
        target_weight: 250,
        brew_quantity: 256,
      }) as unknown as IBrew;
      const { entry, measured } = open({ by: 'edit', brew: edited });
      const { target_weight, brew_quantity } = brewOf(
        entry,
        { measured },
        BREW_ORDER_FIELDS,
      );

      expect([target_weight, brew_quantity]).toEqual([250, 256]);
    });

    it('is not there at all without one', () => {
      const stored = storedOf(openWith([brewAt(10, ESPRESSO)]));

      expect(Object.keys(stored)).not.toContain('target_weight');
      expect(Object.keys(stored)).not.toContain('target_ratio');
      expect(Object.keys(stored)).not.toContain('reminders');
    });
  });

  describe('as its reminders', () => {
    const OFF = {
      target: { on: false, before: 3, sound: true, vibration: false },
      own: [],
    };
    const withReminders = (at: number, fields: object, reminders: unknown) => ({
      ...brewAt(at, fields),
      reminders,
    });

    it('are those of the last brew that has some, also where all of them are off', () => {
      const brews = [
        withReminders(10, ESPRESSO, OFF),
        brewAt(20, ESPRESSO),
        withReminders(25, V60, {
          ...OFF,
          target: { ...OFF.target, before: 9 },
        }),
        brewAt(30, ESPRESSO),
      ];
      const entry = openWith(brews);

      expect(entry.reminders).toEqual(OFF);
      expect(
        (brewOf(entry, undefined, BREW_ORDER_FIELDS) as IBrew).reminders,
      ).toEqual(OFF);
    });

    it('are those of the bean that the brew was begun at', () => {
      const before = (grams: number) => ({
        ...OFF,
        target: { ...OFF.target, before: grams },
      });
      const brews = [
        withReminders(10, ESPRESSO, before(3)),
        withReminders(20, { ...ESPRESSO, bean: 'brazil' }, before(7)),
      ];
      const entry = openWith(brews, { by: 'bean', bean: 'kenya' });

      expect(entry.reminders).toEqual(before(3));
    });

    it('are those of the brew that is repeated, or none', () => {
      const brews = [brewAt(10, ESPRESSO), withReminders(20, ESPRESSO, OFF)];
      const repeated = brews.map(
        (brew) => openWith(brews, { by: 'repeat', brew }).reminders,
      );

      expect(repeated).toEqual([undefined, OFF]);
    });

    it('stay to the last bit in a stored brew that is edited, also what a later version has put there', () => {
      const later = {
        target: { on: true, before: 99, colour: 'red' },
        own: [{ id: 'x', when: { at: 'moon' } }, 7],
      };
      const brew = withReminders(10, ESPRESSO, later) as unknown as IBrew;
      const { draft, ...entry } = openWith([], { by: 'edit', brew });
      const edited = {
        ...entry,
        draft: enterValue(draft, 'note', { note: 'sweet' }, 'own'),
      };
      const stored = brewOf(edited, undefined, BREW_ORDER_FIELDS);

      expect(stored.note).toBe('sweet');
      expect(stored.reminders as object).toEqual(later);
    });
  });

  it('is never what a shot has taught of the lag, which a repeated brew has not', () => {
    const brew = {
      ...brewAt(10, ESPRESSO),
      preparationDeviceBrew: {
        type: 'SANREMO_YOU',
        params: { selectedMode: 'x', lag: { brew: 'at 10', used: 0.9 } },
      },
    };
    const entry = open(
      { by: 'repeat', brew },
      kitchen({ brews: [brew], methods: [espresso(), v60()] }),
    ).entry;

    expect(JSON.stringify(entry.machine ?? {})).not.toContain('lag');
  });
});
