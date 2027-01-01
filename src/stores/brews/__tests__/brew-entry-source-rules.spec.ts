import moment from 'moment';

import de from '../../../assets/i18n/de.json';
import en from '../../../assets/i18n/en.json';
import { fileTranslator } from '../../../test-utils/translator';
import { chooseBean, choosePreparation } from '../brew-choice-rules';
import {
  BrewDraft,
  DRAFT_FIELDS,
  DraftValues,
  Origin,
  Origins,
} from '../brew-draft';
import { enterValue } from '../brew-draft-change-rules';
import type { BrewEntry, LeftOut } from '../brew-entry';
import { BrewWay } from '../brew-entry-open-rules';
import { isBegun } from '../brew-entry-rules';
import {
  beanOfGrind,
  filledFrom,
  sourceLine,
  SourceLine,
  SourceWords,
  whenSentence,
  whenText,
  withoutPrefilled,
} from '../brew-entry-source-rules';
import { undone, undoneChange, withChoice } from '../brew-entry-undo-rules';
import {
  bean,
  brewAt,
  BREWS,
  Kitchen,
  kitchen,
  list,
  NEW,
  open,
  settings,
  sourcesOf,
} from './kitchen-to-brew-in';
import { draftWith, entryWith, OWN, PlayedBrew } from './played-brew';

const NOW = moment('2026-12-24T09:41');
const at = (time: string) => moment(time).unix();
const IN_ALL = {
  formats: { date: 'DD.MM.', withYear: 'DD.MM.YYYY' },
  now: NOW,
};
const GERMAN: SourceWords = {
  ...IN_ALL,
  t: fileTranslator(de),
  language: 'de',
};
const ENGLISH: SourceWords = {
  ...IN_ALL,
  t: fileTranslator(en),
  language: 'en',
};

const openedBy = (way?: BrewWay, stored?: Kitchen) => open(way, stored).entry;

describe('the brew that the values of another one come from', () => {
  const source = (draft: BrewDraft) => filledFrom(draft)?.brew;

  it('is the one that it was opened with, whatever way led there', () => {
    expect(source(openedBy().draft)).toBe('at 40');
    expect(
      filledFrom(openedBy({ by: 'repeat', brew: BREWS[0] }).draft),
    ).toEqual(
      jasmine.objectContaining({ rule: 'repeated', brew: 'at 10', at: 10 }),
    );
  });

  it('is that of the recipe, also where the grind size comes from another one', () => {
    const { draft } = openedBy({ by: 'bean', bean: 'brazil' });

    expect(draft.origins.grind_size).toEqual(
      jasmine.objectContaining({ brew: 'at 20' }),
    );
    expect(source(draft)).toBe('at 40');
  });

  it('is the last one with another method once that is chosen', () => {
    const { draft } = openedBy();
    const other = choosePreparation(draft, 'espresso', sourcesOf(kitchen()));

    expect(source(other)).toBe('at 30');
  });

  it('is that of the grind size where nothing else was taken over', () => {
    const only = (...on: Parameters<typeof list>[0]) =>
      openedBy(
        NEW,
        kitchen({
          settings: settings(true, {
            default_last_coffee_parameters: list(on),
          }),
        }),
      ).draft;

    expect(source(only('mill', 'method_of_preparation', 'grind_size'))).toBe(
      'at 40',
    );
    // Bean, method and grinder are chosen in every brew, so they fill nothing in.
    expect(
      source(only('mill', 'method_of_preparation', 'bean_type')),
    ).toBeUndefined();
  });

  it('is none with prefilling off, or once every value is another one', () => {
    const off = kitchen({ settings: settings(false) });
    expect(source(openedBy(NEW, off).draft)).toBeUndefined();

    const typed: Partial<DraftValues>[] = [
      { grind_size: '20' },
      { grind_weight: 20 },
      { brew_temperature: 90 },
      { brew_quantity: 300 },
    ];
    const fields = [
      'grind_size',
      'grind_weight',
      'brew_temperature',
      'brew_quantity',
    ] as const;
    const all = fields.reduce(
      (draft, field, i) => enterValue(draft, field, typed[i], 'own'),
      openedBy().draft,
    );
    expect(source(all)).toBeUndefined();
  });

  it('is none of a vessel, which goes with the method and not with a brew', () => {
    const origins: Origins = {
      vessel: { kind: 'prefilled', rule: 'vessel-of-preparation' },
    };

    expect(filledFrom({ origins })).toBeUndefined();
  });
});

