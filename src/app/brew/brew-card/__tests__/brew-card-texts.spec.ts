import de from '../../../../assets/i18n/de.json';
import { Brew } from '../../../../classes/brew/brew';
import { CardValue } from '../../../../components/ui/card-values/card-values.component';
import {
  BREW_CARD_LABELS,
  BrewCardField,
  brewCardLabel,
} from '../../../../stores/brews/brew-card-rules';
import { fileTranslator } from '../../../../test-utils/translator';
import {
  brewCardText,
  brewCardValue,
  brewCardView,
  BrewCardViewInput,
  BrewCardWords,
  exampleField,
} from '../brew-card-texts';

/** The space between a number and its unit. */
const _ = ' ';

const words: BrewCardWords = {
  language: 'de',
  t: fileTranslator(de),
  ratingMax: 5,
  ratingSteps: 1,
  msDigits: 0,
};

/** A brew with a value in every field, its lookups answered as stored. */
function fullBrew(): Brew {
  return {
    rating: 4,
    grind_weight: 18,
    bean_weight_in: 20,
    brew_quantity: 300,
    brew_quantity_type: 'GR',
    brew_beverage_quantity: 36,
    brew_beverage_quantity_type: 'ML',
    tds: 1.4,
    brew_time: 30,
    brew_time_milliseconds: 0,
    coffee_first_drip_time: 5,
    coffee_blooming_time: 40,
    mill_timer: 12,
    brew_temperature_time: 3730,
    grind_size: '14',
    mill_speed: 1200,
    brew_temperature: 93,
    mill: 'm',
    water: 'w',
    vessel: 'v',
    bean: 'b',
    method_of_preparation_tools: ['t1', 't2'],
    pressure_profile: ' Blooming ',
    coffee_type: 'Filter',
    coffee_concentration: '1:16',
    getExtractionYield: () => '20.5',
    getBean: () => ({ roastingDate: '2026-12-01' }),
    getCalculatedBeanAge: () => 13,
    getMill: () => ({ name: 'Comandante ', burrs: [] }),
    getWater: () => ({ name: 'Volvic' }),
    getVessel: () => ({ name: 'Karaffe' }),
    getPreparationToolName: (uuid: string) => (uuid === 't1' ? 'Filter' : ''),
  } as unknown as Brew;
}

function texts(brew: Brew, espresso: boolean): Record<string, string> {
  return Object.fromEntries(
    (Object.keys(BREW_CARD_LABELS) as BrewCardField[]).map((field) => [
      field,
      brewCardText(brew, field, espresso, words)?.shown ?? '',
    ]),
  );
}

