import english from '../../../../assets/i18n/en.json';
import type { IBrew } from '../../../../interfaces/brew/iBrew';
import {
  sentenceText,
  type Sentence,
} from '../../../../interfaces/i18n/sentence';
import {
  ChoosingBrew,
  DAY_WORDS,
  secondsAt,
} from '../../../../stores/brews/__tests__/choosing-brew';
import {
  bean,
  brewAt,
  BREWS,
  espresso,
  kitchen,
  mill,
  settings,
  sourcesOf,
  v60,
  type Kitchen,
} from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import { partTitles } from '../../../../stores/brews/brew-bean-names';
import type { BrewWay } from '../../../../stores/brews/brew-entry-open-rules';
import { fileTranslator } from '../../../../test-utils/translator';
import type { ChangeAsked } from '../change-title-rules';
import type { ChangeView } from '../change-view';
import { toldChange, type ToldChange } from '../change-view-rules';

const ESPRESSO: BrewWay = { by: 'method', method: 'espresso' };
const CLICKS = { kind: 'clicks', step: 1, min: 0, max: 60 } as const;
const BURRS = ['comandante', 'red-clix'].map((uuid, at) => ({
  name: ['Stock', 'Red Clix'][at],
  archived: false,
  config: { uuid, unix_timestamp: 1 },
  // Red Clix are in the grinder now.
  installed_at: at,
}));

const TODAY = secondsAt('2026-12-24T09:15');
const YESTERDAY = secondsAt('2026-12-23T15:20');

const BEAN_TEXTS = {
  none: () => 'keine Bohne',
  numbered: (at: number) => `Bohne ${at}`,
  date: (day: string) => day,
  andMore: () => '',
  grams: () => '',
};

/** Kenya with both methods, each on its grinder: the V60 today, the espresso yesterday. */
const LAST = [
  brewAt(YESTERDAY, { ...BREWS[2], grind_size: '14.5' }),
  brewAt(TODAY, { ...BREWS[3], mill_burr: 'red-clix', grind_size: '24' }),
  brewAt(secondsAt('2026-12-01T08:00'), BREWS[0]),
];
const MILLS = [
  mill('comandante', {
    name: 'Comandante C40',
    grind_scale: CLICKS,
    burrs: BURRS,
  }),
  mill('niche', { name: 'Niche Zero' }),
];

function told(
  choose: (brew: ChoosingBrew) => ChoosingBrew,
  stored: Partial<Kitchen> = {},
  way: BrewWay = ESPRESSO,
  words = DAY_WORDS,
  asked?: ChangeAsked,
): ToldChange | undefined {
  const all = kitchen({ mills: MILLS, brews: LAST, ...stored });
  const { facts } = choose(new ChoosingBrew(way, all));
  const one =
    <T extends { readonly config: { readonly uuid: string } }>(
      of: readonly T[],
    ) =>
    (uuid: string) =>
      of.find(({ config }) => config.uuid === uuid);
  return (
    facts &&
    toldChange(
      facts,
      {
        ...sourcesOf(all),
        methodOf: one(all.methods),
        millOf: one(all.mills),
        titlesOf: (parts) => partTitles(parts, one(all.beans), BEAN_TEXTS),
        words,
      },
      asked,
    )
  );
}

/** Each row as somebody reads it. */
function rows({ rows: changed, kept }: ChangeView): string[] {
  const text = (sentence: Sentence) => sentenceText(sentence);
  return [
    ...changed.map(
      ({ name, before, now }) => `${name}: ${text(before)} → ${text(now)}`,
    ),
    ...kept.map(({ name, value, hint, take }) =>
      [`${name} ${text(value)}`, hint, take && `[${text(take.text)}]`]
        .filter(Boolean)
        .join(' / '),
    ),
  ];
}

/** "Preparation changed: espresso → v60". */
function head({ title, chosen: { before, now } }: ChangeView): string {
  return `${title}: ${before ? `${before} → ` : ''}${now}`;
}

const from = ({ view }: ToldChange) => sentenceText(view.from);
const lines = ({ line }: ToldChange) => `${line.title}: ${line.more}`;

