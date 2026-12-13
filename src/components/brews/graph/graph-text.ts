/**
 * Size of the texts the graph draws on its canvas (values, time, cursor and
 * marks), which the web view's text size does not reach: one size for all of
 * them, grown with the user's text size.
 */

/** CSS px at the default text size: the caption size. */
export const GRAPH_FONT_PX = 14;
/** Never below the smallest text of the app (micro, 0.75rem). */
const MIN_FONT_PX = 12;
/** The text stops growing here, so the lines keep their room. */
export const GRAPH_TEXT_MAX = 2;
/** From this text size on, labels take their short forms. */
export const GRAPH_SHORT_FROM = 1.5;

/** The graph's text size in CSS px for the user's text size (1 = 16px). */
export function graphFontPx(textScale = 1): number {
  const scale = Number.isFinite(textScale) ? textScale : 1;
  return Math.max(MIN_FONT_PX, GRAPH_FONT_PX * Math.min(GRAPH_TEXT_MAX, scale));
}

/** Whether labels take their short forms at this text size. */
export function graphShortLabels(textScale = 1): boolean {
  return graphFontPx(textScale) >= GRAPH_FONT_PX * GRAPH_SHORT_FROM;
}

/** Entries kept before the widths are measured anew, e.g. for live values. */
const KEPT_WIDTHS = 512;

/**
 * Widths of texts on a canvas by font and text, measured once each, so a
 * frame that draws the same texts measures none.
 */
export class TextWidths {
  private readonly widths = new Map<string, number>();

  /** Width of `text` in the current font of `ctx`, in its pixels. */
  public of(ctx: CanvasRenderingContext2D, text: string): number {
    const key = `${ctx.font}|${text}`;
    let width = this.widths.get(key);
    if (width === undefined) {
      if (this.widths.size >= KEPT_WIDTHS) {
        this.widths.clear();
      }
      width = ctx.measureText(text).width;
      this.widths.set(key, width);
    }
    return width;
  }
}