describe('brewCardText', () => {
  it('writes every value of a brew as its card shows it', () => {
    expect(texts(fullBrew(), false)).toEqual({
      rating: '★ 4',
      grind_weight: `18${_}g`,
      quantity: `300${_}g`,
      ratio: `1${_}:${_}16,7`,
      brew_time: '0:30',
      grind_size: `14 · 1.200${_}U/min`,
      brew_temperature: `93${_}°C`,
      tds: `1,4${_}%`,
      ey: `20,5${_}%`,
      mill: 'Comandante',
      coffee_first_drip_time: '0:05',
      coffee_blooming_time: '0:40',
      other_quantity: `36${_}ml`,
      bean_weight_in: `20${_}g`,
      mill_timer: '0:12',
      water: 'Volvic',
      pressure_profile: 'Blooming',
      vessel: 'Karaffe',
      coffee_type: 'Filter',
      coffee_concentration: '1:16',
      method_of_preparation_tool: 'Filter',
      bean_age_by_brew_date: '13 Tage',
      brew_temperature_time: '1:02:10',
    });
  });

  it('names TDS and the bean age without a unit, as the value carries it', () => {
    const t = fileTranslator(de);
    expect(t(brewCardLabel('tds', false))).toBe('Gelöste Stoffe (TDS)');
    expect(t(brewCardLabel('bean_age_by_brew_date', false))).toBe(
      'Bohnenalter',
    );
    const age = brewCardText(fullBrew(), 'bean_age_by_brew_date', false, words);
    expect(age?.figure).toEqual({ number: '13', unit: 'Tage' });
    const oneDay = {
      ...fullBrew(),
      getCalculatedBeanAge: () => 1,
    } as unknown as Brew;
    expect(
      brewCardText(oneDay, 'bean_age_by_brew_date', false, words)?.shown,
    ).toBe('1 Tag');
  });

  it('shows no bean age below zero, as for a brew from before the roast date', () => {
    const early = {
      ...fullBrew(),
      getCalculatedBeanAge: () => -2,
    } as unknown as Brew;

    expect(
      brewCardText(early, 'bean_age_by_brew_date', false, words),
    ).toBeUndefined();
  });

  it('says ratio, times and rating in words', () => {
    const said = (field: BrewCardField) =>
      brewCardText(fullBrew(), field, false, words)?.spoken;
    expect(said('ratio')).toBe('1 zu 16,7');
    expect(said('brew_time')).toBe('30 Sekunden');
    expect(said('rating')).toBe('4 von 5');
    expect(said('grind_size')).toBe('14 · 1.200 Umdrehungen pro Minute');
  });

  it('writes the bean feed behind the speed, with its word and without a unit', () => {
    const grind = (values: object) =>
      brewCardText(
        { ...fullBrew(), ...values } as Brew,
        'grind_size',
        false,
        words,
      );

    expect(grind({ mill_feed: 60 })).toEqual({
      shown: `14 · 1.200${_}U/min · Zufuhr 60`,
      spoken: '14 · 1.200 Umdrehungen pro Minute · Zufuhr 60',
    });
    expect(grind({ mill_feed: 60, mill_speed: 0 })?.shown).toBe(
      '14 · Zufuhr 60',
    );
    expect(grind({ mill_feed: 60, mill_speed: 0, grind_size: '' })?.shown).toBe(
      'Zufuhr 60',
    );
    for (const mill_feed of [0, undefined, null, 'fast']) {
      expect(grind({ mill_feed })?.shown).toBe(`14 · 1.200${_}U/min`);
    }
  });

  it('takes the quantity of an espresso from its beverage', () => {
    const shown = texts(fullBrew(), true);
    expect(shown['quantity']).toBe(`36${_}ml`);
    expect(shown['other_quantity']).toBe(`300${_}g`);
    expect(shown['ratio']).toBe(`1${_}:${_}2,00`);
  });

  it('writes the grind size in the scale of the grinder', () => {
    const brew = {
      ...fullBrew(),
      mill_speed: 0,
      getMill: () => ({
        name: 'C40',
        burrs: [],
        grind_scale: { kind: 'clicks', min: 0, max: 40 },
      }),
    } as unknown as Brew;
    expect(brewCardText(brew, 'grind_size', false, words)?.shown).toBe(
      '14 Klicks',
    );
  });

  it('adds the milliseconds the settings show', () => {
    const withMs: BrewCardWords = { ...words, ratingMax: 10, msDigits: 1 };
    const brew = { ...fullBrew(), brew_time_milliseconds: 340 } as Brew;
    expect(brewCardText(brew, 'brew_time', false, withMs)?.shown).toBe(
      '0:30,3',
    );
    expect(brewCardText(brew, 'rating', false, withMs)?.shown).toBe('4/10');
  });

  it('leaves out what a brew has none of', () => {
    const empty = {
      ...fullBrew(),
      rating: 0,
      grind_weight: 0,
      brew_quantity: 0,
      tds: 0,
      brew_time: 0,
      grind_size: '',
      mill_speed: 0,
      mill: '',
      water: '',
      vessel: '',
      bean: '',
      method_of_preparation_tools: [],
      pressure_profile: null,
    } as unknown as Brew;
    for (const field of [
      'rating',
      'grind_weight',
      'quantity',
      'ratio',
      'tds',
      'ey',
      'brew_time',
      'grind_size',
      'mill',
      'water',
      'vessel',
      'bean_age_by_brew_date',
      'method_of_preparation_tool',
      'pressure_profile',
    ] as BrewCardField[]) {
      expect(brewCardText(empty, field, false, words))
        .withContext(field)
        .toBeUndefined();
    }
  });

  it('takes the example of a value from the field of the form it comes from', () => {
    expect(exampleField('quantity', false)).toBe('brew_quantity');
    expect(exampleField('quantity', true)).toBe('brew_beverage_quantity');
    expect(exampleField('other_quantity', true)).toBe('brew_quantity');
    expect(exampleField('other_quantity', false)).toBe(
      'brew_beverage_quantity',
    );
    expect(exampleField('ratio', false)).toBeUndefined();
    expect(exampleField('mill', false)).toBe('mill');
  });

  it('gives the grinder and the water the full width of the card, the others a column', () => {
    const brew = fullBrew();
    const value = (field: BrewCardField) =>
      brewCardValue(field, field, brewCardText(brew, field, false, words));
    expect(value('mill').wide).toBeTrue();
    expect(value('water').wide).toBeTrue();
    for (const field of ['vessel', 'grind_weight', 'rating'] as const) {
      expect(value(field).wide).toBeFalse();
    }
    expect(value('mill').figure).toBeUndefined();
    expect(value('grind_weight').figure).toEqual({ number: '18', unit: 'g' });
    expect(value('grind_weight').spoken).toBe(`18${_}g`);
  });
});