describe('the sheet for the last choice', () => {
  it('names what was chosen, and the grinder that came along with it', () => {
    const { view } = told((brew) => brew.method('v60'));

    expect(head(view)).toBe('Zubereitung gewechselt: espresso → v60');
    expect(rows(view)[0]).toBe('Mühle: Niche Zero → Comandante C40 · Red Clix');
    expect(sentenceText(view.from)).toBe('Ausgefüllt wie heute, 09:15');
    expect(view.from).toContain({ number: '09:15', unit: '' });
  });

  it('has each value old and new, one unit for both, behind a grinder that came along', () => {
    const { view } = told((brew) => brew.method('v60'));

    expect(rows(view).slice(1)).toEqual([
      'Mahlgrad: 14.5 → 24 Klicks',
      'Dosis: 18 → 16 g',
      'Wassermenge: – → 260 g',
      'Brühtemperatur: 93 → 96 °C',
    ]);
    expect(view.rows.map(({ said }) => said)).toEqual([
      'Mühle: vorher Niche Zero, jetzt Comandante C40 · Red Clix',
      'Mahlgrad: vorher 14.5, jetzt 24 Klicks',
      'Dosis: vorher 18 Gramm, jetzt 16 Gramm',
      'Wassermenge: vorher leer, jetzt 260 Gramm',
      'Brühtemperatur: vorher 93 Grad Celsius, jetzt 96 Grad Celsius',
    ]);
  });

  it('has a word for a value that is gone', () => {
    const back = told(
      (brew) => brew.method('espresso'),
      { brews: [LAST[1]] },
      { by: 'method', method: 'v60' },
    );
    expect(rows(back.view).filter((row) => !row.startsWith('Mühle'))).toEqual([
      'Mahlgrad: 24 Klicks → geleert',
      'Dosis: 16 g → geleert',
      'Wassermenge: 260 g → entfällt',
      'Brühtemperatur: 96 °C → geleert',
    ]);
    const isGone = back.view.rows.map((row) => row.isGone);
    expect(isGone).toEqual([true, true, true, true]);
    const said = back.view.rows.map((row) => row.said);
    expect(said).toContain('Mahlgrad: vorher 24 Klicks, jetzt geleert');
    expect(said).toContain('Wassermenge: vorher 260 Gramm, entfällt');
  });

  it('says what stays, whose it is, and what there would have been', () => {
    const own = told((brew) =>
      brew
        .types('grind_size', '15')
        .types('grind_weight', '')
        .gets('brew_temperature', { brew_temperature: 91 })
        .method('v60'),
    );
    const [size, dose] = own.view.kept;

    expect(rows(own.view).slice(1)).toEqual([
      'Wassermenge: – → 260 g',
      'Mahlgrad 15 / von dir · für Niche Zero / [Vorschlag 24 Klicks]',
      'Dosis leer / [Vorschlag 16 g]',
      'Brühtemperatur 91 °C',
    ]);
    expect(size.value).toContain({ number: '15', unit: '' });
    expect(dose.take.taken).toBe('Dosis 16 g übernommen');
  });

  it('names a bean as the brew does, and the one that was taken out', () => {
    const other = told((brew) => brew.bean('brazil'));
    expect(head(other.view)).toBe('Bohne gewechselt: kenya → brazil');
    expect(from(other)).toBe('Mahlgrad zuletzt mit dieser Bohne');

    const gone = told((brew) =>
      brew
        .adds('brazil')
        .types('grind_weight', '10', 0)
        .types('grind_weight', '8', 1)
        .takesOut(1),
    );
    expect(head(gone.view)).toBe('Bohne entfernt: brazil');
    expect(rows(gone.view)).toEqual(['Dosis: 18 → 10 g']);
    expect(from(gone)).toBe('');
  });

  it('names the bean that is left where the sheet shows the one that has gone', () => {
    const gone = told((brew) => brew.adds('brazil').takesOut(0));

    expect(head(gone.view)).toBe('Bohne entfernt: kenya');
    expect(from(gone)).toBe('Mahlgrad zuletzt mit brazil');
  });

  it('tells two beans of one name apart', () => {
    const beans = [bean('kenya'), { ...bean('brazil'), name: 'kenya' }];
    const { view } = told((brew) => brew.bean('brazil'), { beans });

    expect(view.chosen).toEqual({
      now: 'kenya (Bohne 1)',
      before: 'kenya (Bohne 2)',
    });
  });

  it('names a grinder with its burrs, and other burrs of the same one alone', () => {
    const other = told((brew) => brew.mill('comandante', 'red-clix'));
    expect(head(other.view)).toBe(
      'Mühle gewechselt: Niche Zero → Comandante C40 · Red Clix',
    );
    expect(from(other)).toBe(
      'Mit dieser Mahlscheibe und Zubereitung noch kein Mahlgrad',
    );

    const stock = told(
      (brew) => brew.mill('comandante', 'comandante'),
      {},
      {
        by: 'method',
        method: 'v60',
      },
    );
    expect(head(stock.view)).toBe('Mahlscheibe gewechselt: Red Clix → Stock');
  });

  it('names another earlier brew by its day', () => {
    const older = brewAt(secondsAt('2026-12-20T08:00'), {
      ...BREWS[2],
      grind_weight: 17,
    });
    const source = told((brew) => brew.source(older));

    expect(head(source.view)).toBe(
      'Vorbelegung gewechselt: gestern, 15:20 → 20.12.',
    );
    expect(from(source)).toBe('');
    expect(head(told((brew) => brew.source(older).source(LAST[0])).view)).toBe(
      'Vorbelegung gewechselt: 20.12. → Gestern, 15:20',
    );
  });

  it('leaves out the name of what nobody knows any more', () => {
    const made = {
      ...LAST[0],
      method_of_preparation: 'deleted',
      method_of_preparation_tools: ['tamper'],
    } as unknown as IBrew;
    const lost = told(
      (brew) => brew.method('v60'),
      {},
      {
        by: 'edit',
        brew: made,
      },
    );

    expect(rows(lost.view)).toEqual(['Zubehör: gelöscht → geleert']);
    expect(lost.view.chosen.before).toBeUndefined();
  });

  it('knows a grind size in words', () => {
    const words = brewAt(TODAY, { ...LAST[1], grind_size: 'mittel fein' });
    const { view } = told((brew) => brew.method('v60'), {
      brews: [LAST[0], words],
    });

    const values = view.rows.filter(({ of }) => of !== 'mill');
    expect(sentenceText(values[0].before)).toBe('14.5');
    expect(values[0].now).toBe('mittel fein');

    const back = told((brew) => brew.method('v60').method('espresso'), {
      brews: [LAST[0], words],
    });
    expect(rows(back.view)).toContain('Mahlgrad: mittel fein → 14.5');
  });

  describe('of a long note', () => {
    const POURED =
      'Zuerst 40 g zum Blühen, danach in drei Güssen bis 250 g. Beim letzten nur noch in der Mitte.';

    /** The one of yesterday that the values come from, and the one taken instead. */
    function notes(before: string, now: string) {
      const last = { ...LAST[0], note: before };
      const other = { ...last, note: now };
      const older = brewAt(secondsAt('2026-12-20T08:00'), other);
      return told((brew) => brew.source(older), { brews: [last, older] }).view;
    }

    it('gives its beginning, on one line', () => {
      expect(rows(notes(POURED, 'Zu sauer.\nMorgen feiner.'))).toEqual([
        'Notizen: Zuerst 40 g zum Blühen, danach in drei Güssen bis 250 g… → Zu sauer. Morgen feiner.',
      ]);
    });

    it('cuts one that is a single word, but no sign of it', () => {
      const link = `https://example.org/${'🌱'.repeat(60)}`;
      const [row] = notes(link, 'Zu sauer.').rows;

      expect(row.before).toBe(`https://example.org/${'🌱'.repeat(39)}…`);
    });

    it('gives all of it where another one begins like that', () => {
      const [row] = notes(POURED, `${POURED} Zu bitter.`).rows;

      expect([row.before, row.now]).toEqual([POURED, `${POURED} Zu bitter.`]);
    });
  });

  describe('says where the values are from', () => {
    it('of an earlier brew also where they are only offered', () => {
      const offered = told(
        (brew) => brew.types('grind_weight', '17').method('v60'),
        {
          brews: [
            LAST[0],
            brewAt(TODAY, {
              ...BREWS[2],
              method_of_preparation: 'v60',
              grind_size: '14.5',
              grind_weight: 16,
            }),
          ],
        },
      );
      expect(from(offered)).toBe('Vorgeschlagen wie heute, 09:15');
    });

    it('of each grind setting, by grinder or burrs', () => {
      const ofOthers = [
        LAST[0],
        brewAt(5, {
          ...BREWS[0],
          mill: 'comandante',
          grind_size: '11',
          mill_timer: 9,
        }),
      ];
      const other = (mills = MILLS) =>
        from(
          told((brew) => brew.mill('comandante'), { brews: ofOthers, mills }),
        );

      expect(other([MILLS[1], mill('comandante')])).toBe(
        'Mahlgrad und Mühlen Timer zuletzt mit dieser Mühle',
      );
      const inThem = ofOthers.map((brew) => ({
        ...brew,
        mill_burr: 'red-clix',
      }));
      expect(
        from(told((brew) => brew.mill('comandante'), { brews: inThem })),
      ).toBe('Mahlgrad und Mühlen Timer zuletzt mit dieser Mahlscheibe');
    });

    it('or why there are none', () => {
      const lost = (stored: Partial<Kitchen>) =>
        from(told((brew) => brew.method('v60'), stored));

      expect(lost({ brews: [LAST[0]] })).toBe(
        'Mit dieser Zubereitung noch keine Brühung',
      );
      const methods = [espresso({ prefills: true }), v60({ name: 'V60' })];
      expect(lost({ methods, settings: settings(false) })).toBe(
        'Bei V60 ist „Letzten Bezug vorbelegen“ aus',
      );
      expect(
        from(
          told((brew) => brew.mill('comandante'), {
            mills: [mill('comandante'), MILLS[1]],
          }),
        ),
      ).toBe('Mit dieser Mühle und Zubereitung noch kein Mahlgrad');
    });
  });

  it('speaks English as well', () => {
    const words = {
      ...DAY_WORDS,
      t: fileTranslator(english),
      language: 'en',
    };
    const { view } = told(
      (brew) => brew.types('grind_weight', '17').method('v60'),
      {},
      ESPRESSO,
      words,
    );

    expect(head(view)).toBe('Preparation changed: espresso → v60');
    expect(sentenceText(view.from)).toBe('Filled in like today, 09:15');
    expect(rows(view).at(-1)).toBe('Dose 17 g / [Suggestion 16 g]');
  });
});

