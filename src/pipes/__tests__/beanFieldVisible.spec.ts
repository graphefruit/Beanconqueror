import { BeanFieldVisiblePipe } from '../bean/beanFieldVisible';

describe('BeanFieldVisiblePipe', () => {
  const pipe = new BeanFieldVisiblePipe();

  it('shows a field switched on, also while empty', () => {
    expect(pipe.transform({}, [true])).toBeTrue();
    expect(pipe.transform({}, [true, ''])).toBeTrue();
  });

  it('shows a field switched off only with a stored value', () => {
    expect(pipe.transform({}, [false, 4.2])).toBeTrue();
    expect(pipe.transform({}, [false, '12,5'])).toBeTrue();
    expect(pipe.transform({}, [false, 'FILTER'])).toBeTrue();
    expect(pipe.transform({}, [false, true])).toBeTrue();
  });

  for (const empty of [undefined, null, '', 0, '0', false, 'UNKNOWN']) {
    it(`hides a field switched off holding ${JSON.stringify(empty)}`, () => {
      expect(pipe.transform({}, [false, empty])).toBeFalse();
    });
  }
});
