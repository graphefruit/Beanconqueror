import { IBean } from '../../../interfaces/bean/iBean';
import { IBeanRoastInformation } from '../../../interfaces/bean/iBeanRoastInformation';
import { IGreenBean } from '../../../interfaces/green-bean/iGreenBean';
import { weightLoss } from '../../beans/bean-rules';
import {
  copiedCount,
  copyList,
  development,
  fillFromLast,
  frozenPart,
  greenFree,
  lastRoast,
  lastRoastTexts,
  newRoastDraft,
  portionNumbers,
  roastDayText,
  RoastDraft,
  roastDraftOf,
  roastedBean,
} from '../roast-rules';

const ROAST: IBeanRoastInformation = {
  drop_temperature: 212.5,
  roast_length: 580,
  roaster_machine: 'nano',
  green_bean_weight: 120,
  outside_temperature: 21,
  humidity: 48,
  bean_uuid: 'kenya',
  first_crack_minute: 475,
  first_crack_temperature: 196,
  second_crack_minute: 560,
  second_crack_temperature: 205,
};

/** A roasted bean with the fields the rules read. */
const stamped = (uuid: string, unix_timestamp: number) =>
  ({ uuid, unix_timestamp }) as IBean['config'];

function bean(
  uuid: string,
  fields: Partial<IBean> = {},
  roast: Partial<IBeanRoastInformation> | null = {},
): IBean {
  return {
    config: { uuid, unix_timestamp: 1 },
    name: 'Kenya Kiambu',
    weight: 101,
    roastingDate: '2026-12-10T08:00:00.000Z',
    bean_roasting_type: 'FILTER',
    roast_range: 2,
    roast: 'CITY_ROAST',
    roast_custom: '',
    note: 'bright',
    frozenGroupId: '',
    bean_roast_information: roast === null ? null : { ...ROAST, ...roast },
    ...fields,
  } as IBean;
}

const GREEN = {
  config: { uuid: 'kenya', unix_timestamp: 1 },
  name: 'Kenya Kiambu',
  note: 'from the importer',
  bean_information: [
    {
      country: 'Kenya',
      region: 'Kiambu',
      variety: 'SL28',
      processing: 'washed',
      harvest_time: '2025/26',
      percentage: 100,
    },
  ],
  cupping_points: '86',
  ean_article_number: '123',
  url: 'https://example.com',
  decaffeinated: false,
  aromatics: 'Blackcurrant',
  cost: 54,
  weight: 3000,
} as unknown as IGreenBean;

