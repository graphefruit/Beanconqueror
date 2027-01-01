import { pick } from 'lodash';

import { BrewFlow } from '../../../classes/brew/brewFlow';
import { BREW_QUANTITY_TYPES_ENUM } from '../../../enums/brews/brewQuantityTypes';
import { REFERENCE_GRAPH_TYPE } from '../../../enums/brews/referenceGraphType';
import { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import type { IBrew } from '../../../interfaces/brew/iBrew';
import type { IMillBurr } from '../../../interfaces/mill/iMill';
import { DRAFT_FIELDS, DraftField, DraftValues } from '../brew-draft';
import type { BrewEntry, LeftOut } from '../brew-entry';
import { BrewWay, OpenedEntry, OpenSources } from '../brew-entry-open-rules';
import { isBegun, shownValues } from '../brew-entry-rules';
import {
  bean,
  brewAt,
  BREWS,
  espresso,
  Kitchen,
  kitchen,
  list,
  mill,
  NEW,
  open,
  repeats,
  settings,
  tool,
  v60,
  written,
} from './kitchen-to-brew-in';
import { correctedTo, PlayedBrew } from './played-brew';

const ML = 'ML' as BREW_QUANTITY_TYPES_ENUM;

function isUntouched({ entry, opened, measured = {} }: OpenedEntry): boolean {
  return !isBegun(entry, opened, { measured });
}

describe('what a brew begins with', () => {
  /** Where prefilling is on, by the main switch of the settings or at single methods. */
  const PREFILLS = {
    'for everything': kitchen(),
    'at the V60 alone': kitchen({
      settings: settings(false),
      methods: [espresso(), v60({ prefills: true })],
    }),
    'at the espresso alone': kitchen({
      settings: settings(false),
      methods: [espresso({ prefills: true }), v60()],
    }),
    'at both methods': kitchen({
      settings: settings(false),
      methods: [espresso({ prefills: true }), v60({ prefills: true })],
    }),
    nowhere: kitchen({ settings: settings(false) }),
  };
  const curve = new BrewFlow();
  const WAYS = {
    '"+"': NEW,
    '"Brew" at the V60': { by: 'method', method: 'v60' },
    '"Brew" at the espresso': { by: 'method', method: 'espresso' },
    '"Brew" at Brazil': { by: 'bean', bean: 'brazil' },
    '"Brew" at Kenya': { by: 'bean', bean: 'kenya' },
    'a tag of Brazil that asks for the method, the V60': {
      by: 'method',
      method: 'v60',
      bean: 'brazil',
    },
    'a tag of Brazil that asks for the method, the espresso': {
      by: 'method',
      method: 'espresso',
      bean: 'brazil',
    },
    '"Repeat" of the first espresso': { by: 'repeat', brew: BREWS[0] },
    'a shared shot': { by: 'new', curve },
  } as const satisfies Record<string, BrewWay>;

  const LAST = 'kenya, v60, comandante: 26, 16 g, 96 °C, 260 g of water';
  const LAST_ESPRESSO = 'kenya, espresso, niche: 14, 18 g, 93 °C';
  // The grind size of the bean, and the recipe of the last brew.
  const BRAZIL_LIKE_LAST =
    'brazil, v60, comandante: 24, 16 g, 96 °C, 260 g of water';
  const BRAZIL_LIKE_LAST_ESPRESSO = 'brazil, espresso, niche: 13, 18 g, 93 °C';
  const FIRST = 'brazil, espresso, comandante: nothing';
  const FIRST_V60 = 'brazil, v60, comandante: nothing';
  const REPEATED = 'brazil, espresso, niche: 13, 17 g, 92 °C';

  const EXPECTED: Record<
    keyof typeof PREFILLS,
    Record<keyof typeof WAYS, string>
  > = {
    'for everything': {
      '"+"': LAST,
      '"Brew" at the V60': LAST,
      '"Brew" at the espresso': LAST_ESPRESSO,
      '"Brew" at Brazil': BRAZIL_LIKE_LAST,
      '"Brew" at Kenya': LAST,
      'a tag of Brazil that asks for the method, the V60': BRAZIL_LIKE_LAST,
      'a tag of Brazil that asks for the method, the espresso':
        BRAZIL_LIKE_LAST_ESPRESSO,
      '"Repeat" of the first espresso': REPEATED,
      'a shared shot': LAST,
    },
    'at the V60 alone': {
      '"+"': LAST,
      '"Brew" at the V60': LAST,
      '"Brew" at the espresso': FIRST,
      '"Brew" at Brazil': BRAZIL_LIKE_LAST,
      '"Brew" at Kenya': LAST,
      'a tag of Brazil that asks for the method, the V60': BRAZIL_LIKE_LAST,
      'a tag of Brazil that asks for the method, the espresso': FIRST,
      '"Repeat" of the first espresso': REPEATED,
      'a shared shot': LAST,
    },
    // The V60 of the last brew is not prefilled, but the method that stands first.
    'at the espresso alone': {
      '"+"': LAST_ESPRESSO,
      '"Brew" at the V60': FIRST_V60,
      '"Brew" at the espresso': LAST_ESPRESSO,
      '"Brew" at Brazil': BRAZIL_LIKE_LAST_ESPRESSO,
      '"Brew" at Kenya': LAST_ESPRESSO,
      'a tag of Brazil that asks for the method, the V60': FIRST_V60,
      'a tag of Brazil that asks for the method, the espresso':
        BRAZIL_LIKE_LAST_ESPRESSO,
      '"Repeat" of the first espresso': REPEATED,
      'a shared shot': LAST_ESPRESSO,
    },
    'at both methods': {
      '"+"': LAST,
      '"Brew" at the V60': LAST,
      '"Brew" at the espresso': LAST_ESPRESSO,
      '"Brew" at Brazil': BRAZIL_LIKE_LAST,
      '"Brew" at Kenya': LAST,
      'a tag of Brazil that asks for the method, the V60': BRAZIL_LIKE_LAST,
      'a tag of Brazil that asks for the method, the espresso':
        BRAZIL_LIKE_LAST_ESPRESSO,
      '"Repeat" of the first espresso': REPEATED,
      'a shared shot': LAST,
    },
    // Bean, method and grinder are chosen all the same, as nothing goes without them.
    nowhere: {
      '"+"': FIRST,
      '"Brew" at the V60': FIRST_V60,
      '"Brew" at the espresso': FIRST,
      '"Brew" at Brazil': FIRST,
      '"Brew" at Kenya': 'kenya, espresso, comandante: nothing',
      'a tag of Brazil that asks for the method, the V60': FIRST_V60,
      'a tag of Brazil that asks for the method, the espresso': FIRST,
      '"Repeat" of the first espresso': REPEATED,
      'a shared shot': FIRST,
    },
  };

  for (const prefills of Object.keys(PREFILLS) as (keyof typeof PREFILLS)[]) {
    describe(`with prefilling on ${prefills}`, () => {
      for (const way of Object.keys(WAYS) as (keyof typeof WAYS)[]) {
        const expected = EXPECTED[prefills][way];

        it(`from ${way}: ${expected}`, () => {
          const opened = open(WAYS[way], PREFILLS[prefills]);
          const { uuid, draft, changed, leftOut } = opened.entry;

          expect(written(opened.entry)).toBe(expected);
          expect(uuid).toBe('new brew');
          expect(draft.entry).toBe(
            WAYS[way].by === 'repeat' ? 'repeat' : 'new',
          );
          // Nothing shows as changed or as entered, and nothing is lost when it closes.
          expect([draft.change, changed]).toEqual([undefined, undefined]);
          expect(
            Object.values(draft.origins).map(({ kind }) => kind),
          ).not.toContain('own');
          expect(leftOut).toEqual([]);
          expect(isUntouched(opened)).toBeTrue();
        });
      }
    });
  }

  it('is of a shared shot its curve, which the brew is drawn against', () => {
    expect(open({ by: 'new', curve }).entry.reference).toEqual({
      kind: 'imported',
      flow: curve,
    });
    expect(open(NEW).entry.reference).toBeUndefined();
  });

  it('tells the brew that it starts from, as its machine goes on from there, too', () => {
    const [firstEspresso, , espressoOfKenya, last] = BREWS;

    expect(open(NEW).from).toBe(last);
    expect(open({ by: 'bean', bean: 'brazil' }).from).toBe(last);
    expect(open({ by: 'method', method: 'espresso' }).from).toBe(
      espressoOfKenya,
    );
    expect(open({ by: 'repeat', brew: firstEspresso }).from).toBe(
      firstEspresso,
    );
    expect(open(NEW, PREFILLS.nowhere).from).toBeUndefined();
  });

  it('names for each value the brew that it comes from', () => {
    const { origins } = open({ by: 'bean', bean: 'brazil' }).entry.draft;

    expect(origins.grind_weight).toEqual({
      kind: 'prefilled',
      rule: 'last-brew',
      brew: 'at 40',
      at: 40,
    });
    expect(origins.grind_size).toEqual({
      kind: 'prefilled',
      rule: 'group-mill-preparation',
      brew: 'at 20',
      at: 20,
    });
    expect(origins.bean_type).toBeUndefined();
  });

  it('is begun as soon as somebody enters something, or attaches a photo', () => {
    const { entry, opened } = open({ by: 'bean', bean: 'brazil' });
    const typed = new PlayedBrew(entry).types('grind_weight', {
      grind_weight: 19,
    });
    expect(typed.isBegunSince(opened)).toBeTrue();

    entry.photos.attachments.push('photo.jpg');
    expect(isBegun(entry, opened, { measured: {} })).toBeTrue();
  });

  it('is nothing but the first choice before the first brew', () => {
    expect(written(open(NEW, kitchen({ brews: [] })).entry)).toBe(FIRST);
  });

  it('is empty without any bean, method and grinder', () => {
    const none = kitchen({ beans: [], methods: [], mills: [] });

    for (const way of [NEW, { by: 'repeat', brew: BREWS[0] }] as BrewWay[]) {
      expect(written(open(way, none).entry)).toBe(', , : nothing');
    }
  });

  describe('of the lists', () => {
    const nothing = { settings: settings(false) };

    it('is the first open entry of each', () => {
      const stored = kitchen({
        ...nothing,
        beans: [bean('brazil', true), bean('kenya'), bean('java')],
        methods: [espresso({ finished: true }), v60()],
        mills: [mill('niche'), mill('comandante', { finished: true })],
      });

      expect(written(open(NEW, stored).entry)).toBe(
        'java, v60, niche: nothing',
      );
    });

    it('is the bean that their list shows first, and a frozen one where that is empty', () => {
      const beans = [bean('kenya'), bean('brazil'), bean('java')];
      const first = (listed: OpenSources['asListed']) =>
        open(NEW, kitchen({ ...nothing, beans }), { asListed: listed }).entry
          .draft.values.bean;

      expect(first((open) => [...open].reverse())).toBe('kenya');
      expect(first(() => [])).toBe('brazil');
    });

    it('is a grinder with the burrs that are in it', () => {
      const burrs = ['niche', 'ssp'].map((uuid, at) => ({
        name: uuid,
        archived: false,
        config: { uuid, unix_timestamp: at + 1 },
        installed_at: at,
      }));
      const burrOf = (changes: Partial<Kitchen>) =>
        open(NEW, kitchen({ mills: [mill('niche', { burrs })], ...changes }))
          .entry.draft.values.mill_burr;

      expect(burrOf({ brews: [] })).toBe('ssp');
      // Also after a brew on those that it came with.
      expect(burrOf(nothing)).toBe('ssp');
    });

    it('is the method that was used last, unless its list is sorted in another way', () => {
      const used = (at: number) => ({
        brews: 1,
        grindWeight: 0,
        quantity: 0,
        beans: new Set(),
        lastBrew: { config: { unix_timestamp: at } },
      });
      const usage = new Map([
        ['espresso', used(30)],
        ['v60', used(40)],
      ]);
      const first = (stored: Kitchen) =>
        open(NEW, stored, { methodUsage: () => usage }).entry.draft.values
          .method_of_preparation;

      expect(first(kitchen(nothing))).toBe('espresso');
      expect(
        first(
          kitchen({
            settings: settings(false, { preparation_sort: undefined }),
          }),
        ),
      ).toBe('v60');
    });
  });
});

describe('what a new brew takes over', () => {
  /** All that an earlier brew can have, also what its form has never shown. */
  const FULL: Partial<DraftValues> = {
    bean: 'kenya',
    method_of_preparation: 'espresso',
    mill: 'niche',
    grind_size: '14',
    grind_weight: 18,
    mill_speed: 900,
    mill_feed: 60,
    mill_timer: 12,
    mill_timer_milliseconds: 340,
    bean_weight_in: 18.4,
    pressure_profile: '9 bar',
    brew_temperature: 93,
    brew_temperature_time: 40,
    brew_time: 28,
    brew_time_milliseconds: 500,
    brew_quantity: 250,
    brew_quantity_type: ML,
    target_weight: 250,
    coffee_type: 'Ristretto',
    coffee_concentration: 'strong',
    coffee_first_drip_time: 6,
    coffee_blooming_time: 30,
    brew_beverage_quantity: 36,
    method_of_preparation_tools: ['tamper', 'sieve', 'gone'],
    water: 'soft',
    vessel: 'cup',
    tds: 9.5,
    rating: 4,
    note: 'sweet',
  };
  const tools = [tool('tamper'), tool('sieve', true)];
  const vesselOf = (method: string) => (method === 'espresso' ? 'mug' : '');
  const LIKE = [
    ['new', NEW],
    ['repeated', { by: 'repeat', brew: brewAt(50, FULL) }],
  ] as const;

  /** What comes along of `brew`, by its field. */
  function taken(way: BrewWay, brew: Partial<DraftValues>, stored = kitchen()) {
    const { origins, values } = open(
      way.by === 'repeat' ? { by: 'repeat', brew: brewAt(50, brew) } : way,
      { ...stored, brews: [brewAt(50, brew)] },
      { vesselOf },
    ).entry.draft;
    return { fields: DRAFT_FIELDS.filter((field) => origins[field]), values };
  }

  const but = (...fields: DraftField[]) =>
    DRAFT_FIELDS.filter((field) => !fields.includes(field));

  for (const [kind, way] of LIKE) {
    it(`is all of an espresso but the water, which its form does not show, in a ${kind} one`, () => {
      const stored = kitchen({ methods: [espresso({ tools }), v60()] });
      const { fields, values } = taken(way, FULL, stored);

      expect(fields).toEqual(but('brew_quantity'));
      expect(values.brew_quantity).toBe(0);
      expect(values.method_of_preparation_tools).toEqual(['tamper']);
      // A new brew has the vessel that was used last with the method.
      expect(values.vessel).toBe(kind === 'new' ? 'mug' : 'cup');
      expect([values.brew_time, values.brew_time_milliseconds]).toEqual([
        28, 500,
      ]);
    });

    it(`is no first drip of a filter, unless it has fields of its own, in a ${kind} one`, () => {
      const filter = {
        ...FULL,
        method_of_preparation: 'v60',
        target_weight: 0,
      };
      const ofV60 = (own: boolean) =>
        taken(
          way,
          filter,
          kitchen({
            methods: [espresso(), v60({ tools, use_custom_parameters: own })],
          }),
        ).fields;

      expect(ofV60(true)).toContain('coffee_first_drip_time');
      expect(ofV60(false)).not.toContain('coffee_first_drip_time');
      expect(ofV60(false)).toContain('brew_quantity');
    });

    it(`is no speed, feed or timer of a grinder that has none, in a ${kind} one`, () => {
      const plain = mill('niche', {
        has_timer: false,
        has_adjustable_speed: false,
        has_adjustable_feed: undefined,
      });
      const { fields } = taken(way, FULL, kitchen({ mills: [plain] }));

      expect(fields).not.toContain('mill_speed');
      expect(fields).not.toContain('mill_feed');
      expect(fields).not.toContain('mill_timer');
      expect(fields).toContain('grind_size');
    });
  }

  it('is what is switched on for it, in general or at a method with fields of its own', () => {
    const general = settings(true, {
      default_last_coffee_parameters: list(['grind_size', 'brew_time']),
      repeat_coffee_parameters: repeats(['note', 'mill']),
    });
    const own = espresso({
      prefills: true,
      use_custom_parameters: true,
      default_last_coffee_parameters: list(['bean_type', 'tds']),
      repeat_coffee_parameters: repeats(['rating'], true),
    });
    const fieldsOf = (way: BrewWay, methods = kitchen().methods) =>
      taken(way, FULL, kitchen({ settings: general, methods })).fields;
    const [, [, repeat]] = LIKE;

    // The first grinder is another one, on which the grind size means nothing.
    expect(fieldsOf(NEW)).toEqual(['brew_time']);
    expect(fieldsOf(repeat)).toEqual(['method_of_preparation', 'mill', 'note']);
    expect(fieldsOf({ by: 'method', method: 'espresso' }, [own])).toEqual([
      'bean_type',
      'tds',
    ]);
    expect(fieldsOf(repeat, [own])).toEqual([
      'method_of_preparation',
      'rating',
    ]);
  });

  it('is a time without its milliseconds where the app shows none', () => {
    const seconds = settings(true, { brew_milliseconds: false });
    const { values } = taken(NEW, FULL, kitchen({ settings: seconds }));

    expect([values.brew_time, values.brew_time_milliseconds]).toEqual([28, 0]);
  });

  it('is what an older version has stored, as the form can show it', () => {
    const { values, fields } = taken(NEW, {
      bean: 'kenya',
      method_of_preparation: 'espresso',
      mill: 'niche',
      grind_size: 14 as unknown as string,
      note: null,
    });

    expect(values.grind_size).toBe('14');
    expect(values.note).toBe('');
    expect(fields).toEqual([
      'bean_type',
      'method_of_preparation',
      'mill',
      'grind_size',
      'vessel',
    ]);
  });
});

describe('what a brew has to begin without', () => {
  const blend = (...beans: string[]) => ({
    bean: beans[0],
    method_of_preparation: 'v60',
    mill: 'comandante',
    grind_size: '26',
    grind_weight: beans.length * 6,
    bean_parts: beans.map((uuid) => ({ bean: uuid, grind_weight: 6 })),
  });
  /** The beans of the brew before, of which these are archived; Java stands first. */
  function after(
    beans: readonly string[],
    archived: readonly string[],
    way: 'new' | 'repeat' = 'new',
    changes: Partial<Kitchen> = {},
  ): BrewEntry {
    const brew = brewAt(50, blend(...beans));
    const stored = kitchen({
      beans: ['java', 'kenya', 'kiambu', 'guji'].map((uuid) =>
        bean(uuid, archived.includes(uuid)),
      ),
      brews: [brew],
      ...changes,
    });
    return open(way === 'new' ? NEW : { by: 'repeat', brew }, stored).entry;
  }
  const said = ({ leftOut }: BrewEntry) =>
    leftOut.map(({ name, gone = 'open' }) => `${name} ${gone}`);

  for (const way of ['new', 'repeat'] as const) {
    describe(`in a ${way === 'new' ? 'new' : 'repeated'} brew`, () => {
      it('is nothing of a blend whose beans are all open', () => {
        const entry = after(['kenya', 'kiambu'], [], way);

        expect(written(entry)).toBe(
          'kenya 6 g + kiambu 6 g, v60, comandante: 26, 12 g',
        );
        expect(entry.leftOut).toEqual([]);
      });

      it('is the archived bean of two, and the other one has the whole dose', () => {
        for (const [archived, left] of [
          ['kiambu', 'kenya'],
          ['kenya', 'kiambu'],
        ]) {
          const entry = after(['kenya', 'kiambu'], [archived], way);

          expect(written(entry)).toBe(`${left}, v60, comandante: 26, 12 g`);
          expect(entry.leftOut).toEqual([
            { of: 'bean_type', name: archived, gone: 'archived' },
          ]);
        }
      });

      it('is with one of three also the open one that does not come alone', () => {
        const beans = ['kenya', 'kiambu', 'guji'];
        const entry = after(beans, ['kiambu'], way);

        expect(written(entry)).toBe('kenya, v60, comandante: 26, 18 g');
        expect(said(entry)).toEqual(['kiambu archived', 'guji open']);
        expect(said(after(beans, ['kenya', 'kiambu'], way))).toEqual([
          'kenya archived',
          'kiambu archived',
        ]);
      });

      it('are all beans where none is open any more, and the first of the list takes their place', () => {
        const beans = ['kenya', 'kiambu'];
        const entry = after(beans, beans, way);

        expect(written(entry)).toBe('guji, v60, comandante: 26, 12 g');
        expect(said(entry)).toEqual(['kenya archived', 'kiambu archived']);
      });

      it('is a bean that was deleted, whose name nobody knows any more', () => {
        const deleted: LeftOut = { of: 'bean_type', name: '', gone: 'deleted' };

        // Deleting it has left an empty place, or in an older version its uuid.
        expect(after(['kenya', ''], [], way).leftOut).toEqual([deleted]);
        expect(after(['kenya', 'lost'], [], way).leftOut).toEqual([deleted]);
      });

      it('is an archived method and grinder', () => {
        const methods = [espresso(), v60({ finished: true })];
        const mills = [mill('comandante', { finished: true }), mill('niche')];
        const entry = after(['kenya'], [], way, { methods, mills });

        expect(written(entry)).toBe('kenya, espresso, niche: 6 g');
        expect(entry.leftOut).toEqual([
          { of: 'method_of_preparation', name: 'v60', gone: 'archived' },
          { of: 'mill', name: 'comandante', gone: 'archived' },
        ]);
      });
    });
  }

  it('does not count what was not to come along', () => {
    const none = settings(true, { default_last_coffee_parameters: list([]) });
    const entry = after(['kenya'], ['kenya'], 'new', {
      settings: none,
      methods: [espresso(), v60({ finished: true })],
      mills: [mill('niche'), mill('comandante', { finished: true })],
    });

    expect(written(entry)).toBe('guji, espresso, niche: nothing');
    expect(entry.leftOut).toEqual([]);
  });

  it('does not count a bean beside the one that somebody brought', () => {
    const stored = kitchen({
      beans: [bean('kenya', true), bean('kiambu')],
      mills: [mill('niche'), mill('comandante', { finished: true })],
      brews: [brewAt(50, blend('kenya', 'kiambu'))],
    });

    expect(open({ by: 'bean', bean: 'kiambu' }, stored).entry.leftOut).toEqual([
      { of: 'mill', name: 'comandante', gone: 'archived' },
    ]);
  });

  it('is named by its burrs where only these are archived, also those that came with it', () => {
    const burrs = (archived: string): IMillBurr[] =>
      ['niche', 'ssp'].map((uuid) => ({
        config: { uuid, unix_timestamp: 1 },
        name: `${uuid} burrs`,
        archived: uuid === archived,
      }));
    const leftOutOf = (archived: string, mill_burr?: string) =>
      open(
        NEW,
        kitchen({
          mills: [mill('niche', { burrs: burrs(archived) })],
          brews: [brewAt(50, { ...blend('kenya'), mill: 'niche', mill_burr })],
        }),
      ).entry.leftOut;

    // A brew on the burrs of the grinder itself does not name them.
    expect(leftOutOf('niche')).toEqual([
      { of: 'mill', name: 'niche burrs', gone: 'archived' },
    ]);
    expect(leftOutOf('ssp', 'ssp')).toEqual([
      { of: 'mill', name: 'ssp burrs', gone: 'archived' },
    ]);
    expect(leftOutOf('ssp')).toEqual([]);
    expect(leftOutOf('niche', 'ssp')).toEqual([]);
  });

  it('is nothing of a brew that never had a bean or a grinder', () => {
    const brew = brewAt(50, { method_of_preparation: 'v60', grind_weight: 15 });

    expect(open(NEW, kitchen({ brews: [brew] })).entry.leftOut).toEqual([]);
  });
});

describe('a stored brew', () => {
  const STORED = {
    ...BREWS[2],
    config: { uuid: 'stored', unix_timestamp: 1_700_000_000 },
    brew_time: 28,
    brew_time_milliseconds: 500,
    coffee_first_drip_time: 6,
    brew_quantity: 40,
    brew_beverage_quantity: 36.4,
    tds: 9.1,
    note: 'sweet',
    attachments: ['one.jpg'],
    favourite: true,
    flow_profile: 'brews/stored.json',
  } as unknown as IBrew;
  const edit = (brew: object = STORED, changes: Partial<OpenSources> = {}) =>
    open({ by: 'edit', brew: brew as IBrew }, kitchen(), changes);

  it('has all that is stored, whatever is prefilled or shown', () => {
    for (const stored of [
      kitchen(),
      kitchen({ settings: settings(false), beans: [], methods: [], mills: [] }),
    ]) {
      const { entry, measured, from } = open(
        { by: 'edit', brew: STORED },
        stored,
      );
      const { values } = shownValues(entry, measured);

      expect(entry.uuid).toBe('stored');
      expect(entry.draft.entry).toBe('edit');
      expect(values).toEqual(
        jasmine.objectContaining({
          bean: 'kenya',
          method_of_preparation: 'espresso',
          mill: 'niche',
          grind_size: '14',
          grind_weight: 18,
          brew_time: 28,
          brew_time_milliseconds: 500,
          coffee_first_drip_time: 6,
          brew_quantity: 40,
          brew_beverage_quantity: 36.4,
          tds: 9.1,
          note: 'sweet',
        }),
      );
      expect([from, entry.leftOut]).toEqual([undefined, []]);
    }
  });

  it('gives its results to the brew session, so recording it anew can empty them', () => {
    const { entry, measured } = edit();

    expect(measured).toEqual({
      time: { seconds: 28, milliseconds: 500 },
      firstDrip: { seconds: 6, milliseconds: 0 },
      water: 40,
      beverage: 36.4,
    });
    expect(entry.draft.values.brew_beverage_quantity).toBe(0);
    expect(entry.corrected).toEqual({ tds: correctedTo({ tds: 9.1 }) });
  });

  it('has its time, its photos and a copy of itself, and is as it was until something changes', () => {
    const opened = edit();
    const { entry } = opened;

    expect(entry.at).toBe(1_700_000_000);
    expect(entry.photos).toEqual({
      config: { uuid: 'stored' },
      attachments: ['one.jpg'],
    });
    expect(entry.stored).toEqual(STORED);
    expect(entry.stored).not.toBe(STORED);
    expect(isUntouched(opened)).toBeTrue();

    entry.photos.attachments.push('two.jpg');
    expect(isUntouched(opened)).toBeFalse();
    expect(entry.stored.attachments).toEqual(['one.jpg']);
    expect(STORED.attachments).toEqual(['one.jpg']);
  });

  it('has what was chosen at its machine, with a weight that nothing takes along', () => {
    const { MOVE2, NONE } = PreparationDeviceType;
    const at = (type: PreparationDeviceType) => ({
      type,
      params: { stopAtWeight: 36 },
    });
    const made = (type: PreparationDeviceType) =>
      edit({ ...STORED, preparationDeviceBrew: at(type) }).entry;

    expect(made(MOVE2).machine).toEqual(at(MOVE2));
    expect(made(MOVE2).stopFrom).toBe('form');
    for (const entry of [made(NONE), edit().entry]) {
      expect('machine' in entry || 'stopFrom' in entry).toBeFalse();
    }
  });

  it('has the curve that it was drawn against, by its name where somebody finds it', () => {
    const referenceOf = (type: REFERENCE_GRAPH_TYPE, changes = {}) =>
      edit(
        { ...STORED, reference_flow_profile: { type, uuid: 'curve' } },
        changes,
      ).entry.reference;
    const { NONE, BREW, GRAPH, IMPORTED_GRAPH } = REFERENCE_GRAPH_TYPE;
    const found = {
      kind: 'brew',
      uuid: 'curve',
      name: 'Kenya',
      at: 5,
      seconds: 28,
      grams: 36,
    } as const;

    expect(referenceOf(NONE)).toBeUndefined();
    expect(edit().entry.reference).toBeUndefined();
    expect(referenceOf(IMPORTED_GRAPH)).toEqual({ kind: 'imported' });
    expect(referenceOf(BREW, { curveOf: () => found })).toBe(found);
    // One that was deleted stays in the brew.
    for (const [type, kind] of [
      [BREW, 'brew'],
      [GRAPH, 'graph'],
    ] as const) {
      expect(referenceOf(type)).toEqual({
        kind,
        uuid: 'curve',
        name: '',
        at: 0,
        seconds: 0,
        grams: 0,
      });
    }
  });

  it('is read as every reader sees its beans, also where an older version has changed one', () => {
    const parts = [
      { bean: 'kenya', grind_weight: 9 },
      { bean: 'brazil', grind_weight: 9 },
    ];
    const beansOf = (changes: object) =>
      pick(edit({ ...STORED, ...changes }).entry.draft.values, [
        'bean',
        'grind_weight',
        'bean_parts',
      ]);

    expect(beansOf({ bean_parts: parts, grind_weight: 20 })).toEqual({
      bean: 'kenya',
      grind_weight: 20,
      bean_parts: [
        { bean: 'kenya', grind_weight: 10 },
        { bean: 'brazil', grind_weight: 10 },
      ],
    });
    // A version without parts has chosen another bean.
    expect(beansOf({ bean: 'java', bean_parts: parts })).toEqual({
      bean: 'java',
      grind_weight: 18,
    });
  });

  it('opens where an older version has left something out or stored it in another way', () => {
    const { entry } = edit({
      config: { uuid: 'old', unix_timestamp: 1_700_000_000_000 },
      grind_size: 14,
      note: null,
      attachments: null,
    });

    expect(entry.at).toBe(1_700_000_000);
    expect(entry.draft.values.grind_size).toBe('14');
    expect(entry.photos.attachments).toEqual([]);
    expect(edit({ config: { uuid: 'timeless' } }).entry.at).toBeUndefined();
  });
});
