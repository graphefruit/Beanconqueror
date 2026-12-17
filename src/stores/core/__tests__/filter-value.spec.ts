import { filterValue, ratingRangeText } from '../filter-value';

describe('filter-value', () => {
  it('keys a value by its kind and the value', () => {
    expect(filterValue('roaster', 'The Barn')).toEqual({
      key: 'roaster:The Barn',
      kind: 'roaster',
      value: 'The Barn',
    });
    expect(filterValue('rating').key).toBe('rating');
  });

  it('words a rating range up to the top as "from", else as a range', () => {
    const number = (value: number) => String(value).replace('.', ',');
    expect(ratingRangeText({ lower: 3, upper: 5 }, 5, number)).toEqual({
      key: 'LIST_CHIP_RATING_FROM',
      params: { lower: '3' },
    });
    expect(ratingRangeText({ lower: -1, upper: 3.5 }, 5, number)).toEqual({
      key: 'LIST_CHIP_RATING_RANGE',
      params: { lower: '0', upper: '3,5' },
    });
  });
});