describe('roast rules', () => {
  it('reads the weight loss in percent, only when both weights are known and it lost', () => {
    expect(weightLoss(120, 101)).toBeCloseTo(15.83, 2);
    expect(weightLoss(120, 120)).toBe(0);
    expect(weightLoss(120, 130)).toBeNull();
    expect(weightLoss(0, 101)).toBeNull();
    expect(weightLoss(120, 0)).toBeNull();
  });

  it('reads the development after the first crack', () => {
    expect(development(580, 475)).toEqual({ seconds: 105, percent: 18 });
    expect(development(580, 580)).toBeNull();
    expect(development(null, 475)).toBeNull();
    expect(development(580, null)).toBeNull();
  });

  it('counts the stored weight of the edited roast as free', () => {
    expect(greenFree(3000, 600, 0)).toBe(2400);
    expect(greenFree(3000, 600, 120)).toBe(2520);
    expect(greenFree(0, 600, 120)).toBeNull();
  });

  it('has nothing free, never less, once more was roasted than recorded', () => {
    expect(greenFree(1000, 1200, 0)).toBe(0);
    expect(greenFree(1000, 1200, 100)).toBe(0);
    expect(greenFree(1000, 1200, 300)).toBe(100);
  });

  describe('frozen portions', () => {
    // The bag left open is stored first and keeps the group, without a
    // frozen id; the portions are made later. Older portions may lack a
    // freeze date, but always have an id.
    const beans = [
      bean(
        'open',
        { frozenGroupId: 'bag' },
        { green_bean_weight: 20, humidity: 70 },
      ),
      bean(
        'a',
        { frozenGroupId: 'bag', frozenId: 'K1', config: stamped('a', 2) },
        { green_bean_weight: 40 },
      ),
      bean('other', {}, { green_bean_weight: 500 }),
      bean(
        'c',
        { frozenGroupId: 'bag', frozenId: 'K3', config: stamped('c', 3) },
        null,
      ),
      bean(
        'b',
        { frozenGroupId: 'bag', frozenId: 'K2', config: stamped('b', 2) },
        { green_bean_weight: 40 },
      ),
    ];

    it('numbers the portions in the order they were made, without the open bag', () => {
      expect(frozenPart(beans, beans[4])).toEqual({
        part: 2,
        parts: 3,
        green: 100,
      });
      expect(frozenPart(beans, beans[1])?.part).toBe(1);
      expect(frozenPart(beans, beans[3])?.part).toBe(3);
      expect(frozenPart(beans, beans[2])).toBeNull();
    });

    it('gives the open bag the roast and its portions, but no number', () => {
      expect(frozenPart(beans, beans[0])).toEqual({
        part: null,
        parts: 3,
        green: 100,
      });
    });

    it('has no portions for a group without a frozen bean', () => {
      const unfrozen = [
        bean('x', { frozenGroupId: 'bag' }),
        bean('y', { frozenGroupId: 'bag' }),
      ];

      expect(frozenPart(unfrozen, unfrozen[0])).toBeNull();
    });

    it('numbers each bag once over the stored beans: thawed portions keep their place, one second goes by stored order', () => {
      const portion = (uuid: string, group: string, fields = {}) =>
        bean(uuid, {
          frozenGroupId: group,
          frozenId: `F-${uuid}`,
          frozenDate: '2026-12-11T00:00:00.000Z',
          config: stamped(uuid, 5),
          ...fields,
        });
      const stored = [
        bean('open', { frozenGroupId: 'bag' }),
        portion('z', 'bag', {
          unfrozenDate: '2026-12-12T00:00:00.000Z',
        }),
        portion('a', 'bag'),
        portion('m', 'bag'),
        portion('later', 'bag', { config: stamped('later', 4) }),
        portion('other', 'second'),
        bean('alone', { frozenId: 'F-alone' }),
      ];

      expect([...portionNumbers(stored)]).toEqual([
        ['later', 1],
        ['z', 2],
        ['a', 3],
        ['m', 4],
        ['other', 1],
      ]);
      expect(frozenPart(stored, stored[2])?.part).toBe(3);
    });
  });

  describe('the last roast', () => {
    const beans = [
      bean('first', { config: { uuid: 'first', unix_timestamp: 5 } }),
      bean(
        'bought',
        { config: { uuid: 'bought', unix_timestamp: 9 } },
        { bean_uuid: '' },
      ),
      bean(
        'latest',
        { config: { uuid: 'latest', unix_timestamp: 7 } },
        { roast_length: 600 },
      ),
    ];

    it('is the roasted bean stored last', () => {
      expect(lastRoast(beans)?.config.uuid).toBe('latest');
      expect(lastRoast([])).toBeUndefined();
    });

    it('is the last roast of the green bean being roasted, else the last of any', () => {
      const other = bean(
        'other',
        { config: { uuid: 'other', unix_timestamp: 20 } },
        { bean_uuid: 'peru' },
      );

      expect(lastRoast([...beans, other], 'kenya')?.config.uuid).toBe('latest');
      expect(lastRoast([...beans, other], 'peru')?.config.uuid).toBe('other');
      expect(lastRoast([...beans, other], 'never')?.config.uuid).toBe('other');
      expect(lastRoast([...beans, other], '')?.config.uuid).toBe('other');
    });

    it('goes by the roast date first, so a portion frozen later from an older roast is not it', () => {
      const portion = bean('portion', {
        config: { uuid: 'portion', unix_timestamp: 99 },
        roastingDate: '2026-11-01T08:00:00.000Z',
      });

      expect(lastRoast([...beans, portion])?.config.uuid).toBe('latest');
    });

    it('fills only empty times and temperatures and counts what it took and kept', () => {
      const last = lastRoastTexts(ROAST, 'de');
      expect(last).toEqual({
        roast_length: '9:40',
        drop_temperature: '212,5',
        first_crack_minute: '7:55',
        first_crack_temperature: '196',
        second_crack_minute: '9:20',
        second_crack_temperature: '205',
      });
      const draft: RoastDraft = {
        ...newRoastDraft('2026-12-16', 'nano'),
        roast_length: '10:00',
        drop_temperature: '212,5',
        weight: '101',
      };
      const fill = fillFromLast(draft, last);

      expect(fill.taken).toBe(4);
      expect(fill.kept).toBe(1);
      expect(fill.draft).toEqual({
        ...draft,
        ...last,
        roast_length: '10:00',
      });
      expect(fillFromLast(fill.draft, last).taken).toBe(0);
    });

    it('has nothing to take over from a roast without times and temperatures', () => {
      expect(lastRoastTexts(null, 'en')).toBeNull();
      expect(
        lastRoastTexts(
          {
            ...ROAST,
            roast_length: 0,
            drop_temperature: 0,
            first_crack_minute: 0,
            first_crack_temperature: 0,
            second_crack_minute: 0,
            second_crack_temperature: 0,
          },
          'en',
        ),
      ).toBeNull();
      const some = lastRoastTexts(
        { ...ROAST, roast_length: 0, drop_temperature: 0 },
        'en',
      );
      expect(fillFromLast(newRoastDraft('', ''), some).taken).toBe(4);
    });
  });

  describe('the draft of a stored roast', () => {
    it('shows the stored values as the fields hold them and stores them unchanged', () => {
      const stored = bean('roast');
      const draft = roastDraftOf(stored, 'de');

      expect(draft).toEqual(
        jasmine.objectContaining({
          roaster_machine: 'nano',
          roast_length: '9:40',
          drop_temperature: '212,5',
          green_bean_weight: '120',
          weight: '101',
          humidity: '48',
          bean_roasting_type: 'FILTER',
        }),
      );
    });
  });

  it('shows a room temperature below zero and no other value below it', () => {
    const stored = bean(
      'cold',
      { bean_roasting_type: 'UNKNOWN' as IBean['bean_roasting_type'] },
      { outside_temperature: -5.5, humidity: -1 },
    );
    const draft = roastDraftOf(stored, 'de');

    expect(draft.outside_temperature).toBe('-5,5');
    expect(draft.humidity).toBe('');
    expect(draft.bean_roasting_type).toBe('');
  });

  it('reads a bean without roast information as an empty roast', () => {
    const stored = bean('bought', {}, null);
    const draft = roastDraftOf(stored, 'en');

    expect(draft.roast_length).toBe('');
    expect(draft.roaster_machine).toBe('');
  });
});

