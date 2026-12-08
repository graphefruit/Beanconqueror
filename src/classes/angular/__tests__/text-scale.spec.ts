import { measureTextScale } from '../text-scale';

describe('measureTextScale', () => {
  afterEach(() => (document.documentElement.style.fontSize = ''));

  it('measures 1rem against 16px', () => {
    expect(measureTextScale(document)).toBe(1);
    document.documentElement.style.fontSize = '24px';
    expect(measureTextScale(document)).toBe(1.5);
  });

  it('leaves no probe behind', () => {
    const before = document.body.childElementCount;
    measureTextScale(document);
    expect(document.body.childElementCount).toBe(before);
  });
});
