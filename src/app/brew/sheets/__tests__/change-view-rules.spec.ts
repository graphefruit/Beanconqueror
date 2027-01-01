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
    toldChange(facts, {
      ...sourcesOf(all),
      methodOf: one(all.methods),
      millOf: one(all.mills),
      beanOf: one(all.beans),
      titlesOf: (parts) => partTitles(parts, one(all.beans), BEAN_TEXTS),
      words,
    })
  );
}

/** Each row as somebody reads it. */
function rows({ grind, rows: others, kept }: ChangeView): string[] {
  const text = (sentence: Sentence) => sentenceText(sentence);
  return [
    ...[...(grind ? [grind] : []), ...others].map(
      ({ name, before, now }) => `${name}: ${text(before)} → ${text(now)}`,
    ),
    ...kept.map(({ text: stays, by, take }) =>
      [text(stays), by, take && `[${text(take.text)}]`]
        .filter(Boolean)
        .join(' / '),
    ),
  ];
}

/** "Preparation changed: v60 (instead of espresso)". */
function head({ title, tiles }: ChangeView): string {
  const names = tiles.map(({ name, instead }) =>
    instead ? `${name} (${instead})` : name,
  );
  return `${title}: ${names.join(', ')}`;
}

const from = ({ view }: ToldChange) => sentenceText(view.from);
const lines = ({ line }: ToldChange) =>
  [line.text, ...line.shorter].map(sentenceText);

