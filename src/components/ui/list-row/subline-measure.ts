import { SublinePartWidth } from './subline-fit';

/** Minimal shape of a subline group needed to measure its natural widths. */
export interface MeasurableSublinePart {
  readonly pieces: readonly string[];
  readonly short?: string;
  readonly yields?: boolean;
  readonly sign?: unknown;
}

// The stylistic set of the app (ss04) widens I and l; a canvas knows no
// font features, so texts are measured in the DOM with these properties.
const FONT_PROPERTIES = [
  'fontStyle',
  'fontWeight',
  'fontSize',
  'fontFamily',
  'fontFeatureSettings',
] as const;

/** What sets the widths of a subline's texts, from its computed style. */
export interface SublineFont {
  readonly style: Readonly<Record<(typeof FONT_PROPERTIES)[number], string>>;
  readonly key: string;
  /** The dot before each part, 1em wide. */
  readonly dot: number;
}

/** The width and font of a subline as last observed in a row of its kind. */
export interface SublineLine {
  readonly width: number;
  readonly font: SublineFont | 'free';
}

/** A sign before its word with the room after it, in em (`app-card-sign`). */
const SIGN_EM = 1.4;

const MAX_CACHE_ENTRIES = 2000;
const widthCache = new Map<string, number>();
// Widths taken while a font still loads hold only until the next measuring.
const passWidths = new Map<string, number>();
const queued = new Map<string, { text: string; font: SublineFont }>();
const lines = new Map<string, SublineLine>();
let probe: HTMLElement | undefined;

/** Called with the width; what it returns runs after all of one report. */
type WidthListener = (width: number) => (() => void) | undefined;

const listeners = new Map<Element, WidthListener>();
let sharedObserver: ResizeObserver | undefined;

/**
 * Watches `element` with one shared ResizeObserver for all cards and calls
 * `onWidth` whenever the browser reports a new content width after layout.
 * What `onWidth` returns runs after all elements of the same report, so
 * their missing texts are measured in one go.
 */
export function observeSubline(
  element: Element,
  onWidth: WidthListener,
): () => void {
  if (!sharedObserver) {
    const observer = new ResizeObserver((entries) => {
      const rest = entries.map((entry) =>
        listeners.get(entry.target)?.(entry.contentRect.width),
      );
      for (const step of rest) {
        step?.();
      }
    });
    sharedObserver = observer;
    // A font swapped in changes every width: observing again reports them.
    document.fonts?.addEventListener('loadingdone', () => {
      widthCache.clear();
      passWidths.clear();
      for (const observed of listeners.keys()) {
        observer.unobserve(observed);
        observer.observe(observed);
      }
    });
  }
  listeners.set(element, onWidth);
  sharedObserver.observe(element);
  return () => {
    listeners.delete(element);
    sharedObserver?.unobserve(element);
  };
}

/**
 * The font of a subline from its computed style, or `'free'` when the
 * subline has no line limit (large text).
 */
export function sublineFont(style: CSSStyleDeclaration): SublineFont | 'free' {
  if (style.maxHeight === 'none') {
    return 'free';
  }
  const font = Object.fromEntries(
    FONT_PROPERTIES.map((property) => [property, style[property]]),
  ) as SublineFont['style'];
  return {
    style: font,
    key: FONT_PROPERTIES.map((property) => font[property]).join('|'),
    dot: parseFloat(style.fontSize),
  };
}

/** Remembers the line of a row of `kind`, for the next row of that kind. */
export function rememberSublineLine(kind: string, line: SublineLine): void {
  if (lines.size >= MAX_CACHE_ENTRIES) {
    lines.clear();
  }
  lines.set(kind, line);
}

/** The line last observed in a row of `kind`. */
export function sublineLine(kind: string): SublineLine | undefined {
  return lines.get(kind);
}

/** The known width of `text`; asked for by the next measuring if unknown. */
function textWidth(text: string, font: SublineFont): number | undefined {
  const key = `${font.key}\0${text}`;
  const width = widthCache.get(key) ?? passWidths.get(key);
  if (width === undefined) {
    queued.set(key, { text, font });
  }
  return width;
}

function measuringBox(): HTMLElement {
  if (!probe) {
    probe = document.createElement('div');
    probe.setAttribute('aria-hidden', 'true');
    probe.style.cssText =
      'position:fixed;top:0;left:0;width:0;height:0;overflow:hidden;' +
      'visibility:hidden;contain:strict;pointer-events:none';
  }
  return probe;
}

/**
 * Measures all texts asked for since the last time: all are written first,
 * then read, so one layout of a hidden, contained box serves them all.
 * Widths taken while a font loads are not kept beyond the next measuring.
 */
export function measureQueuedTexts(): void {
  passWidths.clear();
  if (queued.size === 0) {
    return;
  }
  const box = measuringBox();
  const spans = [...queued].map(([key, { text, font }]) => {
    const span = document.createElement('span');
    // One text a line, so no kerning between neighbours adds to a width.
    Object.assign(span.style, font.style, {
      display: 'block',
      width: 'max-content',
      whiteSpace: 'nowrap',
    });
    span.textContent = text;
    box.append(span);
    return [key, span] as const;
  });
  queued.clear();
  document.body.append(box);
  const settled = !document.fonts || document.fonts.status === 'loaded';
  if (settled && widthCache.size + spans.length > MAX_CACHE_ENTRIES) {
    widthCache.clear();
  }
  for (const [key, span] of spans) {
    (settled ? widthCache : passWidths).set(
      key,
      span.getBoundingClientRect().width,
    );
  }
  box.replaceChildren();
  box.remove();
}

/**
 * The natural widths of all subline parts (including their leading 1em dot)
 * and the available line width (`.parts` extends 1em into the start margin)
 * from widths measured before; none while a text is unknown, which the next
 * `measureQueuedTexts` measures.
 */
export function measureSublineParts(
  parts: readonly MeasurableSublinePart[],
  subWidth: number,
  font: SublineFont,
): { parts: SublinePartWidth[]; width: number } | undefined {
  const measured: SublinePartWidth[] = [];
  let complete = true;
  for (const part of parts) {
    const longText = part.short ? part.pieces[0] : part.pieces.join(' · ');
    const long = textWidth(longText, font);
    const short = part.short ? textWidth(part.short, font) : long;
    if (long === undefined || short === undefined) {
      complete = false;
      continue;
    }
    // The dot is 1em wide.
    const lead = font.dot * (part.sign ? 1 + SIGN_EM : 1);
    measured.push({
      long: lead + long,
      short: lead + short,
      yields: Boolean(part.yields),
    });
  }
  return complete ? { parts: measured, width: subWidth + font.dot } : undefined;
}

/** Forgets all measured widths and lines (for tests). */
export function clearSublineWidthCache(): void {
  widthCache.clear();
  passWidths.clear();
  queued.clear();
  lines.clear();
}
