import { Bean } from '../../../classes/bean/bean';
import { IBean } from '../../../interfaces/bean/iBean';
import {
  contradictions,
  declinedAfter,
  declinedBagEntry,
  declinedNameEntry,
  declinedOfBags,
  packSuggestions,
} from '../pack-suggestion-rules';

const bean = (uuid: string, frozenGroupId = '') =>
  ({ config: { uuid, unix_timestamp: 0 }, frozenGroupId }) as Pick<
    IBean,
    'config' | 'frozenGroupId'
  >;

describe('pack-suggestion-rules', () => {
  it('names a bag by its portions, else by its bean', () => {
    expect(declinedBagEntry(bean('a'))).toBe('bag:a');
    expect(declinedBagEntry(bean('a', 'portions'))).toBe('bag:portions');
  });

  it('knows a declined bag also after it was split in portions', () => {
    const declined = ['name:kiambu', 'bag:a', 'bag:portions', 'bag:b'];

    expect(
      declinedOfBags(declined, [bean('a', 'portions'), bean('c', 'portions')]),
    ).toEqual(['bag:a', 'bag:portions']);
  });

  it('keeps names, adds an entry once and drops bags that are gone', () => {
    expect(
      declinedAfter(
        ['name:kiambu', 'bag:gone', 'bag:a', 'bag:b'],
        { added: ['bag:a', 'bag:c', 'bag:c'], removed: ['bag:b'] },
        [bean('a'), bean('b'), bean('c')],
      ),
    ).toEqual(['name:kiambu', 'bag:a', 'bag:c']);
  });
});

describe('bags of the same name and roaster', () => {
  const stored = (
    uuid: string,
    fields: Record<string, unknown> = {},
  ): IBean => {
    const bean = new Bean();
    Object.assign(
      bean,
      { name: 'Kiambu AA', roaster: 'Rösterei Nord' },
      fields,
    );
    bean.config.uuid = uuid;
    return JSON.parse(JSON.stringify(bean)) as IBean;
  };
  const suggested = (beans: readonly IBean[], declined: string[] = []) =>
    packSuggestions(beans, declined).map(({ beans: same }) =>
      same.map(({ config }) => config.uuid).join(' '),
    );
  const pair = (second: Record<string, unknown>, first = {}) =>
    suggested([stored('a', first), stored('b', second)]);
  const country = (...countries: unknown[]) => ({
    bean_information: countries.map((each) => ({ country: each })),
  });

  it('are found however spaces, dashes, accents and umlauts are written', () => {
    for (const [name, roaster] of [
      ['  kiambu   aa ', 'Roesterei-Nord'],
      ['KIAMBU–AA', 'RÖSTEREI NORD'],
      ['Kiámbu AA', 'Ro\u0308sterei Nord'],
    ]) {
      expect(pair({ name, roaster })).withContext(name).toEqual(['a b']);
    }
    expect(pair({ name: 'L’Espresso 7' }, { name: "L'Espresso 7" })).toEqual([
      'a b',
    ]);
  });

  it('are not found where they are only alike, or say no roaster', () => {
    expect(pair({ name: 'Kiambu' })).toEqual([]);
    expect(pair({ name: 'Kiambu AA 11/26' })).toEqual([]);
    expect(pair({ roaster: 'Rösterei Süd' })).toEqual([]);
    for (const roaster of ['', '  ', null]) {
      expect(pair({ roaster }, { roaster })).toEqual([]);
    }
    expect(pair({ name: null }, { name: null })).toEqual([]);
    expect(pair({ name: 7 }, { name: '7' })).toEqual(['a b']);
  });

  it('are none once they contradict each other, and a missing value does not', () => {
    expect(pair({ decaffeinated: true })).toEqual([]);
    expect(
      pair(
        { bean_roasting_type: 'FILTER' },
        { bean_roasting_type: 'ESPRESSO' },
      ),
    ).toEqual([]);
    expect(
      pair({ bean_roasting_type: 'FILTER' }, { bean_roasting_type: 'UNKNOWN' }),
    ).toEqual(['a b']);
    expect(pair(country('Kenia'), country('Peru'))).toEqual([]);
    expect(pair(country('Kenia'), country('Kenia', 'Peru'))).toEqual([]);
    expect(pair(country('Peru', 'kenia '), country('Kenia', 'Peru'))).toEqual([
      'a b',
    ]);
    for (const empty of [
      country(''),
      country(null),
      { bean_information: null },
    ]) {
      expect(pair(empty, country('Kenia'))).toEqual(['a b']);
    }
  });

  it('name what contradicts', () => {
    expect(
      contradictions([
        stored('a', { bean_roasting_type: 'FILTER', ...country('Kenia') }),
        stored('b', {
          decaffeinated: true,
          bean_roasting_type: 'OMNI',
          ...country('Peru'),
        }),
      ]),
    ).toEqual([
      'BEAN_DATA_DECAFFEINATED',
      'BEAN_DATA_ROASTING_TYPE',
      'BEAN_DATA_COUNTRY',
    ]);
  });

  it('are two bags at least, one of them in stock, and not on one card yet', () => {
    const portion = { frozenGroupId: 'bag' };
    expect(suggested([stored('a', portion), stored('b', portion)])).toEqual([]);
    expect(
      suggested([stored('a', portion), stored('b', portion), stored('c')]),
    ).toEqual(['a b c']);
    expect(pair({ finished: true }, { finished: true })).toEqual([]);
    expect(pair({ finished: true })).toEqual(['a b']);
    expect(pair({ packGroupId: 'one' }, { packGroupId: 'one' })).toEqual([]);
    expect(pair({ packGroupId: 'one' }, { packGroupId: 'two' })).toEqual([
      'a b',
    ]);
    expect(pair({ bean_roast_information: { bean_uuid: 'green' } })).toEqual(
      [],
    );
  });

  it('stay away once the name or a bag was declined, also split since', () => {
    const beans = [stored('a'), stored('b')];
    const [{ key }] = packSuggestions(beans, []);
    expect(suggested(beans, [declinedNameEntry(key)])).toEqual([]);
    expect(suggested(beans, ['bag:b'])).toEqual([]);
    expect(
      suggested(
        [
          stored('a'),
          stored('b', { frozenGroupId: 'split' }),
          stored('b2', { frozenGroupId: 'split' }),
        ],
        ['bag:b'],
      ),
    ).toEqual([]);
    expect(suggested([...beans, stored('c')], ['bag:b'])).toEqual(['a c']);
  });

  it('are found among 1,000 beans in one pass', () => {
    const beans = Array.from({ length: 1000 }, (_each, at) =>
      stored(`${at}`, { name: `Kiambu ${at % 400}`, ...country('Kenia') }),
    );
    const start = performance.now();
    expect(packSuggestions(beans, []).length).toBe(400);
    // Each bean is read once; the limit leaves room for a loaded computer.
    expect(performance.now() - start).toBeLessThan(250);
  });
});
