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

  it('sets whole numbers under each other from their last digit', () => {
    expect(places('99,5', '100,0')).toBe('>1|9>0|9>0|,|5>0');
    expect(places('100,0', '99,5')).toBe('1>|0>9|0>9|,|0>5');
    expect(places('', '36')).toBe('>3|>6');
  });

  it('sets what follows a sign under each other from that on, so that no digit moves for it', () => {
    expect(places('14,5', '15')).toBe('1|4>5|,5>');
    expect(places('15', '15,5')).toBe('1|5|>,|>5');
    expect(places('9.5', '10')).toBe('>1|9>0|.5>');
    // The turns of a grinder have two signs, or one while nobody has named the mark.
    expect(places('2.4.7', '2.4.8')).toBe('2|.|4|.|7>8');
    expect(places('2.4', '2.4.1')).toBe('2|.|4|>.|>1');
  });

  it('lets what goes leave as one, whatever its length', () => {
    expect(places('112,25', '9')).toBe('11>|2>9|,25>');
  });
});
