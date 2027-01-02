import { IBean } from '../../../interfaces/bean/iBean';
import {
  beanFormLine,
  dateShown,
  greenBeanStock,
  newBeanStart,
  newGreenBeanOrigins,
  quickDate,
  rebuyTemplate,
  recognisedFields,
  roastLengthText,
  roastValues,
} from '../bean-page-rules';

const NOW = Date.parse('2026-03-01T18:30:00.000Z');

/** Translates by naming the key and its parameters. */
const t = (key: string, params?: object) =>
  params ? `${key} ${JSON.stringify(params)}` : key;

describe('bean page rules', () => {
  describe('beanFormLine', () => {
    it('says where the bean was roasted, by whom and what for', () => {
      const bean = {
        roaster: ' Nord ',
        bean_roasting_type: 'OMNI',
        bean_roast_information: { bean_uuid: 'raw' },
      } as unknown as IBean;

      expect(beanFormLine(bean, t)).toEqual([
        { text: 'A11Y.SELF_ROASTED', sign: 'selfRoasted' },
        { text: 'Nord' },
        { text: 'BEAN_ROASTING_TYPE_OMNI' },
      ]);
    });

    it('leaves out what an older bean lacks or does not know', () => {
      for (const bean_roasting_type of ['UNKNOWN', 'Unknown', 'CITY', null]) {
        const bean = { roaster: null, bean_roasting_type } as unknown as IBean;
        expect(beanFormLine(bean, t)).toEqual([]);
      }
    });
  });

  describe('newBeanStart', () => {
    it('starts a bean of nothing with one empty origin', () => {
      expect(newBeanStart(undefined)).toEqual({
        bean_information: [{} as IBean['bean_information'][number]],
      });
    });

    it('takes over what a template hands on, not its rating, dates, freezing or roast', () => {
      const template = {
        name: 'Kenia AA',
        roaster: 'Nord',
        weight: 250,
        cost: 12.5,
        rating: 4,
        buyDate: '2026-01-01',
        frozenDate: '2026-01-02',
        finished: true,
        qr_code: 'qr',
        roast_custom: 'Nordic',
        bean_information: [{ country: 'Kenya' }],
        bean_roast_information: { bean_uuid: 'green' },
        cupping: { body: 1 },
      } as unknown as IBean;

      const start = newBeanStart(template);

      expect(start).toEqual(
        jasmine.objectContaining({
          name: 'Kenia AA',
          roaster: 'Nord',
          weight: 250,
          cost: 12.5,
          finished: false,
          qr_code: 'qr',
          roast_custom: 'Nordic',
        }),
      );
      expect(start.rating).toBeUndefined();
      expect(start.buyDate).toBeUndefined();
      expect(start.frozenDate).toBeUndefined();
      expect(start.bean_roast_information).toBeUndefined();
      // Copies: the form never changes the template.
      expect(start.bean_information).toEqual(template.bean_information);
      expect(start.bean_information).not.toBe(template.bean_information);
      expect(start.cupping).not.toBe(template.cupping);
    });

    it('hands on no group of bags, not even to a bean bought again', () => {
      const bean = { name: 'Kenia AA', packGroupId: 'group' };

      expect('packGroupId' in newBeanStart(bean)).toBeFalse();
      expect('packGroupId' in newBeanStart(rebuyTemplate(bean))).toBeFalse();
    });

    it('keeps roast date, note, code, weight and cost of a bean read from a code, a link or photos', () => {
      const read = {
        roastingDate: '2026-02-20T10:00:00.000Z',
        note: 'Rest for ten days',
        qr_code: 'qr',
        weight: 250,
        cost: 12.5,
      };

      expect(newBeanStart(read)).toEqual(jasmine.objectContaining(read));
    });
  });

  describe('rebuyTemplate', () => {
    const bag = {
      name: 'Kenia AA',
      roaster: 'Nord',
      roastingDate: '2026-01-01T10:00:00.000Z',
      note: 'Opened too early',
      qr_code: 'qr',
      weight: 250,
      cost: 12.5,
      attachments: ['bag.jpg'],
      frozenGroupId: '',
    } as Partial<IBean>;

    it('starts the new bag without the roast date, note and code of the old one', () => {
      const start = newBeanStart(rebuyTemplate(bag));

      expect(start.roastingDate || '').toBe('');
      expect(start.note).toBeUndefined();
      expect(start.qr_code).toBeUndefined();
    });

    it('is no longer a shared bean, as one received stays when it is saved', () => {
      const received = { ...bag, shared: true };

      expect(newBeanStart(received).shared).toBeTrue();
      expect(newBeanStart(rebuyTemplate(received)).shared).toBeUndefined();
    });

    it('keeps everything else and leaves the old bag as it is', () => {
      const before = structuredClone(bag);

      expect(rebuyTemplate(bag)).toEqual(
        jasmine.objectContaining({
          name: 'Kenia AA',
          roaster: 'Nord',
          weight: 250,
          cost: 12.5,
          attachments: ['bag.jpg'],
        }),
      );
      expect(bag).toEqual(before);
    });

    it('leaves out weight and cost of a bag frozen in portions, not of one frozen whole', () => {
      const portion = newBeanStart(
        rebuyTemplate({ ...bag, frozenGroupId: 'g' }),
      );
      const whole = newBeanStart(
        rebuyTemplate({ ...bag, frozenDate: '2026-01-02T10:00:00.000Z' }),
      );

      expect([portion.weight, portion.cost]).toEqual([undefined, undefined]);
      expect([whole.weight, whole.cost]).toEqual([250, 12.5]);
    });
  });

  it('gives a new green bean one origin of 100 %, else keeps its origins', () => {
    expect(newGreenBeanOrigins(undefined)).toEqual([
      { percentage: 100 } as never,
    ]);
    expect(newGreenBeanOrigins([{ country: 'Kenya' } as never])).toEqual([
      { country: 'Kenya' } as never,
    ]);
  });

  describe('recognisedFields', () => {
    it('names the filled fields of an import, of the first origin with a prefix', () => {
      const found = recognisedFields({
        name: 'Kiambu',
        roaster: '',
        weight: 250,
        bean_roasting_type: 'UNKNOWN' as never,
        beanMix: 'SINGLE_ORIGIN' as never,
        decaffeinated: false,
        note: 'Grown high up.',
        bean_information: [
          { country: 'Kenya', region: ' ', variety: 'SL28' } as never,
        ],
      });

      expect([...found]).toEqual([
        'name',
        'weight',
        'beanMix',
        'note',
        'origin.country',
        'origin.variety',
      ]);
    });
  });

  describe('greenBeanStock', () => {
    it('says what is left and what the roasts used', () => {
      expect(greenBeanStock(3000, { count: 5, used: 600 }, 'de', t)).toEqual({
        value: '2.400 g',
        note: [
          'BEAN_PAGE_CONSUMED {"weight":"600 g"}',
          'BEAN_PAGE_ROASTS_OTHER {"count":5}',
        ],
      });
    });

    it('shows nothing left and how much more was used than recorded', () => {
      expect(greenBeanStock(1000, { count: 6, used: 1200 }, 'de', t)).toEqual({
        value: '0\u00a0g',
        note: [
          'GREEN_BEAN_OVER_USED {"weight":"200\u00a0g"}',
          'BEAN_PAGE_ROASTS_OTHER {"count":6}',
        ],
      });
    });

    it('reads a weight stored as text', () => {
      expect(greenBeanStock('1000', { count: 1, used: 120 }, 'en', t)).toEqual({
        value: '880 g',
        note: [
          'BEAN_PAGE_CONSUMED {"weight":"120 g"}',
          'BEAN_PAGE_ROASTS_ONE {"count":1}',
        ],
      });
    });

    it('names the roasts without a weight, and why nothing is consumed or warned', () => {
      expect(greenBeanStock(null, { count: 2, used: 240 }, 'en', t)).toEqual({
        value: '',
        note: [
          'BEAN_PAGE_ROASTS_OTHER {"count":2}',
          'BEAN_PAGE_STOCK_NO_WEIGHT',
        ],
      });
    });
  });

  it('sets today and yesterday from the clock', () => {
    expect(quickDate(NOW, 0)).toBe('2026-03-01T18:30:00.000Z');
    expect(quickDate(NOW, 1)).toBe('2026-02-28T18:30:00.000Z');
  });

  it('shows a stored date in the format of the settings, none as empty', () => {
    expect(dateShown('2026-03-01T10:00:00.000Z', 'YYYY-MM-DD')).toBe(
      '2026-03-01',
    );
    expect(dateShown('', 'DD.MM.YYYY')).toBe('');
    expect(dateShown(null, 'DD.MM.YYYY')).toBe('');
  });

  it('writes a roast length as minutes and seconds, with hours when it has them', () => {
    expect(roastLengthText(580)).toBe('9:40');
    expect(roastLengthText('65')).toBe('1:05');
    expect(roastLengthText(3725)).toBe('1:02:05');
    expect(roastLengthText(0)).toBe('');
    expect(roastLengthText(null)).toBe('');
  });

  it('shows the roast of a self-roasted bean with its weight loss', () => {
    expect(
      roastValues(
        {
          weight: 101,
          bean_roast_information: {
            green_bean_weight: '120',
            roast_length: 580,
          } as never,
        },
        'Kaffelogic Nano 7',
        'de',
      ),
    ).toEqual([
      {
        label: 'ROASTING_SECTION.BEAN.GREEN_BEAN_WEIGHT',
        value: '120',
        unit: 'g',
      },
      { label: 'ROASTING_SECTION.BEAN.WEIGHT_LOSS', value: '15,8', unit: '%' },
      {
        label: 'ROASTING_SECTION.BEAN.ROASTER_MACHINE',
        value: 'Kaffelogic Nano 7',
        unit: '',
        words: true,
      },
      {
        label: 'ROASTING_SECTION.BEAN.ROAST_LENGTH',
        value: '9:40',
        unit: '',
      },
    ]);
  });

  it('shows no weight loss of a roast without weights or with a heavier result, 0 for the same weight', () => {
    const loss = (weight: number) =>
      roastValues(
        {
          weight,
          bean_roast_information: { green_bean_weight: 120 } as never,
        },
        '',
        'en',
      )[1].value;
    expect([130, 0, 120].map(loss)).toEqual(['', '', '0']);
  });
});
