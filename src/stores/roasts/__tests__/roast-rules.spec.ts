import { IBean } from '../../../interfaces/bean/iBean';
import { IBeanRoastInformation } from '../../../interfaces/bean/iBeanRoastInformation';
import { IGreenBean } from '../../../interfaces/green-bean/iGreenBean';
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
  proportionalCost,
  restoredRoasts,
  roastBefore,
  RoastDraft,
  roastDraftOf,
  roastedBean,
  roastEditOf,
  roastEdits,
  weightLoss,
} from '../roast-rules';

const SHARED = {
  drop_temperature: 212.5,
  roast_length: 580,
  roaster_machine: 'nano',
  outside_temperature: 21,
  humidity: 48,
  first_crack_minute: 475,
  first_crack_temperature: 196,
  second_crack_minute: 560,
  second_crack_temperature: 205,
};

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

  it('suggests the part of the green bean cost the roast used', () => {
    expect(proportionalCost({ cost: 54, weight: 3000 }, 120)).toBe(2.16);
    expect(proportionalCost({ cost: 10, weight: 3 }, 1)).toBe(3.33);
    expect(proportionalCost({ cost: 0, weight: 3000 }, 120)).toBe(0);
    expect(proportionalCost({ cost: 54, weight: 0 }, 120)).toBe(0);
    expect(proportionalCost({ cost: 54, weight: 3000 }, 0)).toBe(0);
  });

  it('counts the stored weight of the edited roast as free', () => {
    expect(greenFree(3000, 600, 0)).toBe(2400);
    expect(greenFree(3000, 600, 120)).toBe(2520);
    expect(greenFree(0, 600, 120)).toBeNull();
  });

  describe('frozen portions', () => {
    const beans = [
      bean(
        'a',
        { frozenGroupId: 'bag' },
        { green_bean_weight: 40, humidity: 70 },
      ),
      bean('other', {}, { green_bean_weight: 500 }),
      bean('b', { frozenGroupId: 'bag' }, { green_bean_weight: 40 }),
      bean('c', { frozenGroupId: 'bag' }, null),
    ];

    it('names the portion and the green weight of the whole roast', () => {
      expect(frozenPart(beans, beans[2])).toEqual({
        part: 2,
        parts: 3,
        green: 80,
      });
      expect(frozenPart(beans, beans[1])).toBeNull();
    });

    it('changes the shared roast fields of all portions, weights only of the edited one', () => {
      const edit = {
        shared: { ...SHARED, roast_length: 600, roaster_machine: 'other' },
        green_bean_weight: 45,
        weight: 38,
      };
      const [a, b, c] = roastEdits(beans, 'b', edit);

      expect(b.config.uuid).toBe('b');
      expect(b.bean_roast_information).toEqual({
        ...ROAST,
        roast_length: 600,
        roaster_machine: 'other',
        green_bean_weight: 45,
      });
      expect(b.weight).toBe(38);
      expect(a.bean_roast_information.green_bean_weight).toBe(40);
      expect(a.bean_roast_information.roast_length).toBe(600);
      // What the edit left as it was stays as each portion has it.
      expect(a.bean_roast_information.humidity).toBe(70);
      expect(a.weight).toBe(101);
      // A portion stored without roast information gets the shared fields.
      expect(c.bean_roast_information.roaster_machine).toBe('other');
      expect(beans[2].bean_roast_information.roast_length).toBe(580);
    });

    it('puts back the roasts as they were', () => {
      const before = roastBefore(beans, 'a');
      const changed = roastEdits(beans, 'a', {
        shared: { ...SHARED, humidity: 70 },
        green_bean_weight: 1,
        weight: 1,
      });
      expect(restoredRoasts(changed, before)).toEqual(
        beans.filter((entry) => entry.frozenGroupId),
      );
      expect(roastBefore(beans, 'none')).toEqual([]);
      expect(
        roastEdits(beans, 'none', {
          shared: SHARED,
          green_bean_weight: 0,
          weight: 0,
        }),
      ).toEqual([]);
      expect(restoredRoasts([], before)).toEqual([]);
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
      expect(fill.draft).toEqual({ ...draft, ...last, roast_length: '10:00' });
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
      const edit = roastEditOf(draft, stored, 'de');
      expect(edit).toEqual({
        shared: SHARED,
        green_bean_weight: 120,
        weight: 101,
      });
    });

    it('keeps stored values the fields cannot show, while they are not typed over', () => {
      const stored = bean(
        'odd',
        {
          weight: 100.123,
          bean_roasting_type: 'UNKNOWN' as IBean['bean_roasting_type'],
        },
        { roast_length: 580.4, outside_temperature: -5 },
      );
      const draft = roastDraftOf(stored, 'en');
      expect(draft.outside_temperature).toBe('');
      expect(draft.bean_roasting_type).toBe('');
      const edit = roastEditOf(draft, stored, 'en');

      expect(edit.shared.roast_length).toBe(580.4);
      expect(edit.shared.outside_temperature).toBe(-5);
      expect(edit.weight).toBe(100.123);

      const typed = roastEditOf(
        {
          ...draft,
          roast_length: '10:00',
          outside_temperature: '4,5',
          weight: '',
        },
        stored,
        'en',
      );
      expect(typed.shared.roast_length).toBe(600);
      expect(typed.shared.outside_temperature).toBe(4.5);
      expect(typed.weight).toBe(0);
    });

    it('reads a bean without roast information as an empty roast', () => {
      const stored = bean('bought', {}, null);
      const draft = roastDraftOf(stored, 'en');

      expect(draft.roast_length).toBe('');
      expect(draft.roaster_machine).toBe('');
      expect(roastEditOf(draft, stored, 'en').shared.drop_temperature).toBe(0);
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
      const roasted = roastedBean(GREEN, draft, 'en');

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
        cost: 2.16,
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
      const roasted = roastedBean(
        GREEN,
        { ...draft, roast: 'CUSTOM_ROAST', bean_roasting_type: '' },
        'en',
      );
      expect(roasted.roast_custom).toBe('left over');
      expect(roasted.bean_roasting_type as string).toBe('UNKNOWN');
    });

    it('lists what the roasted bean gets, and counts what has a value', () => {
      const formats = {
        date: (date: string) => `date ${date.slice(0, 10)}`,
        grams: (grams: number) => `${grams} g`,
        cost: (cost: number) => `${cost} €`,
        number: (value: number) => String(value),
      };
      const rows = copyList(roastedBean(GREEN, draft, 'en'), formats);

      expect(rows).toEqual([
        { label: 'BEAN_DATA_NAME', text: 'Kenya Kiambu' },
        { label: 'BEAN_DATA_ROASTING_DATE', text: 'date 2026-12-16' },
        {
          label: 'BEAN_DATA_WEIGHT',
          text: '101 g',
          note: 'BEAN_DATA_WEIGHT_AFTER_ROASTING',
        },
        {
          label: 'BEAN_DATA_COST',
          text: '2.16 €',
          note: 'ROAST_COPY_COST_SHARE',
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
          text: 'Kenya · Kiambu · SL28 · washed · 2025/26',
        },
        { label: 'BEAN_DATA_AROMATICS', text: 'Blackcurrant' },
        { label: 'NOTES', text: 'this roast', note: 'ROAST_COPY_NOTE_STAYS' },
        { label: 'BEAN_DATA_CUPPING_POINTS', text: '86' },
        { label: 'BEAN_DATA_DECAFFEINATED', key: 'NO' },
        { label: 'BEAN_DATA_URL', text: 'https://example.com' },
        { label: 'BEAN_DATA_EAN', text: '123' },
      ]);
      expect(copiedCount(rows)).toBe(15);

      const empty = copyList(
        { roast: 'CUSTOM_ROAST' as IBean['roast'], decaffeinated: true },
        formats,
      );
      expect(empty[5]).toEqual({ label: 'BEAN_DATA_ROAST_NAME', text: '' });
      expect(empty[6]).toEqual({
        label: 'BEAN_DATA_ROAST_NAME_TYPE',
        text: '',
      });
      expect(empty[12]).toEqual({
        label: 'BEAN_DATA_DECAFFEINATED',
        key: 'YES',
      });
      expect(copiedCount(empty)).toBe(2);
    });
  });
});