describe('the bean that a grind size comes from', () => {
  const brewOf = (uuid: string) =>
    BREWS.find((brew) => (brew.config as { uuid: string }).uuid === uuid);
  const otherOf = (draft: BrewDraft) => beanOfGrind(draft, brewOf);
  /** Prefilled like the last brew of all, but for its bean: Brazil stands first in the list. */
  const WITHOUT_BEAN = kitchen({
    settings: settings(true, {
      default_last_coffee_parameters: list(
        DRAFT_FIELDS.filter((field) => field !== 'bean_type'),
      ),
    }),
  });

  it('is that of the brew it was filled in from, where this one has another', () => {
    const { draft } = openedBy(NEW, WITHOUT_BEAN);

    expect([draft.values.bean, draft.values.grind_size]).toEqual([
      'brazil',
      '26',
    ]);
    expect(draft.origins.grind_size).toEqual(
      jasmine.objectContaining({ rule: 'last-brew' }),
    );
    expect(otherOf(draft)).toEqual({ bean: 'kenya', at: 40 });
  });

  it('is told whatever rule has found the brew, also of one that nothing follows any more', () => {
    const { draft } = openedBy();
    expect(otherOf(draft)).toBeUndefined();
    expect(otherOf(openedBy({ by: 'bean', bean: 'brazil' }).draft)).toBe(
      undefined,
    );
    const decaf = openedBy(
      { by: 'bean', bean: 'decaf' },
      kitchen({ beans: [bean('decaf'), bean('kenya')] }),
    );
    expect(otherOf(decaf.draft)?.bean).toBe('kenya');

    const begun = { ...draft, brewed: true };
    const corrected = chooseBean(
      begun,
      { bean: 'brazil' },
      sourcesOf(kitchen()),
    );
    expect(otherOf(corrected)?.bean).toBe('kenya');
  });

  it('is nothing to tell of one that somebody has set, or whose brew is gone', () => {
    const { draft } = openedBy(NEW, WITHOUT_BEAN);
    const typed = enterValue(draft, 'grind_size', { grind_size: '20' }, 'own');

    expect(otherOf(typed)).toBeUndefined();
    expect(otherOf(draftWith({ bean: 'kenya' }))).toBeUndefined();
    expect(beanOfGrind(draft, () => undefined)).toBeUndefined();
  });
});

describe('the day of an earlier brew', () => {
  it('has a time as long as that is of use, in the digits of values', () => {
    expect(whenSentence(at('2026-12-24T07:42'), GERMAN)).toEqual([
      'heute',
      ', ',
      { number: '07:42', unit: '' },
    ]);
    expect(whenSentence(at('2026-12-22T07:42'), GERMAN)).toBe('22.12.');
    expect(whenText(at('2026-12-23T15:20'), GERMAN)).toBe('gestern, 15:20');
  });
});

