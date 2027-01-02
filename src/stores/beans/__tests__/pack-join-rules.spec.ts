import { Bean } from '../../../classes/bean/bean';
import { IBean } from '../../../interfaces/bean/iBean';
import {
  bagsToJoin,
  byLatestRoast,
  canJoin,
  joinBags,
} from '../pack-join-rules';

function stored(uuid: string, fields: Record<string, unknown> = {}): IBean {
  const bean = new Bean();
  Object.assign(bean, { name: uuid, roaster: '' }, fields);
  bean.config.uuid = uuid;
  return JSON.parse(JSON.stringify(bean)) as IBean;
}
const SELF_ROASTED = { bean_roast_information: { bean_uuid: 'green' } };

describe('pack-join-rules', () => {
  const keys = (beans: IBean[], own: IBean[]) =>
    bagsToJoin(beans, own).map(({ key }) => key);

  it('lists the other bags, those of the same roaster first, then by name', () => {
    const own = stored('own', { roaster: 'Rösterei Nord' });
    expect(
      keys(
        [
          own,
          stored('Beta', { roaster: 'Süd' }),
          stored('Alpha'),
          stored('Zeta', { roaster: 'roesterei nord ' }),
          stored('mine', SELF_ROASTED),
        ],
        [own],
      ),
    ).toEqual(['Zeta', 'Alpha', 'Beta']);
  });

  it('puts no bag without a roaster first because it has none either', () => {
    const own = stored('own');
    expect(
      keys([own, stored('B'), stored('A', { roaster: 'X' })], [own]),
    ).toEqual(['A', 'B']);
  });

  it('lists a bag in portions once and leaves out the own group and bag', () => {
    const beans = [
      stored('a', { packGroupId: 'one' }),
      stored('b', { packGroupId: 'one' }),
      stored('p1', { frozenGroupId: 'bag' }),
      stored('p2', { frozenGroupId: 'bag' }),
      stored('c', { name: null, packGroupId: 7 }),
    ];
    expect(keys(beans, beans.slice(0, 2))).toEqual(['c', 'bag']);
    expect(keys(beans, beans.slice(2, 4))).toEqual(['c', 'a', 'b']);
    expect(joinBags(beans).map(({ unit }) => unit)).toEqual([
      'one',
      'one',
      'bag',
      '7',
    ]);
  });

  it('puts the latest roast first and a bag without a date last', () => {
    const bags = joinBags([
      stored('none'),
      stored('old', { roastingDate: '2026-10-01' }),
      stored('new', { roastingDate: '2026-12-01' }),
    ]);
    expect(bags.sort(byLatestRoast).map(({ key }) => key)).toEqual([
      'new',
      'old',
      'none',
    ]);
  });

  it('joins nothing with what the user roasted, nor where there is no other bag', () => {
    const [a, b, own] = [stored('a'), stored('b'), stored('own', SELF_ROASTED)];
    expect(canJoin([a, b], [a])).toBeTrue();
    expect(canJoin([a, own], [a])).toBeFalse();
    expect(canJoin([a, own], [own])).toBeFalse();
    expect(canJoin([a], [a])).toBeFalse();
  });
});
