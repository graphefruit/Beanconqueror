import { applyAndroidTextZoom, measureTextScale } from '../text-scale';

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

describe('applyAndroidTextZoom', () => {
  afterEach(() => (document.documentElement.style.fontSize = ''));

  it('grows rem and em with the system text size', () => {
    applyAndroidTextZoom(document, 130);
    expect(document.documentElement.style.fontSize).toBe('130%');
    expect(measureTextScale(document)).toBeCloseTo(1.3, 2);
    applyAndroidTextZoom(document, 200);
    expect(measureTextScale(document)).toBe(2);
  });

  it('keeps the default size without a usable zoom', () => {
    for (const zoom of [undefined, 100, 0, -50, Number.NaN, '130']) {
      applyAndroidTextZoom(document, zoom);
      expect(document.documentElement.style.fontSize).toBe('');
    }
  });
});