describe('the line below the title', () => {
  /** An entry whose dose comes from a brew of this time. */
  function filledAt(time: string, repeated = false): BrewEntry {
    const source: Origin = {
      kind: 'prefilled',
      rule: repeated ? 'repeated' : 'last-brew',
      brew: 'earlier',
      at: time ? at(time) : 0,
    };
    return entryWith({
      draft: draftWith({ grind_weight: 18 }, { grind_weight: source }),
    });
  }
  const line = (entry: BrewEntry, words = GERMAN, keptAt?: string) =>
    sourceLine(entry, words, keptAt && at(keptAt));

  const TIMES: readonly [string, string, string][] = [
    ['2026-12-24T07:42', 'heute, 07:42', 'today, 07:42'],
    ['2026-12-23T23:59', 'gestern, 23:59', 'yesterday, 23:59'],
    ['2026-12-23T00:00', 'gestern, 00:00', 'yesterday, 00:00'],
    ['2026-12-22T15:20', '22.12.', '22.12.'],
    ['2025-12-22T15:20', '22.12.2025', '22.12.2025'],
    // An imported brew can have no time.
    ['', 'eine frühere Brühung', 'an earlier brew'],
  ];

  for (const [time, german, english] of TIMES) {
    it(`says that a brew is filled in like "${german}"`, () => {
      expect(line(filledAt(time))).toEqual({
        text: `Ausgefüllt wie ${german}`,
        short: `wie ${german}`,
      });
      expect(line(filledAt(time), ENGLISH)).toEqual({
        text: `Filled in like ${english}`,
        short: `like ${english}`,
      });
    });
  }

  it('has its time in the digits of values where it stands in a sheet', () => {
    expect(whenSentence(at('2026-12-24T07:42'), GERMAN)).toEqual([
      'heute',
      ', ',
      { number: '07:42', unit: '' },
    ]);
    expect(whenSentence(at('2026-12-22T15:20'), GERMAN)).toBe('22.12.');
  });

  it('says the same of a brew that is repeated', () => {
    const time = '2026-12-23T15:20';

    expect(line(filledAt(time, true))).toEqual(line(filledAt(time)));
  });

  it('says when a brew was put aside, which counts more than where it began', () => {
    const entry = filledAt('2026-12-24T07:42');

    expect(line(entry, GERMAN, '2026-12-24T09:30')).toEqual({
      text: 'Entwurf von 09:30',
      short: 'Entwurf von 09:30',
    });
    expect(line(entry, ENGLISH, '2026-12-24T09:30').text).toBe(
      'Draft from 09:30',
    );
    expect(line(entry, GERMAN, '2026-12-23T21:15').text).toBe(
      'Entwurf von gestern, 21:15',
    );
  });

  it('is empty where nothing was filled in', () => {
    expect(line(entryWith())).toEqual({});
  });

  describe('names what the brew begins without', () => {
    const kiambu: LeftOut = {
      of: 'bean_type',
      name: 'Kiambu AA',
      gone: 'archived',
    };
    const guji: LeftOut = { of: 'bean_type', name: 'Guji', gone: 'archived' };
    const java: LeftOut = { of: 'bean_type', name: 'Java' };
    const deleted = (of: LeftOut['of']): LeftOut => ({
      of,
      name: '',
      gone: 'deleted',
    });

    const CASES: readonly [readonly LeftOut[], string, string][] = [
      [[kiambu], 'ohne Kiambu AA (archiviert)', 'without Kiambu AA (archived)'],
      [
        [kiambu, guji],
        'ohne Kiambu AA und Guji (archiviert)',
        'without Kiambu AA and Guji (archived)',
      ],
      // Java is open, but does not come without the others of its blend.
      [
        [kiambu, java],
        'ohne Kiambu AA (archiviert) und Java',
        'without Kiambu AA (archived) and Java',
      ],
      [
        [kiambu, guji, java],
        'ohne Kiambu AA (archiviert), Guji (archiviert) und Java',
        'without Kiambu AA (archived), Guji (archived), and Java',
      ],
      [
        [deleted('bean_type')],
        'ohne eine gelöschte Bohne',
        'without a deleted bean',
      ],
      [
        [deleted('bean_type'), java, deleted('bean_type')],
        'ohne gelöschte Bohnen und Java',
        'without deleted beans and Java',
      ],
      [
        [
          deleted('method_of_preparation'),
          { of: 'mill', name: 'Niche Zero', gone: 'archived' },
        ],
        'ohne eine gelöschte Zubereitung und Niche Zero (archiviert)',
        'without a deleted preparation and Niche Zero (archived)',
      ],
      [
        [deleted('mill')],
        'ohne eine gelöschte Mühle',
        'without a deleted grinder',
      ],
    ];

    for (const [leftOut, german, english] of CASES) {
      it(german, () => {
        const without = (words: SourceWords): SourceLine =>
          sourceLine({ ...filledAt('2026-12-24T07:42'), leftOut }, words);

        expect(without(GERMAN).without).toBe(german);
        expect(without(GERMAN).text).toBe('Ausgefüllt wie heute, 07:42');
        expect(without(ENGLISH).without).toBe(english);
      });
    }

    it('also where nothing was filled in, or the brew was put aside', () => {
      const entry = entryWith({ leftOut: [kiambu] });

      expect(line(entry)).toEqual({ without: 'ohne Kiambu AA (archiviert)' });
      expect(line(entry, GERMAN, '2026-12-24T09:30')).toEqual({
        text: 'Entwurf von 09:30',
        short: 'Entwurf von 09:30',
        without: 'ohne Kiambu AA (archiviert)',
      });
    });
  });
});

