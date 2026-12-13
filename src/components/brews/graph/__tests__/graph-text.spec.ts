import {
  GRAPH_FONT_PX,
  graphFontPx,
  graphShortLabels,
  TextWidths,
} from '../graph-text';

describe('graph text', () => {
  it('grows with the text size from the caption size, up to twice it', () => {
    expect(graphFontPx()).toBe(GRAPH_FONT_PX);
    expect(graphFontPx(1.5)).toBe(21);
    expect(graphFontPx(2)).toBe(28);
    expect(graphFontPx(3.1)).toBe(28);
  });

  it('never gets smaller than 12 px', () => {
    expect(graphFontPx(0.8)).toBe(12);
    expect(graphFontPx(0)).toBe(12);
    expect(graphFontPx(Number.NaN)).toBe(GRAPH_FONT_PX);
  });

  it('takes the short forms from 150 % on', () => {
    expect(graphShortLabels()).toBeFalse();
    expect(graphShortLabels(1.49)).toBeFalse();
    expect(graphShortLabels(1.5)).toBeTrue();
    expect(graphShortLabels(4)).toBeTrue();
  });

  it('measures a text once per font', () => {
    const measured: string[] = [];
    const ctx = {
      font: '14px sans-serif',
      measureText: (text: string) => {
        measured.push(`${ctx.font}|${text}`);
        return { width: text.length * 7 };
      },
    } as unknown as CanvasRenderingContext2D;
    const widths = new TextWidths();

    expect(widths.of(ctx, '36')).toBe(14);
    expect(widths.of(ctx, '36')).toBe(14);
    ctx.font = '28px sans-serif';
    expect(widths.of(ctx, '36')).toBe(14);
    expect(measured).toEqual(['14px sans-serif|36', '28px sans-serif|36']);
  });

  it('forgets the widths once it holds many, then measures anew', () => {
    let count = 0;
    const ctx = {
      font: '14px sans-serif',
      measureText: () => {
        count++;
        return { width: 1 };
      },
    } as unknown as CanvasRenderingContext2D;
    const widths = new TextWidths();
    for (let i = 0; i <= 512; i++) {
      widths.of(ctx, String(i));
    }
    widths.of(ctx, '0');
    expect(count).toBe(514);
  });
});