describe('brewCardView', () => {
  const t = fileTranslator(de);

  function input(
    changes: Partial<BrewCardViewInput> = {},
    brew: Brew = fullBrew(),
  ): BrewCardViewInput {
    const espresso = changes.espresso ?? true;
    return {
      level: 'standard',
      fields: {
        short: [
          'rating',
          'grind_weight',
          'quantity',
          'ratio',
          'brew_time',
          'grind_size',
          'brew_temperature',
        ],
        more: ['tds', 'ey', 'mill'],
      },
      expanded: false,
      espresso,
      value: (field) =>
        brewCardValue(
          field,
          t(brewCardLabel(field, espresso)),
          brewCardText(brew, field, espresso, words),
        ),
      t,
      ...changes,
    };
  }

  /** Label and value of each cell, with the forms it is left out of. */
  const cells = (values: readonly CardValue[]) =>
    values.map((cell) => [
      cell.label,
      cell.shown,
      (cell.hiddenIn ?? []).join(' '),
    ]);

  it('puts the rating into the head and the recipe into two pairs, each with its parts', () => {
    const view = brewCardView(input());
    expect(view.rating?.shown).toBe('★ 4');
    expect(view.line).toBeUndefined();
    expect(cells(view.cells)).toEqual([
      ['Dosis → Getränk', `18${_}g → 36${_}ml`, 'narrow three'],
      ['Dosis', `18${_}g`, 'two list'],
      ['Getränk', `36${_}ml`, 'two list'],
      ['Verhältnis · Zeit', `1${_}:${_}2,00 · 0:30`, 'narrow three list'],
      ['Verhältnis', `1${_}:${_}2,00`, 'two'],
      ['Brühzeit', '0:30', 'two'],
      ['Mahlgrad', `14 · 1.200${_}U/min`, ''],
      ['Brühtemperatur', `93${_}°C`, ''],
    ]);
    expect(view.more).toEqual([]);
  });

  it('says each pair once, its names as its parts are named, the arrow as "and"', () => {
    const [dose, , quantity, ratio] = brewCardView(input()).cells;
    expect(dose.labelSaid).toBe('Dosis und Getränkemenge');
    expect(dose.spoken).toBe(`18${_}g und 36${_}ml`);
    expect(quantity.labelSaid).toBe('Getränkemenge');
    expect(ratio.labelSaid).toBe('Brühverhältnis und Brühzeit');
    expect(ratio.spoken).toBe('1 zu 2,00 und 30 Sekunden');
  });

  it('names the quantity of a filter brew "Menge", said as the water amount', () => {
    const [dose, , quantity] = brewCardView(input({ espresso: false })).cells;
    expect(dose.label).toBe('Dosis → Menge');
    expect(quantity.label).toBe('Menge');
    expect(quantity.labelSaid).toBe('Wassermenge');
  });

  it('marks a value the brew lacks with "–" in compact and standard, said as not recorded', () => {
    const onlyDose = {
      ...fullBrew(),
      rating: 0,
      brew_beverage_quantity: 0,
      brew_time: 0,
      grind_size: '',
      mill_speed: 0,
      brew_temperature: 0,
    } as unknown as Brew;
    const view = brewCardView(input({}, onlyDose));
    expect(view.rating).toBeUndefined();
    expect(cells(view.cells).map(([label, shown]) => [label, shown])).toEqual([
      ['Dosis → Getränk', `18${_}g → –`],
      ['Dosis', `18${_}g`],
      ['Getränk', '–'],
      ['Verhältnis · Zeit', '– · –'],
      ['Verhältnis', '–'],
      ['Brühzeit', '–'],
      ['Mahlgrad', '–'],
      ['Brühtemperatur', '–'],
    ]);
    expect(view.cells[0].spoken).toBe(`18${_}g und nicht erfasst`);
    const compact = brewCardView(
      input(
        {
          level: 'compact',
          fields: { short: ['grind_weight', 'quantity'], more: [] },
        },
        onlyDose,
      ),
    );
    expect(
      compact.line?.pieces.map((piece) =>
        piece.parts.map((part) => part.shown),
      ),
    ).toEqual([[`18${_}g`, '–']]);
  });

  it('leaves out what a brew lacks in detailed and on an open card', () => {
    const noTds = {
      ...fullBrew(),
      tds: 0,
      grind_size: '',
      mill_speed: 0,
    } as unknown as Brew;
    const detailed = brewCardView(
      input(
        {
          level: 'detailed',
          fields: { short: ['grind_weight', 'grind_size', 'tds'], more: [] },
        },
        noTds,
      ),
    );
    expect(detailed.cells.map((cell) => cell.key)).toEqual(['grind_weight']);
    const open = brewCardView(input({ expanded: true }, noTds));
    expect(open.more.map((cell) => cell.key)).toEqual(['mill']);
  });

  it('writes compact as one line "18 g → 36 ml Getränk", the rating in the head once open', () => {
    const fields = {
      short: ['grind_weight', 'quantity'] as BrewCardField[],
      more: ['rating', 'ratio', 'brew_time', 'grind_size'] as BrewCardField[],
    };
    const closed = brewCardView(input({ level: 'compact', fields }));
    expect(closed.cells).toEqual([]);
    expect(closed.rating).toBeUndefined();
    expect(closed.line).toEqual({
      pieces: [
        {
          parts: [
            { shown: `18${_}g`, figure: { number: '18', unit: 'g' } },
            { shown: `36${_}ml`, figure: { number: '36', unit: 'ml' } },
          ],
          word: 'Getränk',
        },
      ],
      spoken: `Dosis 18${_}g, Getränkemenge 36${_}ml`,
    });
    const open = brewCardView(
      input({ level: 'compact', fields, expanded: true }),
    );
    expect(open.rating?.shown).toBe('★ 4');
    expect(cells(open.more).map(([label]) => label)).toEqual([
      'Verhältnis · Zeit',
      'Verhältnis',
      'Brühzeit',
      'Mahlgrad',
    ]);
  });

  it('writes other values of compact with their name', () => {
    const line = brewCardView(
      input({
        level: 'compact',
        fields: { short: ['brew_time', 'quantity'], more: [] },
      }),
    ).line;
    expect(line?.pieces.map((piece) => piece.word)).toEqual([
      'Brühzeit',
      'Getränk',
    ]);
    expect(line?.spoken).toBe(`Brühzeit 30 Sekunden, Getränkemenge 36${_}ml`);
  });

  it('shows the shares of several beans and the note in detailed, open in standard', () => {
    const extras = { note: 'Süß', shares: `Kiambu 9${_}g, Guji 9${_}g` };
    const detailed = brewCardView(
      input({
        level: 'detailed',
        fields: { short: ['grind_weight'], more: [] },
        ...extras,
      }),
    );
    expect(detailed.cells.map((cell) => cell.key)).toEqual([
      'grind_weight',
      'shares',
      'note',
    ]);
    expect(detailed.cells[2].clamp).toBeTrue();
    expect(
      brewCardView(input(extras)).cells.map((cell) => cell.key),
    ).not.toContain('shares');
    const open = brewCardView(input({ ...extras, expanded: true }));
    expect(open.more.map((cell) => cell.key)).toEqual([
      'shares',
      'tds',
      'ey',
      'mill',
      'note',
    ]);
    // Opened, the whole note; two lines only on the closed card of detailed.
    expect(open.more.find((cell) => cell.key === 'note')?.clamp).toBeFalse();
    const compact = brewCardView(
      input({
        level: 'compact',
        fields: { short: [], more: [] },
        expanded: true,
        ...extras,
      }),
    );
    expect(compact.more.map((cell) => cell.key)).toEqual(['note']);
  });
});