describe('before anything is changed', () => {
  const ASKED = { isAsked: true, isOver: false };

  it('says what it is to be, and what becomes of the machines', () => {
    const { view } = told(
      (brew) => brew.method('v60'),
      {},
      ESPRESSO,
      DAY_WORDS,
      { ...ASKED, machines: { goes: 'Sanremo YOU', comes: '' } },
    );
    expect(view.title).toBe('Zubereitung wechseln');
    expect(view.machines).toEqual(['Die Sanremo YOU wird getrennt.']);
    expect(view.stays).toBe('');
  });

  it('has what the machine was to run, and of a shot what it keeps', () => {
    const { view } = told(
      (brew) => brew.method('v60'),
      {},
      ESPRESSO,
      DAY_WORDS,
      { isAsked: true, isOver: true, programs: { before: 'P1', now: '' } },
    );
    expect(view.title).toBe('Zubereitung berichtigen');
    expect(rows(view).at(-1)).toBe('Programm: P1 → entfällt');
    expect(view.stays).toContain('Kurve, Zeit, Mengen');
  });
});

describe('the card that stays in the form', () => {
  it('names what there was before, two of the values and how many more', () => {
    expect(lines(told((brew) => brew.method('v60')))).toBe(
      'Zubereitung gewechselt: vorher espresso · auch geändert: Mühle, Mahlgrad und 3 weitere',
    );
    expect(lines(told((brew) => brew.bean('brazil')))).toBe(
      'Bohne gewechselt: vorher kenya · auch geändert: Mahlgrad',
    );
  });

  it('says that a machine was let go of', () => {
    const { line } = told(
      (brew) => brew.bean('brazil'),
      {},
      ESPRESSO,
      DAY_WORDS,
      { isAsked: false, isOver: false, machines: { goes: 'Move 2' } },
    );
    expect(line.more).toBe(
      'vorher kenya · Move 2 getrennt · auch geändert: Mahlgrad',
    );
  });

  it('says no more than what was chosen where only an own value stays', () => {
    const own = (brew: ChoosingBrew) =>
      brew.types('grind_size', '15').bean('brazil');
    expect(lines(told(own))).toBe('Bohne gewechselt: vorher kenya');
  });

  it('names the bean that is gone', () => {
    const gone = told((brew) => brew.adds('brazil').takesOut(0));
    expect(lines(gone)).toContain('Bohne entfernt: kenya');
  });
});
