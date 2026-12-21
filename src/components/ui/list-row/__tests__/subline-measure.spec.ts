import {
  clearSublineWidthCache,
  measureSublineParts,
  measureTextWidth,
  observeSubline,
  sublineFont,
} from '../subline-measure';

describe('subline-measure', () => {
  beforeEach(() => {
    clearSublineWidthCache();
  });

  it('returns free when maxHeight is none and extracts font descriptor otherwise', () => {
    const free = { maxHeight: 'none' } as CSSStyleDeclaration;
    expect(sublineFont(free)).toBe('free');

    const limited = {
      maxHeight: '39.2px',
      fontStyle: 'normal',
      fontWeight: '400',
      fontSize: '14px',
      fontFamily: 'Roboto, sans-serif',
    } as CSSStyleDeclaration;
    expect(sublineFont(limited)).toEqual({
      font: 'normal 400 14px Roboto, sans-serif',
      dot: 14,
    });
  });

  it('caches measured text widths per font and text', () => {
    let calls = 0;
    const measure = (value: string) => {
      calls++;
      return value.length * 8;
    };

    expect(measureTextWidth('Arabica', '14px sans-serif', measure)).toBe(56);
    expect(measureTextWidth('Arabica', '14px sans-serif', measure)).toBe(56);
    expect(measureTextWidth('Arabica', '16px sans-serif', measure)).toBe(56);
    expect(calls).toBe(2);
  });

  it('computes long, short and joined-piece widths including the 1em dot', () => {
    const measure = (value: string) => value.length * 10;
    const result = measureSublineParts(
      [
        { pieces: ['Entkoffeiniert'], short: 'Entkoff.' },
        { pieces: ['GH\u00a0150', 'KH\u00a0125'], yields: true },
      ],
      200,
      { font: '14px sans-serif', dot: 14 },
      measure,
    );

    expect(result).toEqual({
      width: 214,
      parts: [
        { long: 14 + 140, short: 14 + 80, yields: false },
        {
          long: 14 + 'GH\u00a0150\u00a0· KH\u00a0125'.length * 10,
          short: 14 + 'GH\u00a0150\u00a0· KH\u00a0125'.length * 10,
          yields: true,
        },
      ],
    });
  });

  it('returns undefined when measurement is unavailable', () => {
    const unavailable = () => undefined;
    expect(
      measureSublineParts(
        [{ pieces: ['Arabica'] }],
        200,
        { font: '14px sans-serif', dot: 14 },
        unavailable,
      ),
    ).toBeUndefined();
    expect(
      measureSublineParts(
        [{ pieces: ['Entkoffeiniert'], short: 'Entkoff.' }],
        200,
        { font: '14px sans-serif', dot: 14 },
        (value) => (value === 'Entkoff.' ? undefined : 100),
      ),
    ).toBeUndefined();
  });

  it('observes and unobserves elements through the shared ResizeObserver', async () => {
    const el = document.createElement('div');
    el.style.width = '180px';
    el.style.height = '20px';
    document.body.appendChild(el);
    const widths: number[] = [];
    const stop = observeSubline(el, (width) => widths.push(width));
    try {
      await new Promise((resolve) => setTimeout(resolve, 60));
      expect(widths.at(-1)).toBeCloseTo(180, 0);
    } finally {
      stop();
      el.remove();
    }
  });
});
