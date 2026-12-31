import { Bean } from '../../../classes/bean/bean';
import { ROASTS_ENUM } from '../../../enums/beans/roasts';
import { IBean } from '../../../interfaces/bean/iBean';
import { IBeanInformation } from '../../../interfaces/bean/iBeanInformation';
import {
  beanAgeInDays,
  hasFrozenInformation,
  hasPhotos,
  isBlend,
  isFrozen,
  isScannedBean,
  isSelfRoasted,
  refreshFromQrCode,
  roastDateAhead,
  roastShownAs,
  roastWeightLoss,
  shownAgeInDays,
  showsCostPerKg,
  storedTime,
} from '../bean-rules';
import { ingestBean } from '../bean.store';

function legacyBean(fields: Partial<IBean>): Bean {
  const bean = new Bean();
  Object.assign(bean, fields);
  return bean;
}

/** The same bean as the store hands it out. */
function storeBean(bean: Bean): IBean {
  return ingestBean(JSON.stringify(bean));
}

const unix = (iso: string) => Date.parse(iso) / 1000;

describe('bean rules', () => {
  it('reads a stored date without a time as the start of the local day', () => {
    expect(storedTime('2026-12-25')).toBe(new Date(2026, 11, 25).getTime());
    expect(storedTime('2026-12-25T00:00:00-05:00')).toBe(
      Date.UTC(2026, 11, 25, 5),
    );
    expect(storedTime('')).toBeUndefined();
    expect(storedTime(undefined)).toBeUndefined();
    expect(storedTime('Invalid date')).toBeUndefined();
  });

  describe('match the methods of Bean', () => {
    const cases: [string, Partial<IBean>][] = [
      ['an empty bean', {}],
      ['a frozen bean', { frozenDate: '2026-01-10T10:00:00.000Z' }],
      [
        'a thawed bean',
        {
          frozenDate: '2026-01-10T10:00:00.000Z',
          unfrozenDate: '2026-02-10T10:00:00.000Z',
        },
      ],
      ['only a thaw date', { unfrozenDate: '2026-02-10T10:00:00.000Z' }],
      [
        'a self-roasted bean',
        { bean_roast_information: { bean_uuid: 'green' } as never },
      ],
      [
        'roast information without a green bean',
        { bean_roast_information: { bean_uuid: '' } as never },
      ],
      ['a scanned bean', { qr_code: 'abc' }],
      ['a bean with an empty code', { qr_code: '' }],
      ['a bean with a code of null', { qr_code: null }],
      ['a bean with a photo', { attachments: ['photo.jpg'] }],
      ['a bean with an empty photo list', { attachments: [] }],
      ['a bean without a photo list', { attachments: null }],
    ];
    for (const [name, fields] of cases) {
      it(`for ${name}`, () => {
        const bean = legacyBean(fields);
        const stored = storeBean(bean);

        expect(isFrozen(stored)).toBe(bean.isFrozen());
        expect(hasFrozenInformation(stored)).toBe(bean.hasFrozenInformation());
        expect(isSelfRoasted(stored)).toBe(!!bean.isSelfRoasted());
        expect(isScannedBean(stored)).toBe(bean.isScannedBean());
        expect(hasPhotos(stored)).toBe(!!bean.hasPhotos());
      });
    }

    // Only a bean with a code was scanned, for Bean and the rule.
    it('for a code that is not a string, without the way through the store', () => {
      for (const qr_code of [undefined, null, '', 'abc']) {
        const bean = legacyBean({ qr_code });

        expect(isScannedBean({ qr_code })).toBe(bean.isScannedBean());
        expect(isScannedBean({ qr_code })).toBe(qr_code === 'abc');
      }
    });
  });

  it('shows the price per kilogram only for a bag that is not one kilogram', () => {
    expect(showsCostPerKg({ weight: 250, cost: 12.5 })).toBeTrue();
    expect(showsCostPerKg({ weight: 1000, cost: 30 })).toBeFalse();
    expect(showsCostPerKg({ weight: 0, cost: 30 })).toBeFalse();
    expect(showsCostPerKg({ weight: 250, cost: 0 })).toBeFalse();
    expect(showsCostPerKg({ weight: -5, cost: 3 })).toBeFalse();
    expect(showsCostPerKg({ weight: 250, cost: -3 })).toBeFalse();
    expect(showsCostPerKg({ weight: undefined, cost: 3 })).toBeFalse();
  });

  describe('beanAgeInDays', () => {
    afterEach(() => jasmine.clock().uninstall());

    /** A local time as a bean stores its dates. */
    const utc = (local: string) => new Date(local).toISOString();

    interface AgeCase {
      name: string;
      now: string;
      bean: Partial<IBean>;
      /** The last brew of an archived bean. */
      lastBrew?: string;
      expected: number;
    }

    // Local times: the rule counts local days, so the ages are the same in
    // every zone. In Europe/Berlin and in the USA some of them lie across a
    // change of summer time.
    const cases: AgeCase[] = [
      {
        name: 'without a roasting date',
        now: '2026-03-01T09:00',
        bean: { roastingDate: '' },
        expected: 0,
      },
      {
        name: 'with a roasting date of null',
        now: '2026-03-01T09:00',
        bean: { roastingDate: null },
        expected: 0,
      },
      {
        name: 'roasted ten days ago',
        now: '2026-03-01T09:00',
        bean: { roastingDate: utc('2026-02-19T09:00') },
        expected: 10,
      },
      {
        name: 'roasted yesterday late, now early in the morning',
        now: '2026-03-01T01:30',
        bean: { roastingDate: utc('2026-02-28T23:00') },
        expected: 1,
      },
      {
        name: 'over the start of summer time (Europe)',
        now: '2026-03-30T02:30',
        bean: { roastingDate: utc('2026-03-29T00:30') },
        expected: 1,
      },
      {
        name: 'over the start of summer time, late in the day',
        now: '2026-03-29T23:59',
        bean: { roastingDate: utc('2026-03-28T01:00') },
        expected: 1,
      },
      {
        name: 'over the end of summer time (Europe)',
        now: '2026-10-26T01:30',
        bean: { roastingDate: utc('2026-10-25T00:30') },
        expected: 1,
      },
      {
        name: 'over the start of summer time (USA)',
        now: '2026-03-09T13:00',
        bean: { roastingDate: utc('2026-03-07T13:00') },
        expected: 2,
      },
      {
        name: 'over the end of summer time (USA)',
        now: '2026-11-02T13:00',
        bean: { roastingDate: utc('2026-10-31T13:00') },
        expected: 2,
      },
      {
        name: 'frozen: 10 days, then 200 days in the freezer',
        now: '2026-03-01T09:00',
        bean: {
          roastingDate: utc('2025-08-03T10:00'),
          frozenDate: utc('2025-08-13T10:00'),
        },
        expected: 12,
      },
      {
        name: 'thawed: 20 days, 95 frozen, 5 thawed',
        now: '2026-03-01T09:00',
        bean: {
          roastingDate: utc('2025-11-01T09:00'),
          frozenDate: utc('2025-11-21T09:00'),
          unfrozenDate: utc('2026-02-24T09:00'),
        },
        expected: 26,
      },
      {
        name: 'frozen: 89 days in the freezer do not count yet',
        now: '2026-02-12T09:00',
        bean: {
          roastingDate: utc('2025-11-05T09:00'),
          frozenDate: utc('2025-11-15T09:00'),
        },
        expected: 10,
      },
      {
        name: 'frozen: 90 days in the freezer count as one',
        now: '2026-02-13T09:00',
        bean: {
          roastingDate: utc('2025-11-05T09:00'),
          frozenDate: utc('2025-11-15T09:00'),
        },
        expected: 11,
      },
      {
        name: 'thawed: 10 days, 89 frozen, 3 thawed',
        now: '2026-02-15T09:00',
        bean: {
          roastingDate: utc('2025-11-05T09:00'),
          frozenDate: utc('2025-11-15T09:00'),
          unfrozenDate: utc('2026-02-12T09:00'),
        },
        expected: 13,
      },
      {
        name: 'thawed: 10 days, 90 frozen, 3 thawed',
        now: '2026-02-16T09:00',
        bean: {
          roastingDate: utc('2025-11-05T09:00'),
          frozenDate: utc('2025-11-15T09:00'),
          unfrozenDate: utc('2026-02-13T09:00'),
        },
        expected: 14,
      },
      {
        name: 'frozen and thawed over a change of summer time',
        now: '2026-11-01T09:00',
        bean: {
          roastingDate: utc('2026-03-20T09:00'),
          frozenDate: utc('2026-03-30T10:00'),
          unfrozenDate: utc('2026-10-27T09:00'),
        },
        expected: 17,
      },
      {
        name: 'archived: stops on the day of the last brew',
        now: '2026-03-01T09:00',
        bean: { roastingDate: utc('2026-01-01T09:00'), finished: true },
        lastBrew: '2026-01-22T00:30',
        expected: 21,
      },
      {
        name: 'archived without brews: counts until today',
        now: '2026-03-01T09:00',
        bean: { roastingDate: utc('2026-01-01T09:00'), finished: true },
        expected: 59,
      },
      {
        name: 'archived and frozen, last brew before freezing',
        now: '2026-03-01T09:00',
        bean: {
          roastingDate: utc('2026-01-10T09:00'),
          frozenDate: utc('2026-02-09T09:00'),
          finished: true,
        },
        lastBrew: '2026-01-15T09:00',
        // The days from freezing to the last brew are negative: -25 / 90
        // rounds down to -1.
        expected: 29,
      },
    ];

    for (const { name, now, bean, lastBrew, expected } of cases) {
      it(`gives the age of a bean ${name}`, () => {
        const lastBrewAt = lastBrew === undefined ? undefined : unix(lastBrew);

        expect(
          beanAgeInDays(
            storeBean(legacyBean(bean)),
            Date.parse(now),
            lastBrewAt,
          ),
        ).toBe(expected);
      });
    }

    it('uses the time it is given, not the clock', () => {
      const bean = { roastingDate: '2026-02-19T08:00:00.000Z' } as IBean;
      jasmine.clock().install();
      jasmine.clock().mockDate(new Date('2030-01-01T00:00:00.000Z'));

      expect(
        beanAgeInDays(bean, Date.parse('2026-03-01T08:00:00.000Z'), undefined),
      ).toBe(10);
    });

    it('ignores the last brew of a bean that is not archived', () => {
      const bean = { roastingDate: '2026-02-19T08:00:00.000Z' } as IBean;

      expect(
        beanAgeInDays(
          bean,
          Date.parse('2026-03-01T08:00:00.000Z'),
          unix('2026-02-20T08:00:00.000Z'),
        ),
      ).toBe(10);
    });
  });
});

