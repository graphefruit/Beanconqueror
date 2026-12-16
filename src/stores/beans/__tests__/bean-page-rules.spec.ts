import { IBean } from '../../../interfaces/bean/iBean';
import {
  dateShown,
  greenBeanStock,
  newBeanStart,
  newGreenBeanOrigins,
  quickDate,
  recognisedFields,
  roastLengthText,
  roastValues,
} from '../bean-page-rules';

const NOW = Date.parse('2026-03-01T18:30:00.000Z');

/** Translates by naming the key and its parameters. */
const t = (key: string, params?: object) =>
  params ? `${key} ${JSON.stringify(params)}` : key;

describe('bean page rules', () => {
  describe('newBeanStart', () => {
    it('starts a bean of nothing with one empty origin', () => {
      expect(newBeanStart(undefined, undefined, NOW)).toEqual({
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

      const start = newBeanStart(template, undefined, NOW);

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

    it('roasts a green bean today, as a single origin linked to it', () => {
      const start = newBeanStart(
        undefined,
        {
          name: 'Raw Kenya',
          cupping_points: '86',
          ean_article_number: '4006',
          url: 'u',
          decaffeinated: true,
          aromatics: 'Currant',
          note: 'Lot 7',
          bean_information: [{ country: 'Kenya' }],
          config: { uuid: 'green-1', unix_timestamp: 0 },
        } as never,
        NOW,
      );

      expect(start).toEqual(
        jasmine.objectContaining({
          name: 'Raw Kenya',
          beanMix: 'SINGLE_ORIGIN' as IBean['beanMix'],
          roastingDate: new Date(NOW).toISOString(),
          note: 'Lot 7',
          bean_roast_information: { bean_uuid: 'green-1' } as never,
          bean_information: [{ country: 'Kenya' } as never],
        }),
      );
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
        bean_information: [
          { country: 'Kenya', region: ' ', variety: 'SL28' } as never,
        ],
      });

      expect([...found]).toEqual([
        'name',
        'weight',
        'beanMix',
        'origin.country',
        'origin.variety',
      ]);
    });
  });

  describe('greenBeanStock', () => {
    it('says what is left and what the roasts used', () => {
      expect(greenBeanStock(3000, { count: 5, used: 600 }, 'de', t)).toEqual({
        value: '2.400 g',
        note: 'BEAN_PAGE_CONSUMED {"weight":"600 g"} · BEAN_PAGE_ROASTS_OTHER {"count":5}',
      });
    });

    it('reads a weight stored as text', () => {
      expect(greenBeanStock('1000', { count: 1, used: 120 }, 'en', t)).toEqual({
        value: '880 g',
        note: 'BEAN_PAGE_CONSUMED {"weight":"120 g"} · BEAN_PAGE_ROASTS_ONE {"count":1}',
      });
    });

    it('names only the roasts without a weight, and no warning', () => {
      expect(greenBeanStock(null, { count: 2, used: 240 }, 'en', t)).toEqual({
        value: '',
        note: 'BEAN_PAGE_ROASTS_OTHER {"count":2}',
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
      },
      {
        label: 'ROASTING_SECTION.BEAN.ROAST_LENGTH',
        value: '9:40',
        unit: '',
      },
    ]);
  });

  it('shows no weight loss of a roast without weights or with a heavier result', () => {
    const [, loss] = roastValues(
      {
        weight: 130,
        bean_roast_information: { green_bean_weight: 120 } as never,
      },
      '',
      'en',
    );
    expect(loss.value).toBe('');
  });
});
