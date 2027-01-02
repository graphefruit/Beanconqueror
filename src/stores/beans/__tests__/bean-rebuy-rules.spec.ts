import { Bean } from '../../../classes/bean/bean';
import { BeanManageParameter } from '../../../classes/parameter/beanManageParameter';
import { IBean } from '../../../interfaces/bean/iBean';
import { carriedText, originsText, rebuyOf } from '../bean-rebuy-rules';

function stored(uuid: string, fields: Record<string, unknown> = {}): IBean {
  const bean = new Bean();
  Object.assign(bean, { name: 'Kiambu AA', weight: 250, cost: 17.9 }, fields);
  bean.config.uuid = uuid;
  bean.config.unix_timestamp = 1_700_000_000;
  return JSON.parse(JSON.stringify(bean)) as IBean;
}

const packs = { packGroupId: 'packs' };
const day = (date: number) => `2026-12-0${date}T10:00:00.000Z`;

describe('rebuyOf', () => {
  it('takes the values of a single bean without what belongs to its bag', () => {
    const bean = stored('a', {
      roaster: 'Nord',
      roastingDate: day(1),
      buyDate: day(2),
      note: 'Shelf',
      qr_code: 'qr',
      attachments: ['a.jpg'],
      finished: true,
    });

    const { from, start, photos, others } = rebuyOf([bean], 'a');

    expect({ from, photos, others }).toEqual({
      from: 'a',
      photos: ['a.jpg'],
      others: 1,
    });
    expect(start).toEqual(
      jasmine.objectContaining({
        name: 'Kiambu AA',
        roaster: 'Nord',
        weight: 250,
        cost: 17.9,
        finished: false,
      }),
    );
    for (const key of ['roastingDate', 'buyDate', 'note', 'qr_code']) {
      expect(start[key as keyof IBean]).toBeUndefined();
    }
  });

  it('starts from the latest bag of a group, whichever was tapped', () => {
    const beans = [
      stored('old', { ...packs, roastingDate: day(1), weight: 1000 }),
      stored('new', { ...packs, roastingDate: day(5), name: 'Kiambu' }),
      stored('bought', { ...packs, roastingDate: null, buyDate: day(3) }),
    ];

    const { from, start, others } = rebuyOf(beans, 'old');

    expect(from).toBe('new');
    expect(start.name).toBe('Kiambu');
    expect(others).toBe(3);
  });

  it('reads weight and cost off the latest bag never split, and none off a portion', () => {
    const portion = (uuid: string) =>
      stored(uuid, {
        ...packs,
        frozenGroupId: 'bag',
        roastingDate: day(5),
        weight: 50,
        cost: 3,
      });
    const whole = stored('a', {
      ...packs,
      roastingDate: day(1),
      weight: '250',
    });

    const joined = rebuyOf([whole, portion('p1'), portion('p2')], 'p1');
    expect(joined.from).toBe('p1');
    expect(joined.start.weight).toBe('250' as never);
    expect(joined.start.cost).toBe(17.9);
    expect(joined.others).toBe(2);

    const { start } = rebuyOf([{ ...portion('p1'), packGroupId: '' }], 'p1');
    expect(start.weight).toBeUndefined();
    expect(start.cost).toBeUndefined();
  });

  it('gives nothing for a bean that is gone', () => {
    expect(rebuyOf([stored('a')], 'b')).toBeUndefined();
  });
});

describe('what the folded part takes over', () => {
  const set = new BeanManageParameter();
  const words = { type: 'Filter', degree: 'Röstgrad 1,5' };
  const bean = {
    roaster: 'Nord',
    aromatics: 'Currant',
    bean_information: [
      { country: 'Kenya', processing: 'washed', region: 'Kiambu' },
    ],
  } as Partial<IBean>;

  beforeEach(() =>
    Object.assign(set, {
      bean_roasting_type: true,
      roast_range: true,
      aromatics: true,
      bean_information: true,
      country: true,
      processing: true,
    }),
  );

  it('names the values in the order of their fields', () => {
    expect(carriedText(bean, set, words)).toEqual([
      'Nord',
      'Filter',
      'Röstgrad 1,5',
      'Kenya',
      'washed',
      'Currant',
    ]);
  });

  it('leaves out what the form does not show', () => {
    Object.assign(set, { aromatics: false, bean_information: false });
    expect(carriedText(bean, set, { type: '', degree: '' })).toEqual(['Nord']);
  });

  it('names the origin that holds something after an empty one', () => {
    const second = {
      bean_information: [{}, { country: 'Kenya' }],
    } as Partial<IBean>;

    expect(carriedText(second, set, { type: '', degree: '' })).toEqual([
      'Kenya',
    ]);
  });

  it('names each of several origins', () => {
    const blend = {
      ...bean,
      bean_information: [...bean.bean_information, {}, { country: 'Brasil' }],
    } as Partial<IBean>;

    expect(originsText(blend)).toEqual(['Kenya · Kiambu · washed', 'Brasil']);
    expect(carriedText(blend, set, words)).toContain('Brasil');
  });
});