describe('shownAgeInDays', () => {
  const local = (text: string) => new Date(text).toISOString();
  const age = (bean: Partial<IBean>, lastBrew?: string) =>
    shownAgeInDays(
      storeBean(legacyBean(bean)),
      Date.parse('2026-12-20T09:00'),
      lastBrew ? unix(new Date(lastBrew).toISOString()) : undefined,
    );

  it('is the age of a bean, 0 on the day of its roast', () => {
    expect(age({ roastingDate: local('2026-12-10T09:00') })).toBe(10);
    expect(age({ roastingDate: local('2026-12-20T23:00') })).toBe(0);
  });

  it('is none without a roast date, nor with one that is no date', () => {
    for (const roastingDate of ['', null, undefined, 'Invalid date']) {
      expect(age({ roastingDate }))
        .withContext(String(roastingDate))
        .toBeUndefined();
    }
  });

  it('is none where the dates give a negative one', () => {
    // Roasted in two days.
    expect(age({ roastingDate: local('2026-12-22T09:00') })).toBeUndefined();
    // Frozen before it was roasted.
    expect(
      age({
        roastingDate: local('2026-12-10T09:00'),
        frozenDate: local('2026-12-05T09:00'),
      }),
    ).toBeUndefined();
    // Archived, brewed last before it was roasted.
    expect(
      age(
        { roastingDate: local('2026-12-10T09:00'), finished: true },
        '2026-12-01T09:00',
      ),
    ).toBeUndefined();
  });
});

