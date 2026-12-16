import moment from 'moment';

import { itKnownWrong } from '../../../test-utils/known-wrong';
import { Bean } from '../../bean/bean';
import { Brew } from '../brew';

/**
 * The age of the bean on the day of the brew. Days in the freezer count only
 * as one day per 90 days, the time before freezing and after thawing counts
 * in full.
 */
describe('Brew bean age on the day of the brew', () => {
  function ageOn(brewDay: string, values: Partial<Bean>): number {
    const bean = Object.assign(new Bean(), values);
    const brew = new Brew();
    brew.config.unix_timestamp = moment(brewDay + 'T19:30:00').unix();
    spyOn(brew, 'getBean').and.returnValue(bean);
    return brew.getCalculatedBeanAge();
  }

  const day = (date: string, addDays: number) =>
    moment(date).add(addDays, 'days').format('YYYY-MM-DD');

  it('counts the days since roasting', () => {
    expect(ageOn('2026-11-15', { roastingDate: '2026-11-01T08:00:00' })).toBe(
      14,
    );
  });

  it('counts whole calendar days, whatever the time of day', () => {
    expect(ageOn('2026-11-01', { roastingDate: '2026-11-01T23:00:00' })).toBe(
      0,
    );
    expect(ageOn('2026-11-02', { roastingDate: '2026-11-01T23:00:00' })).toBe(
      1,
    );
  });

  it('is unknown (-1) without a roasting date', () => {
    expect(ageOn('2026-11-15', {})).toBe(-1);
  });

  it('is unknown (-1) without a bean', () => {
    const brew = new Brew();
    spyOn(brew, 'getBean').and.returnValue(undefined);

    expect(brew.getCalculatedBeanAge()).toBe(-1);
  });

  it('counts 90 days in the freezer as one day for a bean still frozen', () => {
    const roasted = '2026-11-01';
    const frozen = day(roasted, 4);

    expect(
      ageOn(day(frozen, 89), { roastingDate: roasted, frozenDate: frozen }),
    ).toBe(4);
    expect(
      ageOn(day(frozen, 90), { roastingDate: roasted, frozenDate: frozen }),
    ).toBe(5);
    expect(
      ageOn(day(frozen, 180), { roastingDate: roasted, frozenDate: frozen }),
    ).toBe(6);
  });

  it('counts the days after thawing in full again', () => {
    const roasted = '2026-11-01';
    const frozen = day(roasted, 4);
    const thawed = day(frozen, 90);

    expect(
      ageOn(day(thawed, 3), {
        roastingDate: roasted,
        frozenDate: frozen,
        unfrozenDate: thawed,
      }),
    ).toBe(4 + 1 + 3);
  });

  it('counts a short time in the freezer as no day at all', () => {
    const roasted = '2026-11-01';
    const frozen = day(roasted, 2);
    const thawed = day(frozen, 30);

    expect(
      ageOn(day(thawed, 1), {
        roastingDate: roasted,
        frozenDate: frozen,
        unfrozenDate: thawed,
      }),
    ).toBe(2 + 0 + 1);
  });

  itKnownWrong(
    'counts only the days up to a brew made before the bean was frozen',
    'the days up to the freezing count also for an earlier brew',
    () => {
      const roasted = '2026-11-01';

      expect(
        ageOn(day(roasted, 5), {
          roastingDate: roasted,
          frozenDate: day(roasted, 30),
        }),
      ).toBe(5);
    },
  );

  itKnownWrong(
    'keeps the age of a brew made straight from the freezer when the bean is thawed later',
    'the days after thawing are counted back from the brew, the age gets negative',
    () => {
      const roasted = '2026-11-01';
      const frozen = day(roasted, 4);

      expect(
        ageOn(day(frozen, 6), {
          roastingDate: roasted,
          frozenDate: frozen,
          unfrozenDate: day(frozen, 96),
        }),
      ).toBe(4);
    },
  );
});
