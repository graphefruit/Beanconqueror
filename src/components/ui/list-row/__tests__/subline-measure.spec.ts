import {
  clearSublineWidthCache,
  measureQueuedTexts,
  measureSublineParts,
  observeSubline,
  rememberSublineLine,
  SublineFont,
  sublineFont,
  sublineLine,
} from '../subline-measure';

describe('subline-measure', () => {
  const font = sublineFont({
    maxHeight: '39.2px',
    fontStyle: 'normal',
    fontWeight: '400',
    fontSize: '14px',
    fontFamily: 'sans-serif',
    fontFeatureSettings: 'normal',
  } as CSSStyleDeclaration) as SublineFont;

  /** The width of `text` in `font`, as the DOM lays it out. */
  function domWidth(text: string): number {
    const span = document.createElement('span');
    Object.assign(span.style, font.style, { whiteSpace: 'nowrap' });
    span.textContent = text;
    document.body.append(span);
    const width = span.getBoundingClientRect().width;
    span.remove();
    return width;
  }

  beforeEach(() => {
    clearSublineWidthCache();
  });

  it('returns free when maxHeight is none and takes the font properties otherwise', () => {
    expect(sublineFont({ maxHeight: 'none' } as CSSStyleDeclaration)).toBe(
      'free',
    );
    expect(font).toEqual({
      style: {
        fontStyle: 'normal',
        fontWeight: '400',
        fontSize: '14px',
        fontFamily: 'sans-serif',
        fontFeatureSettings: 'normal',
      },
      key: 'normal|400|14px|sans-serif|normal',
      dot: 14,
    });
  });

  it('measures the texts of several cards in one go, with the 1em dot', () => {
    const first = [
      { pieces: ['Entkoffeiniert'], short: 'Entkoff.' },
      { pieces: ['GH 150', 'KH 125'], yields: true },
    ];
    const second = [{ pieces: ['Full City Roast'] }];
    expect(measureSublineParts(first, 200, font)).toBeUndefined();
    expect(measureSublineParts(second, 200, font)).toBeUndefined();

    const original = Object.getOwnPropertyDescriptor(
      Element.prototype,
      'getBoundingClientRect',
    ).value as (this: Element) => DOMRect;
    let written: number | undefined;
    spyOn(Element.prototype, 'getBoundingClientRect').and.callFake(function (
      this: Element,
    ) {
      written ??= this.parentElement?.childElementCount;
      return original.call(this);
    });
    measureQueuedTexts();
    // All four texts were written before the first was read.
    expect(written).toBe(4);

    expect(measureSublineParts(first, 200, font)).toEqual({
      width: 214,
      parts: [
        {
          long: 14 + domWidth('Entkoffeiniert'),
          short: 14 + domWidth('Entkoff.'),
          yields: false,
        },
        {
          long: 14 + domWidth('GH 150 · KH 125'),
          short: 14 + domWidth('GH 150 · KH 125'),
          yields: true,
        },
      ],
    });
    expect(measureSublineParts(second, 200, font)?.parts.length).toBe(1);
  });

  it('keeps no width taken while a font still loads beyond its own measuring', () => {
    spyOnProperty(document.fonts, 'status', 'get').and.returnValue('loading');
    const parts = [{ pieces: ['Arabica'] }];
    measureSublineParts(parts, 200, font);
    measureQueuedTexts();
    expect(measureSublineParts(parts, 200, font)).toBeDefined();

    measureQueuedTexts();
    expect(measureSublineParts(parts, 200, font)).toBeUndefined();
  });

  it('remembers the last line of a kind of row', () => {
    expect(sublineLine('1|0')).toBeUndefined();
    rememberSublineLine('1|0', { width: 180, font });
    expect(sublineLine('1|0')).toEqual({ width: 180, font });
  });

  it('observes, reports again once a font has come, and unobserves', async () => {
    const el = document.createElement('div');
    el.style.width = '180px';
    el.style.height = '20px';
    document.body.appendChild(el);
    const widths: number[] = [];
    let finished = 0;
    const stop = observeSubline(el, (width) => {
      widths.push(width);
      return () => {
        finished++;
      };
    });
    try {
      await new Promise((resolve) => setTimeout(resolve, 60));
      expect(widths.at(-1)).toBeCloseTo(180, 0);
      expect(finished).toBe(widths.length);

      document.fonts.dispatchEvent(new Event('loadingdone'));
      await new Promise((resolve) => setTimeout(resolve, 60));
      expect(widths.length).toBe(2);
    } finally {
      stop();
      el.remove();
    }
  });
});