describe('the sheet for the last choice', () => {
  it('names what was chosen, and the grinder that came along with it', () => {
    const { view } = told((brew) => brew.method('v60'));

    expect(head(view)).toBe(
      'Zubereitung gewechselt: v60 (statt espresso), Comandante C40 · Red Clix (statt Niche Zero)',
    );
    expect(sentenceText(view.from)).toBe('Ausgefüllt wie heute, 09:15');
    expect(view.from).toContain({ number: '09:15', unit: '' });
  });

  it('has each value old and new, one unit for both, and leads with the grind size', () => {
    const { view } = told((brew) => brew.method('v60'));

    expect(view.grind.said).toBe('Mahlgrad: vorher 14.5, jetzt 24 Klicks');
    expect(rows(view)).toEqual([
      'Mahlgrad: 14.5 → 24 Klicks',
      'Dosis: 18 → 16 g',
      'Wassermenge: – → 260 g',
      'Brühtemperatur: 93 → 96 °C',
    ]);
    expect(view.rows.map(({ said }) => said)).toEqual([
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
    expect(rows(back.view)).toEqual([
      'Mahlgrad: 24 Klicks → geleert',
      'Dosis: 16 g → geleert',
      'Wassermenge: 260 g → entfällt',
      'Brühtemperatur: 96 °C → geleert',
    ]);
    expect(back.view.grind.said).toBe(
      'Mahlgrad: vorher 24 Klicks, jetzt geleert',
    );
    expect(back.view.rows[1].said).toBe(
      'Wassermenge: vorher 260 Gramm, entfällt',
    );
  });

  it('says what stays, whose it is, and what there would have been', () => {
    const own = told((brew) =>
      brew
        .types('grind_size', '15')
        .types('grind_weight', '')
        .gets('brew_temperature', { brew_temperature: 91 })
        .method('v60'),
    );
    const [size, dose, temperature] = own.view.kept;

    expect(rows(own.view)).toEqual([
      'Wassermenge: – → 260 g',
      'Mahlgrad 15 bleibt / von dir · für Niche Zero / [24 Klicks übernehmen]',
      'Dosis bleibt leer / von dir / [16 g übernehmen]',
      'Brühtemperatur 91 °C bleibt / gemessen',
    ]);
    expect(size.text).toContain({ number: '15', unit: '' });
    expect(dose.take.taken).toBe('Dosis 16 g übernommen');
    expect([size, dose, temperature].map((row) => row.isForAnother)).toEqual([
      true,
      false,
      false,
    ]);
  });

  it('names a bean as the brew does, and the one that was taken out', () => {
    const other = told((brew) => brew.bean('brazil'));
    expect(head(other.view)).toBe('Bohne gewechselt: brazil (statt kenya)');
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

  it('shows the roast of the bean that has come, and tells two of one name apart', () => {
    const beans = [
      { ...bean('kenya'), roast_range: 2 },
      { ...bean('brazil'), name: 'kenya', roast_range: 4 },
    ];
    const [tile] = told((brew) => brew.bean('brazil'), { beans }).view.tiles;

    expect(tile.roast).toBe(4);
    expect([tile.name, tile.instead]).toEqual([
      'kenya (Bohne 1)',
      'statt kenya (Bohne 2)',
    ]);
  });

  it('names a grinder with its burrs, and other burrs of the same one alone', () => {
    const other = told((brew) => brew.mill('comandante', 'red-clix'));
    expect(head(other.view)).toBe(
      'Mühle gewechselt: Comandante C40 · Red Clix (statt Niche Zero)',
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
    expect(head(stock.view)).toBe(
      'Mahlscheibe gewechselt: Stock (statt Red Clix)',
    );
  });

  it('names another earlier brew by its day', () => {
    const older = brewAt(secondsAt('2026-12-20T08:00'), {
      ...BREWS[2],
      grind_weight: 17,
    });
    const source = told((brew) => brew.source(older));

    expect(head(source.view)).toBe(
      'Vorbelegung gewechselt: 20.12. (statt gestern, 15:20)',
    );
    expect(from(source)).toBe('');
    expect(head(told((brew) => brew.source(older).source(LAST[0])).view)).toBe(
      'Vorbelegung gewechselt: Gestern, 15:20 (statt 20.12.)',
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
    expect(lost.view.tiles[0].instead).toBeUndefined();
  });

  it('puts a grind size in words among the others, as it is no large number', () => {
    const words = brewAt(TODAY, { ...LAST[1], grind_size: 'mittel fein' });
    const { view } = told((brew) => brew.method('v60'), {
      brews: [LAST[0], words],
    });

    expect(view.grind).toBeUndefined();
    expect(sentenceText(view.rows[0].before)).toBe('14.5');
    expect(view.rows[0].now).toBe('mittel fein');
    expect(view.rows.map(({ of, isInWords }) => [of, isInWords])).toEqual([
      ['grind_size', true],
      ['grind_weight', false],
      ['brew_quantity', false],
      ['brew_temperature', false],
    ]);

    const back = told((brew) => brew.method('v60').method('espresso'), {
      brews: [LAST[0], words],
    });
    expect(back.view.grind).toBeUndefined();
    expect(rows(back.view)[0]).toBe('Mahlgrad: mittel fein → 14.5');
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

    expect(head(view)).toBe(
      'Preparation changed: v60 (instead of espresso), Comandante C40 · Red Clix (instead of Niche Zero)',
    );
    expect(sentenceText(view.from)).toBe('Filled in like today, 09:15');
    expect(rows(view).at(-1)).toBe(
      'Dose 17 g stays / yours / [Take over 16 g]',
    );
  });
});

describe('the line that stays in the form', () => {
  it('names what was chosen and how many values are new, and has shorter words', () => {
    expect(lines(told((brew) => brew.method('v60')))).toEqual([
      'Zubereitung v60: 4 Werte neu',
      'v60: 4 Werte neu',
      'Zubereitung: 4 Werte neu',
    ]);
    const { line } = told((brew) => brew.method('v60'));
    expect(line.text).toContain({ sign: '→' });
    expect(lines(told((brew) => brew.bean('brazil')))[0]).toBe(
      'Bohne brazil: 1 Wert neu',
    );
  });

  it('names a value that was emptied, and counts several', () => {
    const other = told((brew) => brew.mill('comandante', 'red-clix'));
    expect(lines(other)[0]).toBe(
      'Mühle Comandante C40 · Red Clix: Mahlgrad geleert',
    );
    const lost = told((brew) => brew.method('v60'), { brews: [LAST[0]] });
    expect(lines(lost)[1]).toBe('v60: 3 Werte geleert');
    // The water goes with its field, so it is none of them.
    const back = told(
      (brew) => brew.method('espresso'),
      { brews: [LAST[1]] },
      { by: 'method', method: 'v60' },
    );
    expect(lines(back)[1]).toBe('espresso: 3 Werte geleert');
  });

  it('says no more than what was chosen where only an own value stays', () => {
    const own = (brew: ChoosingBrew) =>
      brew.types('grind_size', '15').bean('brazil');
    expect(lines(told(own))[0]).toBe('Bohne brazil: gewechselt');
  });

  it('says of an earlier brew no name twice, and of a bean that it is gone', () => {
    const older = brewAt(secondsAt('2026-12-20T08:00'), {
      ...BREWS[2],
      grind_weight: 17,
    });
    expect(lines(told((brew) => brew.source(older)))).toEqual([
      'Vorbelegung 20.12.: 2 Werte neu',
      'Vorbelegung: 2 Werte neu',
    ]);
    const gone = told((brew) =>
      brew.types('grind_weight', '10').adds('brazil').takesOut(0),
    );
    expect(lines(gone)[1]).toContain('Bohne entfernt: ');
    expect(lines(gone)[0]).toContain('Ohne kenya: ');
  });
});
