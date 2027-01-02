import { Bean } from '../../../classes/bean/bean';
import { IBean } from '../../../interfaces/bean/iBean';
import { BurrMill } from '../../mills/burr-rules';
import { brewPeriod, packGrinds } from '../pack-brew-rules';

function bag(uuid: string, fields: Partial<IBean> = {}): IBean {
  const bean = Object.assign(new Bean(), fields);
  bean.config.uuid = uuid;
  return JSON.parse(JSON.stringify(bean)) as IBean;
}

const mill = (uuid: string, burrs: object[] = []) =>
  ({ config: { uuid }, name: uuid, burrs }) as unknown as BurrMill;

const MILLS = new Map([
  ['c40', mill('c40')],
  [
    'niche',
    mill('niche', [
      { config: { uuid: 'niche', unix_timestamp: 1 }, name: 'Mazzer' },
      { config: { uuid: 'ssp', unix_timestamp: 2 }, name: 'SSP' },
    ]),
  ],
]);
const METHODS = new Map([
  ['v60', {}],
  ['press', {}],
]);

function brew(
  bean: string,
  grind_size: unknown,
  at: unknown,
  fields: object = {},
) {
  return {
    bean,
    mill: 'c40',
    method_of_preparation: 'v60',
    grind_size,
    config: { unix_timestamp: at },
    ...fields,
  };
}

const BAGS = [
  bag('new', { roastingDate: '2026-12-08' }),
  bag('old', { roastingDate: '2026-10-20' }),
  bag('older', { roastingDate: '2026-09-08' }),
];

describe('pack-brew-rules', () => {
  const grinds = (brews: readonly unknown[], beans = BAGS) =>
    packGrinds(brews, beans, MILLS, METHODS).map(
      ({ preparation, mill: with_, burr, last, earlier }) => [
        `${preparation} ${with_} ${burr}`.trim(),
        `${last.text} ${last.bean.config.uuid}`,
        ...earlier.map(({ text, bean }) => `${text} ${bean.config.uuid}`),
      ],
    );

  it('names the last grind size of the latest bag, then those of the others, the latest roast first', () => {
    expect(
      grinds([
        brew('older', '22', 10),
        brew('old', '25', 20),
        brew('old', '23', 30),
        brew('new', '24', 50),
        brew('new', '', 60),
      ]),
    ).toEqual([['v60 c40', '24 new', '23 old', '22 older']]);
  });

  it('keeps methods, grinders and burrs apart, the one used last first', () => {
    expect(
      grinds([
        brew('new', '24', 10),
        brew('new', '90', 20, { method_of_preparation: 'press' }),
        brew('new', '14', 30, { mill: 'niche', mill_burr: 'ssp' }),
        brew('new', '16', 40, { mill: 'niche' }),
      ]),
    ).toEqual([
      ['v60 niche Mazzer', '16 new'],
      ['v60 niche SSP', '14 new'],
      ['press c40', '90 new'],
      ['v60 c40', '24 new'],
    ]);
  });

  it('takes sizes stored as a number or as free text and brews without a date, which count as the oldest', () => {
    expect(
      grinds([
        brew('new', 24, null),
        brew('old', '2.4.7', '1700000000'),
        { ...brew('older', 'fine', 0), config: null },
        null,
        'broken',
      ]),
    ).toEqual([['v60 c40', '2.4.7 old', '24 new', 'fine older']]);
  });

  it('counts a brew of several beans for the one in its field alone', () => {
    const parts = [
      { bean: 'new', weight: 10 },
      { bean: 'old', weight: 5 },
    ];
    expect(grinds([brew('new', '24', 10, { bean_parts: parts })])).toEqual([
      ['v60 c40', '24 new'],
    ]);
  });

  it('leaves out what was ground with a grinder or for a method that is gone', () => {
    expect(
      grinds([
        brew('new', '24', 10, { mill: 'gone' }),
        brew('new', '24', 10, { method_of_preparation: 'gone' }),
        brew('else', '24', 10),
      ]),
    ).toEqual([]);
  });

  it('names three earlier bags at most, and the portions of one bag once', () => {
    const portions = ['p1', 'p2'].map((uuid) =>
      bag(uuid, { frozenGroupId: 'bag', roastingDate: '2026-11-01' }),
    );
    const undated = bag('undated');
    expect(
      grinds(
        [
          brew('undated', '9', 1),
          brew('older', '22', 10),
          brew('old', '23', 20),
          brew('p1', '30', 30),
          brew('p2', '31', 40),
          brew('new', '24', 50),
        ],
        [...BAGS, ...portions, undated],
      ),
    ).toEqual([['v60 c40', '24 new', '31 p2', '23 old', '22 older']]);
  });

  it('tells when a bag was brewed with from brews that have a time', () => {
    expect(
      brewPeriod([brew('a', '', 30), brew('a', '', '10'), brew('a', '', null)]),
    ).toEqual({ from: 10, to: 30 });
    expect(brewPeriod([brew('a', '', 0), null, {}])).toBeUndefined();
  });
});
