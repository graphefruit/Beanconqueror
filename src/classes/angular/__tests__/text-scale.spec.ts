import {
  applyAndroidTextZoom,
  appTextScale,
  followAndroidTextZoom,
  measureTextScale,
  refreshTextScale,
} from '../text-scale';

/**
 * The default text size again, also in the shared signal: a zoom applied
 * here measures it anew, and the specs after this one read it.
 */
function restoreTextSize(): void {
  document.documentElement.style.fontSize = '';
  refreshTextScale(document);
}

describe('measureTextScale', () => {
  afterEach(restoreTextSize);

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
  afterEach(restoreTextSize);

  it('grows rem and em with the system text size', () => {
    applyAndroidTextZoom(document, 130);
    expect(document.documentElement.style.fontSize).toBe('130%');
    expect(measureTextScale(document)).toBeCloseTo(1.3, 2);
    applyAndroidTextZoom(document, 200);
    expect(measureTextScale(document)).toBe(2);
  });

  it('leaves the root size alone without a usable zoom', () => {
    // Web and iOS have no Android value; a root size set there must stay.
    document.documentElement.style.fontSize = '200%';
    for (const zoom of [undefined, 0, -50, Number.NaN, '130']) {
      applyAndroidTextZoom(document, zoom);
      expect(document.documentElement.style.fontSize).toBe('200%');
    }
  });

  it('goes back to the default size at 100', () => {
    applyAndroidTextZoom(document, 130);
    applyAndroidTextZoom(document, 100);
    expect(document.documentElement.style.fontSize).toBe('');
  });
});

describe('followAndroidTextZoom', () => {
  afterEach(restoreTextSize);

  it('applies the zoom of the start and each new one of the system', () => {
    const page = Object.assign(new EventTarget(), {
      document,
      bqAndroidTextZoom: 130,
    });
    followAndroidTextZoom(page);
    expect(document.documentElement.style.fontSize).toBe('130%');

    page.bqAndroidTextZoom = 160;
    page.dispatchEvent(new Event('bqandroidtextzoom'));
    expect(document.documentElement.style.fontSize).toBe('160%');

    page.bqAndroidTextZoom = 100;
    page.dispatchEvent(new Event('bqandroidtextzoom'));
    expect(document.documentElement.style.fontSize).toBe('');
  });
});

describe('appTextScale', () => {
  afterEach(restoreTextSize);

  it('follows a new system text size and a refresh', () => {
    const scale = appTextScale();
    expect(scale()).toBe(1);
    applyAndroidTextZoom(document, 200);
    expect(scale()).toBe(2);
    document.documentElement.style.fontSize = '130%';
    refreshTextScale(document);
    expect(scale()).toBeCloseTo(1.3, 2);
  });
});
