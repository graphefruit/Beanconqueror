import { Bean } from '../../../classes/bean/bean';
import { Brew } from '../../../classes/brew/brew';
import { Preparation } from '../../../classes/preparation/preparation';
import { Settings } from '../../../classes/settings/settings';
import { BREW_QUANTITY_TYPES_ENUM } from '../../../enums/brews/brewQuantityTypes';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { AppText } from '../../../interfaces/i18n/appText';
import { jsonCopy } from '../../core/read-only';
import {
  brewShareCard,
  BrewShareSource,
  BrewShareTexts,
  describeBrewShareCard,
  wideLoneCells,
} from '../brew-share-card-rules';

const TEXTS: BrewShareTexts = {
  date: '15.01.2027',
  time: '09:20',
  ratio: '1 / 16.67',
  brewTime: '02:47',
  extractionYield: '20.1',
  temperatureTime: '00:30',
  bloomingTime: '00:40',
  firstDripTime: '00:08',
  millFeed: '',
  water: 'Third Wave',
  beanAge: '12',
  tools: ['Paper filter', ''],
  flavors: [],
};

describe('brew share card rules', () => {
  let settings: Settings;
  let preparation: Preparation;
  let bean: Bean;
  let brew: Brew;

  beforeEach(() => {
    settings = new Settings();
    preparation = new Preparation();
    preparation.name = 'V60';
    preparation.style_type = PREPARATION_STYLE_TYPE.POUR_OVER;
    bean = new Bean();
    bean.name = 'Yirgacheffe';
    bean.roaster = 'Tonino';
    brew = new Brew();
    brew.grind_weight = 18;
    brew.brew_quantity = 300;
    brew.brew_time = 167;
  });

  function source(changes: Partial<BrewShareSource> = {}): BrewShareSource {
    return {
      brew,
      bean,
      preparation,
      millName: 'Comandante',
      listParameters: settings.visible_list_view_parameters,
      texts: TEXTS,
      formatNumber: (value) => String(value),
      ...changes,
    };
  }

  function showEveryField(): void {
    const parameters =
      settings.visible_list_view_parameters as unknown as Record<
        string,
        boolean
      >;
    for (const key of Object.keys(parameters)) {
      parameters[key] = true;
    }
  }

  const rows = (card = brewShareCard(source())) =>
    card.rows.map((row) => [row.labelKey, row.value]);

  it('carries the marks of the brew card: best, favourite, frozen, imported', () => {
    let card = brewShareCard(source());
    expect([card.best, card.favourite, card.frozen, card.imported]).toEqual([
      false,
      false,
      undefined,
      undefined,
    ]);

    brew.best_brew = true;
    brew.favourite = true;
    bean.frozenDate = '2027-01-01';
    brew.customInformation.imported = {
      source: 'meticulous',
      sourceName: ' Meticulous ',
      device: 'Meticulous 1',
      schema: 1,
    };
    card = brewShareCard(source());
    expect([card.best, card.favourite, card.frozen, card.imported]).toEqual([
      true,
      true,
      'frozen',
      // Device names often carry part of a serial number.
      'Meticulous',
    ]);

    bean.unfrozenDate = '2027-01-10';
    brew.customInformation.imported = {
      source: 'x',
      sourceName: '',
      schema: 1,
    };
    card = brewShareCard(source());
    expect(card.frozen).toBe('unfrozen');
    expect(card.imported).toBeUndefined();
  });

  it('shortens the name of the other app to 40 characters, and takes no source that is none', () => {
    brew.customInformation.imported = {
      source: 'x',
      sourceName: 'x'.repeat(512),
      schema: 1,
    };
    expect(brewShareCard(source()).imported).toBe(`${'x'.repeat(39)}…`);

    for (const imported of ['xBloom', 42, null]) {
      brew.customInformation.imported = imported as never;
      expect(brewShareCard(source()).imported).toBeUndefined();
    }
  });

  it('shows what the brew card shows with the default settings, empty fields left out', () => {
    const card = brewShareCard(source());

    expect(card.date).toBe('15.01.2027');
    expect(card.time).toBe('09:20');
    expect(card.bean).toBe('Yirgacheffe');
    expect(card.roaster).toBe('Tonino');
    expect(rows(card)).toEqual([
      ['BREW_DATA_PREPARATION_METHOD', 'V60'],
      ['BREW_DATA_MILL', 'Comandante'],
      ['BREW_DATA_IN_OUT_BR', '18\u00a0g / 300\u00a0g (1 / 16.67)'],
      ['BREW_DATA_TIME', '02:47'],
    ]);
  });

  it('names several beans with their shares, without frozen mark or bean age', () => {
    bean.frozenDate = '2027-01-01';
    bean.roastingDate = '2027-01-01';
    settings.visible_list_view_parameters.bean_age_by_brew_date = true;

    const card = brewShareCard(
      source({
        bean: undefined,
        beans: {
          name: 'Yirgacheffe + Brazil',
          roaster: '',
          shares: 'Yirgacheffe 9 g, Brazil 9 g',
        },
      }),
    );

    expect(card.bean).toBe('Yirgacheffe + Brazil');
    expect(card.roaster).toBe('');
    expect(card.frozen).toBeUndefined();
    expect(rows(card)).toEqual([
      ['BREW_DATA_PREPARATION_METHOD', 'V60'],
      ['BREW_DATA_MILL', 'Comandante'],
      ['BREW_DATA_IN_OUT_BR', '18\u00a0g / 300\u00a0g (1 / 16.67)'],
      ['BREW_BEAN_PART_AMOUNTS', 'Yirgacheffe 9 g, Brazil 9 g'],
      ['BREW_DATA_TIME', '02:47'],
    ]);
  });

  it('shows the beverage of an espresso and the unit the brew was entered in', () => {
    preparation.style_type = PREPARATION_STYLE_TYPE.ESPRESSO;
    brew.brew_beverage_quantity = 36.5;
    brew.brew_beverage_quantity_type =
      'ML' as unknown as BREW_QUANTITY_TYPES_ENUM;

    expect(rows()[2]).toEqual([
      'BREW_DATA_IN_OUT_BR',
      '18\u00a0g / 36.5\u00a0ml (1 / 16.67)',
    ]);
  });

  it('shows every field the settings show, in the order of the brew card', () => {
    showEveryField();
    preparation.style_type = PREPARATION_STYLE_TYPE.ESPRESSO;
    bean.roastingDate = '2027-01-03';
    Object.assign(brew, {
      brew_beverage_quantity: 40,
      grind_size: '15',
      mill_speed: 800,
      tds: 1.4,
      brew_temperature: 93,
      pressure_profile: 'Flat 9 bar',
      bean_weight_in: 18.2,
      mill_timer: 6,
      vessel: 'vessel-1',
      brew_temperature_time: 30,
      coffee_blooming_time: 40,
      coffee_first_drip_time: 8,
      water: 'water-1',
      coffee_type: 'Ristretto',
      coffee_concentration: 'Strong',
      method_of_preparation_tools: ['tool-1', 'tool-2'],
      note: 'Sweet',
    });

    const all = source({
      vessel: { name: 'Cup', weight: 180 },
      texts: { ...TEXTS, flavors: ['Peach', 'Jasmine'] },
    });

    expect(rows(brewShareCard(all)).map(([label]) => label)).toEqual([
      'BREW_DATA_PREPARATION_METHOD',
      'BREW_DATA_MILL',
      'BREW_DATA_IN_OUT_BR',
      'BREW_DATA_TIME',
      'BREW_DATA_GRIND_SIZE',
      'BREW_DATA_TDS_EY',
      'BREW_DATA_BREW_TEMPERATURE',
      'BREW_DATA_PRESSURE_PROFILE',
      'BREW_DATA_BEAN_WEIGHT_IN',
      'BREW_DATA_MILL_TIMER',
      'BREW_DATA_VESSEL',
      'BREW_DATA_TEMPERATURE_TIME',
      'BREW_DATA_COFFEE_BLOOMING_TIME',
      'BREW_DATA_COFFEE_FIRST_DRIP_TIME',
      'BREW_DATA_WATER',
      'BREW_DATA_COFFEE_TYPE',
      'BREW_DATA_COFFEE_CONCENTRATION',
      'BREW_INFORMATION_BEAN_AGE',
      'BREW_DATA_PREPARATION_METHOD_TOOL',
      'BREW_DATA_FLAVOR',
    ]);
    const card = brewShareCard(all);
    const value = (label: string) =>
      card.rows.find((row) => row.labelKey === label);
    expect(value('BREW_DATA_GRIND_SIZE').value).toBe('15 @ 800');
    expect(value('BREW_DATA_TDS_EY').value).toBe(
      '1.4\u00a0%\u00a0· 20.1\u00a0%',
    );
    expect(value('BREW_DATA_VESSEL').value).toBe('Cup\u00a0· 180\u00a0g');
    expect(value('BREW_DATA_PREPARATION_METHOD_TOOL')).toEqual({
      labelKey: 'BREW_DATA_PREPARATION_METHOD_TOOL',
      value: 'Paper filter',
      wide: true,
    });
    expect(value('BREW_DATA_FLAVOR').value).toBe('Peach, Jasmine');
    expect(card.note).toBe('Sweet');
    expect(card.noteShown).toBeTrue();
  });

  it('shows the vessel as its field does: weight with "g", either part alone', () => {
    showEveryField();
    const vessel = (name: string, weight: number) =>
      rows(
        brewShareCard(
          source({
            vessel: { name, weight },
            formatNumber: (value) => String(value).replace('.', ','),
          }),
        ),
      ).find(([label]) => label === 'BREW_DATA_VESSEL')?.[1];

    expect(vessel('Carafe', 238.5)).toBe('Carafe\u00a0· 238,5\u00a0g');
    expect(vessel('182 g', 182)).toBe('182\u00a0g');
    expect(vessel('Only name', 0)).toBe('Only name');
  });

  it('writes TDS and extraction yield as the brew card does: in the numbers of the language, each with "%"', () => {
    showEveryField();
    brew.brew_beverage_quantity = 36.4;
    brew.tds = 9.8;
    const tdsEy = (extractionYield: string) =>
      rows(
        brewShareCard(
          source({
            texts: { ...TEXTS, extractionYield },
            formatNumber: (value) => String(value).replace('.', ','),
          }),
        ),
      ).find(([label]) => label === 'BREW_DATA_TDS_EY')?.[1];

    expect(tdsEy('21.89')).toBe('9,8\u00a0%\u00a0· 21,89\u00a0%');
    // A yield the brew cannot work out leaves TDS alone.
    expect(tdsEy('')).toBe('9,8\u00a0%');
  });

  it('shows the mill speed alone when the grind setting is empty', () => {
    brew.mill_speed = 800;

    expect(rows()).toContain(['BREW_DATA_GRIND_SIZE', '@ 800']);
  });

  it('adds the bean feed with its word where it is shown and not 0', () => {
    const grind = (visible = true) => {
      settings.visible_list_view_parameters.mill_feed = visible;
      const card = brewShareCard(
        source({ texts: { ...TEXTS, millFeed: 'feed 60' } }),
      );
      return rows(card).find(
        ([label]) => label === 'BREW_DATA_GRIND_SIZE',
      )?.[1];
    };
    brew.mill_feed = 60;
    expect(grind()).toBe('feed 60');

    brew.grind_size = '300';
    brew.mill_speed = 800;
    expect(grind()).toBe('300 @ 800 · feed 60');
    expect(grind(false)).toBe('300 @ 800');

    brew.mill_feed = 0;
    expect(grind()).toBe('300 @ 800');
  });

  it('shows the bean feed with the settings or a method stored before the field', () => {
    brew.grind_size = '300';
    brew.mill_speed = 800;
    brew.mill_feed = 60;
    const grind = (own: boolean) => {
      const storedSettings = jsonCopy(new Settings());
      const storedMethod = jsonCopy(preparation);
      for (const stored of [storedSettings, storedMethod]) {
        Reflect.deleteProperty(
          stored.visible_list_view_parameters,
          'mill_feed',
        );
      }
      settings.initializeByObject(storedSettings);
      preparation.initializeByObject(storedMethod);
      preparation.use_custom_parameters = own;
      return rows(
        brewShareCard(source({ texts: { ...TEXTS, millFeed: 'feed 60' } })),
      );
    };

    for (const own of [false, true]) {
      expect(grind(own))
        .withContext(own ? 'own fields' : 'settings')
        .toContain(['BREW_DATA_GRIND_SIZE', '300 @ 800 · feed 60']);
    }
  });

  it('names the burrs after the grind size where the brew shows them', () => {
    brew.grind_size = '7.5';
    brew.mill_speed = 1200;

    expect(rows(brewShareCard(source({ burrName: 'SSP MP' })))).toContain([
      'BREW_DATA_GRIND_SIZE',
      '7.5 · SSP MP @ 1200',
    ]);
    expect(rows(brewShareCard(source({ burrName: '' })))).toContain([
      'BREW_DATA_GRIND_SIZE',
      '7.5 @ 1200',
    ]);
  });

  it('follows the parameters of the preparation when it has its own', () => {
    preparation.use_custom_parameters = true;
    preparation.visible_list_view_parameters.mill = false;
    preparation.visible_list_view_parameters.brew_time = false;
    preparation.visible_list_view_parameters.coffee_first_drip_time = true;
    brew.coffee_first_drip_time = 8;

    expect(rows()).toEqual([
      ['BREW_DATA_PREPARATION_METHOD', 'V60'],
      ['BREW_DATA_IN_OUT_BR', '18\u00a0g / 300\u00a0g (1 / 16.67)'],
      ['BREW_DATA_COFFEE_FIRST_DRIP_TIME', '00:08'],
    ]);
  });

  it('leaves the first drip out of a filter brew without own parameters', () => {
    brew.coffee_first_drip_time = 8;

    expect(rows().map(([label]) => label)).not.toContain(
      'BREW_DATA_COFFEE_FIRST_DRIP_TIME',
    );
  });

  it('never shows place, price or purchase date, also when they are set', () => {
    showEveryField();
    brew.coordinates = {
      ...brew.coordinates,
      latitude: 52.520008,
      longitude: 13.404954,
    };
    bean.cost = 17.9;
    bean.buyDate = '2027-01-05';
    bean.url = 'https://shop.example/bean';

    const card = JSON.stringify(brewShareCard(source()));

    for (const secret of ['52.52', '13.40', '17.9', '2027-01-05', 'shop.']) {
      expect(card).not.toContain(secret);
    }
  });

  it('offers the note but starts without it when the brew card hides it', () => {
    brew.note = 'Brewed for Anna';

    const card = brewShareCard(source());

    expect(card.note).toBe('Brewed for Anna');
    expect(card.noteShown).toBeFalse();
  });

  it('shows the rating as stars, a custom one as a number, none when hidden', () => {
    brew.rating = 4;
    expect(brewShareCard(source()).rating).toEqual({ stars: 4 });

    brew.rating = 3.5;
    expect(brewShareCard(source()).rating).toEqual({ stars: 3.5 });

    brew.rating = 7.556;
    expect(brewShareCard(source({ customRatingMax: 10 })).rating).toEqual({
      value: '7.56/10',
      number: '7.56',
      max: 10,
    });

    settings.visible_list_view_parameters.rating = false;
    expect(brewShareCard(source()).rating).toBeUndefined();

    settings.visible_list_view_parameters.rating = true;
    brew.rating = 0;
    expect(brewShareCard(source()).rating).toBeUndefined();
  });

  describe('description', () => {
    const translations: Record<string, Record<string, string>> = {
      en: {
        'SHARE_CARD.DESCRIPTION': 'Image of the brew: {{content}}',
        'A11Y.STARS': '{{name}}: {{rating}} of {{max}} stars',
        'A11Y.HAS_GRAPH_CURVES': 'With graph: {{curves}}',
        BREW_DATA_RATING: 'Rating',
        BREW_DATA_NOTES: 'Notes',
        BREW_DATA_PREPARATION_METHOD: 'Preparation method',
        BREW_DATA_MILL: 'Grinder',
        BREW_DATA_IN_OUT_BR: 'In/Out (BR)',
        BREW_DATA_TIME: 'Time',
        POPOVER_BEST_BREW: 'Best brew',
        POPOVER_BREWS_OPTION_TOGGLE_FAVOURITE: 'Favourite',
        FROZEN_BEANS: 'Frozen',
        'A11Y.UNFROZEN': 'Unfrozen',
        'TAKEOVER.SHARE_IMAGE_SOURCE_SCREEN_READER':
          'Added from the app {{appName}}',
      },
      de: {
        'SHARE_CARD.DESCRIPTION': 'Bild der Brühung: {{content}}',
        'A11Y.STARS': '{{name}}: {{rating}} von {{max}} Sternen',
        'A11Y.HAS_GRAPH_CURVES': 'Mit Graph: {{curves}}',
        'A11Y.RATING_OF': '{{name}}: {{rating}} von {{max}}',
        BREW_DATA_RATING: 'Bewertung',
        BREW_DATA_NOTES: 'Notizen',
        BREW_DATA_PREPARATION_METHOD: 'Zubereitungsmethode',
        BREW_DATA_MILL: 'Mühle',
        BREW_DATA_IN_OUT_BR: 'In/Out (BR)',
        BREW_DATA_TIME: 'Zeit',
      },
    };
    const translate =
      (language: string): AppText =>
      (key, params = {}) =>
        Object.entries(params).reduce(
          (text, [name, value]) =>
            text.replace(`{{${name}}}`, String(value as string | number)),
          translations[language][key] ?? key,
        );

    beforeEach(() => {
      brew.rating = 4;
      brew.note = 'Sweet';
    });

    it('reads everything on the picture in its order', () => {
      expect(
        describeBrewShareCard(
          brewShareCard(source()),
          { note: true, curves: ['Weight', 'Pressure'] },
          translate('en'),
        ),
      ).toBe(
        'Image of the brew: 15.01.2027 09:20. Yirgacheffe (Tonino). ' +
          'Rating: 4 of 5 stars. Preparation method: V60. Grinder: Comandante. ' +
          'In/Out (BR): 18\u00a0g / 300\u00a0g (1 / 16.67). Time: 02:47. Notes: Sweet. ' +
          'With graph: Weight, Pressure. BeanConqueror',
      );
    });

    it('names the marks of the brew card where the picture shows them', () => {
      brew.best_brew = true;
      brew.favourite = true;
      bean.frozenDate = '2027-01-01';
      bean.unfrozenDate = '2027-01-10';
      brew.customInformation.imported = {
        source: 'gaggiuino',
        sourceName: 'Gaggiuino',
        schema: 1,
      };

      expect(
        describeBrewShareCard(
          brewShareCard(source()),
          { note: false, curves: [] },
          translate('en'),
        ),
      ).toMatch(
        /^Image of the brew: Best brew\. Favourite\. 15\.01\.2027 09:20\. Unfrozen\. Yirgacheffe \(Tonino\)\. Rating: 4 of 5 stars\. Added from the app Gaggiuino\. Preparation method/,
      );
    });

    it('leaves out the note and the graph when they are not on the picture, in German', () => {
      bean.roaster = '';
      brew.rating = 7.5;

      expect(
        describeBrewShareCard(
          brewShareCard(source({ customRatingMax: 10 })),
          { note: false, curves: [] },
          translate('de'),
        ),
      ).toBe(
        'Bild der Brühung: 15.01.2027 09:20. Yirgacheffe. Bewertung: 7.5 von 10. ' +
          'Zubereitungsmethode: V60. Mühle: Comandante. ' +
          'In/Out (BR): 18\u00a0g / 300\u00a0g (1 / 16.67). Zeit: 02:47. BeanConqueror',
      );
    });
  });

  it('writes the brew temperature with its unit', () => {
    brew.brew_temperature = 93.5;

    expect(rows()).toContain(['BREW_DATA_BREW_TEMPERATURE', '93.5\u00a0°C']);
  });

  describe('a lone half cell', () => {
    const row = (labelKey: string, wide = false) => ({
      labelKey,
      value: labelKey,
      wide,
    });
    const widths = (rows: ReturnType<typeof row>[]) =>
      wideLoneCells(rows).map((cell) => cell.wide);

    it('takes the whole width when its neighbour would stay empty', () => {
      expect(widths([row('a'), row('b'), row('c')])).toEqual([
        false,
        false,
        true,
      ]);
      expect(widths([row('a'), row('b', true), row('c'), row('d')])).toEqual([
        true,
        true,
        false,
        false,
      ]);
    });

    it('leaves pairs and wide cells as they are', () => {
      expect(widths([row('a'), row('b'), row('c', true)])).toEqual([
        false,
        false,
        true,
      ]);
      expect(widths([])).toEqual([]);
    });
  });
});