describe('the roasted bean of a recorded roast', () => {
  const draft: RoastDraft = {
    ...newRoastDraft('2026-12-16T09:00:00.000Z', 'nano'),
    green_bean_weight: '120',
    weight: '101',
    roast_length: '9:40',
    first_crack_minute: '7:55',
    drop_temperature: '212',
    bean_roasting_type: 'FILTER',
    roast_range: 2,
    roast: 'CITY_ROAST',
    roast_custom: 'left over',
    note: 'this roast',
  };

  it('copies the green bean as today and the roast; the note is the note of this roast', () => {
    const roasted = roastedBean(GREEN, draft);

    expect(roasted).toEqual({
      name: 'Kenya Kiambu',
      bean_information: GREEN.bean_information,
      cupping_points: '86',
      ean_article_number: '123',
      url: 'https://example.com',
      decaffeinated: false,
      aromatics: 'Blackcurrant',
      beanMix: 'SINGLE_ORIGIN' as IBean['beanMix'],
      roaster: '',
      roastingDate: '2026-12-16T09:00:00.000Z',
      weight: 101,
      bean_roasting_type: 'FILTER' as IBean['bean_roasting_type'],
      roast_range: 2,
      roast: 'CITY_ROAST' as IBean['roast'],
      roast_custom: '',
      // Changed on purpose: the old form took the green bean's note.
      note: 'this roast',
      bean_roast_information: {
        roaster_machine: 'nano',
        roast_length: 580,
        drop_temperature: 212,
        first_crack_minute: 475,
        first_crack_temperature: 0,
        second_crack_minute: 0,
        second_crack_temperature: 0,
        outside_temperature: 0,
        humidity: 0,
        green_bean_weight: 120,
        bean_uuid: 'kenya',
      },
    });
    expect(roasted.bean_information).not.toBe(GREEN.bean_information);
  });

  it('keeps a custom roast name only for a custom roast and an unknown category', () => {
    const roasted = roastedBean(GREEN, {
      ...draft,
      roast: 'CUSTOM_ROAST',
      bean_roasting_type: '',
    });
    expect(roasted.roast_custom).toBe('left over');
    expect(roasted.bean_roasting_type as string).toBe('UNKNOWN');
  });

  it('reads the typed weights with the grouping of the language', () => {
    const roasted = roastedBean(
      GREEN,
      { ...draft, green_bean_weight: '1.250', weight: '1.040,5' },
      'de',
    );

    expect([
      roasted.weight,
      roasted.bean_roast_information?.green_bean_weight,
    ]).toEqual([1040.5, 1250]);
  });

  it('lists what the roasted bean gets, and counts what has a value', () => {
    const formats = {
      date: (date: string) => `date ${date.slice(0, 10)}`,
      grams: (grams: number) => `${grams} g`,
      number: (value: number) => String(value),
    };
    const rows = copyList(roastedBean(GREEN, draft), formats);

    expect(rows).toEqual([
      { label: 'BEAN_DATA_NAME', text: 'Kenya Kiambu' },
      { label: 'BEAN_DATA_ROASTING_DATE', text: 'date 2026-12-16' },
      {
        label: 'BEAN_DATA_WEIGHT',
        text: '101 g',
        note: 'BEAN_DATA_WEIGHT_AFTER_ROASTING',
      },
      { label: 'BEAN_DATA_ROASTING_TYPE', key: 'BEAN_ROASTING_TYPE_FILTER' },
      {
        label: 'BEAN_DATA_ROAST_NAME',
        key: 'ROAST_COPY_DEGREE',
        params: { value: '2' },
      },
      { label: 'BEAN_DATA_ROAST_NAME_TYPE', key: 'ROAST_TYPE_CITY_ROAST' },
      { label: 'BEAN_DATA_MIX', key: 'BEAN_MIX_SINGLE_ORIGIN' },
      {
        label: 'BEAN_SORT_INFORMATION',
        pieces: ['Kenya', 'Kiambu', 'SL28', 'washed', '2025/26'],
      },
      { label: 'BEAN_DATA_AROMATICS', text: 'Blackcurrant' },
      { label: 'NOTES', text: 'this roast', note: 'ROAST_COPY_NOTE_STAYS' },
      { label: 'BEAN_DATA_CUPPING_POINTS', text: '86' },
      { label: 'BEAN_DATA_DECAFFEINATED', key: 'NO' },
      { label: 'BEAN_DATA_URL', text: 'https://example.com' },
      { label: 'BEAN_DATA_EAN', text: '123' },
    ]);
    expect(copiedCount(rows)).toBe(14);

    const empty = copyList(
      { roast: 'CUSTOM_ROAST' as IBean['roast'], decaffeinated: true },
      formats,
    );
    expect(empty[4]).toEqual({ label: 'BEAN_DATA_ROAST_NAME', text: '' });
    expect(empty[5]).toEqual({
      label: 'BEAN_DATA_ROAST_NAME_TYPE',
      text: '',
    });
    expect(empty[11]).toEqual({
      label: 'BEAN_DATA_DECAFFEINATED',
      key: 'YES',
    });
    expect(copiedCount(empty)).toBe(2);
  });

  it('names the day of a roast without its year, as the language writes it', () => {
    expect(roastDayText('2026-12-10T09:00:00.000Z', 'de')).toBe('10.12.');
    expect(roastDayText('2026-12-10T09:00:00.000Z', 'en')).toBe('12/10');
    expect(roastDayText('', 'de')).toBe('');
    expect(roastDayText('x', 'de')).toBe('');
  });
});