describe('roastDateAhead', () => {
  const NOW = new Date(2026, 11, 20, 9).getTime();

  const cases: [string, Date, boolean][] = [
    ['yesterday', new Date(2026, 11, 19, 23, 59), false],
    ['this morning', new Date(2026, 11, 20, 0, 0), false],
    ['late today', new Date(2026, 11, 20, 23, 59), false],
    ['the first minute of tomorrow', new Date(2026, 11, 21, 0, 0), true],
    ['next year', new Date(2027, 0, 1), true],
  ];
  for (const [name, date, expected] of cases) {
    it(`is ${expected} for ${name}, by the local day`, () => {
      expect(roastDateAhead(date.toISOString(), NOW)).toBe(expected);
    });
  }

  it('counts a stored date without a time as the local day', () => {
    expect(roastDateAhead('2026-12-20', NOW)).toBeFalse();
    expect(roastDateAhead('2026-12-21', NOW)).toBeTrue();
  });

  it('is false without a readable date', () => {
    for (const date of ['', null, undefined, 'Invalid date']) {
      expect(roastDateAhead(date, NOW)).withContext(String(date)).toBeFalse();
    }
  });
});

describe('bean rules of the details', () => {
  it('isBlend matches Bean.isBlend', () => {
    for (const beanMix of ['BLEND', 'SINGLE_ORIGIN', 'UNKNOWN', undefined]) {
      const bean = legacyBean({ beanMix: beanMix as IBean['beanMix'] });
      expect(isBlend(storeBean(bean)))
        .withContext(String(beanMix))
        .toBe(bean.isBlend());
    }
    expect(isBlend({})).toBeFalse();
  });

  it('roastShownAs tells the custom, the named and the unknown roast apart', () => {
    const shownAs = (roast: string) =>
      roastShownAs({ roast: roast as IBean['roast'] });
    expect(shownAs('UNKNOWN')).toBe('unknown');
    expect(shownAs('CUSTOM_ROAST')).toBe('custom');
    expect(shownAs('CITY_ROAST')).toBe('named');
  });

  it('roastWeightLoss needs both weights and no gain', () => {
    expect(roastWeightLoss(1200, 1000)).toEqual({
      percent: (200 / 1200) * 100,
      grams: 200,
    });
    expect(roastWeightLoss('250', '250')).toEqual({ percent: 0, grams: 0 });
    expect(roastWeightLoss(1000, 1200)).toBeUndefined();
    expect(roastWeightLoss(0, 1000)).toBeUndefined();
    expect(roastWeightLoss(1000, undefined)).toBeUndefined();
  });
});

