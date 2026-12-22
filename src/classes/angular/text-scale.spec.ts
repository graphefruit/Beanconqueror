import { isLargeText } from './text-scale';

describe('isLargeText', () => {
  it('counts the measured 130 % as large text, though rem rounds below', () => {
    expect(isLargeText(1.2998)).toBeTrue();
    expect(isLargeText(1.3)).toBeTrue();
    expect(isLargeText(2)).toBeTrue();
  });

  it('keeps smaller text sizes as they are', () => {
    expect(isLargeText(1.25)).toBeFalse();
    expect(isLargeText(1)).toBeFalse();
  });
});
