import { rolledDigits } from '../digit-roll-rules';

/** "3 6 , 0>5": the places of a number, a changed one with what stood there. */
const places = (from: string, to: string) =>
  rolledDigits(from, to)
    .map(({ was, now }) => (was === now ? now : `${was}>${now}`))
    .join('|');

describe('rolledDigits', () => {
  it('changes only the digits that differ', () => {
    expect(places('36,0', '36,5')).toBe('3|6|,|0>5');
    expect(places('36,5', '37,0')).toBe('3|6>7|,|5>0');
    expect(places('0:59', '1:00')).toBe('0>1|:|5>0|9>0');
  });

  it('sets the numbers under each other from their last digit', () => {
    expect(places('99,5', '100,0')).toBe(' >1|9>0|9>0|,|5>0');
    expect(places('100,0', '99,5')).toBe('1> |0>9|0>9|,|0>5');
    expect(places('', '36')).toBe(' >3| >6');
  });
});
