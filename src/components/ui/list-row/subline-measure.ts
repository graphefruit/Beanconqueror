import { SublinePartWidth } from './subline-fit';

/** Minimal shape of a subline group needed to measure its natural widths. */
export interface MeasurableSublinePart {
  readonly pieces: readonly string[];
  readonly short?: string;
  readonly yields?: boolean;
}

/** Font metrics read once from the subline element's computed style. */
export interface SublineFont {
  readonly font: string;
  readonly dot: number;
}

const MAX_CACHE_ENTRIES = 2000;
const widthCache = new Map<string, number>();

let canvasContext: CanvasRenderingContext2D | null | undefined;

const resizeListeners = new WeakMap<Element, (width: number) => void>();
let sharedObserver: ResizeObserver | undefined;

/**
 * Watches `element` with one shared ResizeObserver for all cards and calls
 * `onWidth` whenever the browser reports a new content width after layout.
 */
export function observeSubline(
  element: Element,
  onWidth: (width: number) => void,
): () => void {
  if (!sharedObserver) {
    sharedObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        resizeListeners.get(entry.target)?.(entry.contentRect.width);
      }
    });
  }
  resizeListeners.set(element, onWidth);
  sharedObserver.observe(element);
  return () => {
    resizeListeners.delete(element);
    sharedObserver?.unobserve(element);
  };
}

/**
 * Extracts the font descriptor and dot width (1em) from a subline's computed
 * style, or `'free'` when the subline has no line limit (large text).
 */
export function sublineFont(style: CSSStyleDeclaration): SublineFont | 'free' {
  if (style.maxHeight === 'none') {
    return 'free';
  }
  const dot = parseFloat(style.fontSize);
  const font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  return { font, dot };
}

function getCanvasContext(): CanvasRenderingContext2D | null {
  if (canvasContext === undefined) {
    canvasContext = document.createElement('canvas').getContext('2d');
  }
  return canvasContext;
}

/** Measures `text` in `font` with a bounded cache shared across cards. */
export function measureTextWidth(
  text: string,
  font: string,
  measure: (
    value: string,
    descriptor: string,
  ) => number | undefined = measureWithCanvas,
): number | undefined {
  const key = `${font}\0${text}`;
  const cached = widthCache.get(key);
  if (cached !== undefined) {
    return cached;
  }
  const measured = measure(text, font);
  if (measured === undefined) {
    return undefined;
  }
  if (widthCache.size >= MAX_CACHE_ENTRIES) {
    widthCache.clear();
  }
  widthCache.set(key, measured);
  return measured;
}

function measureWithCanvas(text: string, font: string): number | undefined {
  const ctx = getCanvasContext();
  if (!ctx) {
    return undefined;
  }
  if (ctx.font !== font) {
    ctx.font = font;
  }
  return ctx.measureText(text).width;
}

/**
 * Computes the natural widths of all subline parts (including their leading
 * 1em dot) and the available line width (`.parts` extends 1em into the start
 * margin) without forcing DOM layout reads.
 */
export function measureSublineParts(
  parts: readonly MeasurableSublinePart[],
  subWidth: number,
  metrics: SublineFont,
  measure?: (value: string, descriptor: string) => number | undefined,
): { parts: SublinePartWidth[]; width: number } | undefined {
  const measured: SublinePartWidth[] = [];
  for (const part of parts) {
    const longText = part.short ? part.pieces[0] : part.pieces.join('\u00a0· ');
    const longWidth = measureTextWidth(longText, metrics.font, measure);
    if (longWidth === undefined) {
      return undefined;
    }
    const long = metrics.dot + longWidth;
    let short = long;
    if (part.short) {
      const shortWidth = measureTextWidth(part.short, metrics.font, measure);
      if (shortWidth === undefined) {
        return undefined;
      }
      short = metrics.dot + shortWidth;
    }
    measured.push({
      long,
      short,
      yields: Boolean(part.yields),
    });
  }
  return { parts: measured, width: subWidth + metrics.dot };
}

/** Clears cached text widths (for tests). */
export function clearSublineWidthCache(): void {
  widthCache.clear();
}