describe('a brew that is emptied of what was filled in', () => {
  const recipeOf = ({ draft }: BrewEntry) => {
    const { grind_size, grind_weight, brew_temperature, note, water } =
      draft.values;
    return [grind_size, grind_weight, brew_temperature, note, water];
  };
  const full = (changes: Partial<Kitchen> = {}) =>
    kitchen({
      brews: [brewAt(50, { ...FULL, bean: 'kenya' })],
      ...changes,
    });
  const FULL: Partial<DraftValues> = {
    method_of_preparation: 'v60',
    mill: 'comandante',
    grind_size: '26',
    grind_weight: 16,
    brew_temperature: 96,
    note: 'sweet',
    water: 'soft',
  };

  it('has bean, method and grinder left, as with prefilling off', () => {
    const entry = withoutPrefilled(openedBy(NEW, full()));
    const { bean: uuid, method_of_preparation, mill } = entry.draft.values;

    expect([uuid, method_of_preparation, mill]).toEqual([
      'kenya',
      'v60',
      'comandante',
    ]);
    expect(recipeOf(entry)).toEqual(['', 0, 0, '', '']);
    expect(sourceLine(entry, GERMAN)).toEqual({});
  });

  it('keeps what the user or a device has entered', () => {
    const typed = new PlayedBrew(openedBy(NEW, full()))
      .types('grind_size', { grind_size: '25' })
      .takes('grind_weight', { grind_weight: 15.8 }).entry;

    expect(recipeOf(withoutPrefilled(typed))).toEqual(['25', 15.8, 0, '', '']);
  });

  it('keeps several beans with their weights, but tells of no source any more', () => {
    const parts = [
      { bean: 'kenya', grind_weight: 10 },
      { bean: 'brazil', grind_weight: 6 },
    ];
    const brew = brewAt(50, { ...FULL, bean: 'kenya', bean_parts: parts });
    const entry = withoutPrefilled(openedBy(NEW, kitchen({ brews: [brew] })));

    expect(entry.draft.values.bean_parts).toEqual(parts);
    expect(entry.draft.values.grind_weight).toBe(16);
    expect(sourceLine(entry, GERMAN)).toEqual({});
  });

  it('has all of it back with "Undo", but keeps what was entered since', () => {
    const beans = [bean('brazil'), bean('java', true)];
    const parts = ['brazil', 'java'].map((uuid) => ({
      bean: uuid,
      grind_weight: 8,
    }));
    const stored = full({
      beans,
      brews: [brewAt(50, { ...FULL, bean: 'brazil', bean_parts: parts })],
    });
    const before = openedBy(NEW, stored);
    const after = withoutPrefilled(before);
    expect(isBegun(after, before, { measured: {} })).toBeTrue();
    expect(after.leftOut).toEqual([]);

    expect(undone(after, { before, after })).toEqual(before);

    const typed = new PlayedBrew(after).types('grind_size', {
      grind_size: '25',
    }).entry;
    const back = undone(typed, { before, after });
    expect(recipeOf(back)).toEqual(['25', 16, 96, 'sweet', 'soft']);
    expect(sourceLine(back, GERMAN).without).toBe('ohne java (archiviert)');
  });

  it('cannot take back the choice before it, but can with its undo', () => {
    const stored = kitchen();
    const { draft, ...entry } = openedBy(NEW, stored);
    const chosen = chooseBean(draft, { bean: 'brazil' }, sourcesOf(stored));
    const before = withChoice({ ...entry, draft }, chosen);
    const after = withoutPrefilled(before);
    const shows = () => true;

    expect([after.draft.change, after.changed]).toEqual([undefined, undefined]);
    const back = undone(after, { before, after });
    expect(back.draft.values.bean).toBe('brazil');
    expect(undoneChange(back, shows).draft.values.bean).toBe('kenya');
  });

  it('changes nothing where nothing was filled in', () => {
    const entry = entryWith({
      draft: draftWith({ grind_weight: 18 }, { grind_weight: OWN }),
    });

    expect(withoutPrefilled(entry)).toEqual(entry);
  });
});