describe('refreshFromQrCode', () => {
  const origin = (fields: Partial<IBeanInformation>): IBeanInformation => ({
    country: '',
    region: '',
    farm: '',
    farmer: '',
    elevation: '',
    harvest_time: '',
    variety: '',
    processing: '',
    certification: '',
    percentage: 0,
    purchasing_price: 0,
    fob_price: 0,
    ...fields,
  });

  function refreshed(own: Partial<IBean>, fromCode: Partial<IBean>): Bean {
    const bean = legacyBean(own);
    Object.assign(bean, refreshFromQrCode(bean, legacyBean(fromCode)));
    return bean;
  }

  it("keeps the user's own entries", () => {
    const bean = refreshed(
      {
        name: 'Old name',
        rating: 4,
        favourite: true,
        finished: true,
        attachments: ['photo.jpg'],
        frozenDate: '2026-01-10T10:00:00.000Z',
        roastingDate: '2026-01-01T00:00:00.000Z',
        weight: 250,
        cost: 12.5,
        note: 'my note',
        buyDate: '2026-01-03T00:00:00.000Z',
        openDate: '2026-01-04T00:00:00.000Z',
      },
      {
        name: 'New name',
        roastingDate: '2026-02-01T00:00:00.000Z',
        weight: 1000,
        cost: 30,
        note: 'roaster text',
      },
    );

    expect(bean.name).toBe('New name');
    expect(bean.rating).toBe(4);
    expect(bean.favourite).toBeTrue();
    expect(bean.finished).toBeTrue();
    expect(bean.attachments).toEqual(['photo.jpg']);
    expect(bean.frozenDate).toBe('2026-01-10T10:00:00.000Z');
    expect(bean.roastingDate).toBe('2026-01-01T00:00:00.000Z');
    expect(bean.weight).toBe(250);
    expect(bean.cost).toBe(12.5);
    expect(bean.note).toBe('my note');
    expect(bean.buyDate).toBe('2026-01-03T00:00:00.000Z');
    expect(bean.openDate).toBe('2026-01-04T00:00:00.000Z');
  });

  it('fills in what the user left blank', () => {
    const bean = refreshed(
      {},
      {
        roastingDate: '2026-02-01T00:00:00.000Z',
        weight: 1000,
        cost: 30,
        note: 'roaster text',
      },
    );

    expect(bean.roastingDate).toBe('2026-02-01T00:00:00.000Z');
    expect(bean.weight).toBe(1000);
    expect(bean.cost).toBe(30);
    expect(bean.note).toBe('roaster text');
  });

  it("takes the roaster's details only where the code gives them", () => {
    const bean = refreshed(
      {
        roaster: 'My roaster',
        aromatics: 'cherry',
        roast: 'CITY_ROAST' as ROASTS_ENUM,
        url: 'https://own.example',
        decaffeinated: true,
      },
      {
        roaster: 'Roaster',
        aromatics: '',
        roast: 'UNKNOWN' as ROASTS_ENUM,
        url: 'https://roaster.example',
        decaffeinated: false,
      },
    );

    expect(bean.roaster).toBe('Roaster');
    expect(bean.aromatics).toBe('cherry');
    expect(bean.roast).toBe('CITY_ROAST' as ROASTS_ENUM);
    expect(bean.url).toBe('https://roaster.example');
    expect(bean.decaffeinated).toBeTrue();
  });

  it('marks a bean decaffeinated when the code says so', () => {
    expect(
      refreshed({ decaffeinated: false }, { decaffeinated: true })
        .decaffeinated,
    ).toBeTrue();
  });

  it('completes the origin of the same country and keeps further ones', () => {
    const bean = refreshed(
      {
        bean_information: [
          origin({ country: 'Added by me' }),
          origin({
            country: 'ethiopia ',
            farm: 'My farm',
            purchasing_price: 9,
          }),
        ],
      },
      { bean_information: [origin({ country: 'Ethiopia', region: 'Guji' })] },
    );

    expect(bean.bean_information).toEqual([
      origin({
        country: 'Ethiopia',
        region: 'Guji',
        farm: 'My farm',
        purchasing_price: 9,
      }),
      origin({ country: 'Added by me' }),
    ]);
  });

  it('never mixes an origin of another country into the one of the code', () => {
    const bean = refreshed(
      {
        bean_information: [
          origin({ country: 'Kenya', farm: 'Farm X', purchasing_price: 9 }),
        ],
      },
      { bean_information: [origin({ country: 'Ethiopia', region: 'Guji' })] },
    );

    expect(bean.bean_information).toEqual([
      origin({ country: 'Ethiopia', region: 'Guji' }),
      origin({ country: 'Kenya', farm: 'Farm X', purchasing_price: 9 }),
    ]);
  });

  it('takes the origins of the code for a bean without any', () => {
    const bean = refreshed(
      { bean_information: [] },
      { bean_information: [origin({ country: 'Kenya' })] },
    );

    expect(bean.bean_information).toEqual([origin({ country: 'Kenya' })]);
  });

  it('changes neither bean it is given', () => {
    const own = legacyBean({
      name: 'Old',
      bean_information: [origin({ country: 'Old' })],
    });
    const fromCode = legacyBean({
      name: 'New',
      bean_information: [origin({ country: 'New' })],
    });

    refreshFromQrCode(own, fromCode);

    expect(own.name).toBe('Old');
    expect(own.bean_information[0].country).toBe('Old');
    expect(fromCode.name).toBe('New');
  });
});
