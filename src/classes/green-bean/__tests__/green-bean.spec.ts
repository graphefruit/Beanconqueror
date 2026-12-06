import { GreenBean } from '../green-bean';

// Times carry their zone, so the age is the same in Berlin and in UTC.
describe('GreenBean age', () => {
  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date('2026-03-30T09:00:00Z'));
  });

  afterEach(() => {
    jasmine.clock().uninstall();
  });

  function ageOf(date: string): number {
    const greenBean = new GreenBean();
    greenBean.date = date;
    return greenBean.beanAgeInDays();
  }

  it('counts the full days since its date', () => {
    expect(ageOf('2026-03-20T09:00:00.000Z')).toBe(10);
    // Across the switch to summer time in Berlin (29 March).
    expect(ageOf('2026-03-28T10:00:00.000Z')).toBe(1);
  });

  it('counts a day only once it is over', () => {
    expect(ageOf('2026-03-30T08:00:00.000Z')).toBe(0);
    expect(ageOf('2026-03-29T09:00:00.001Z')).toBe(0);
  });

  it('is 0 days old without a readable date', () => {
    expect(ageOf('')).toBe(0);
    expect(ageOf('not a date')).toBe(0);
  });
});
