/** What `measure` records of one element; positions are relative to the measured screen. */
export interface ElementMeasure {
  x: number;
  y: number;
  width: number;
  height: number;
  paddingTop: number;
  paddingRight: number;
  paddingBottom: number;
  paddingLeft: number;
  /** Space to the next sibling below; null for the last child. */
  gapAfter: number | null;
  fontSize: number;
  fontWeight: string;
  color: string;
  /** The first background that is not transparent, from the element up. */
  background: string;
}

/** Element name → its measure; null when the screen does not show it. */
export type ScreenMeasure = Record<string, ElementMeasure | null>;

export interface Deviation {
  element: string;
  property: string;
  app: string | number | null;
  frame: string | number | null;
}

const CHANNELS = /^rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)$/;

/** Colours one step of rounding apart are the same; the app and the frames write them differently. */
function sameColour(a: unknown, b: unknown): boolean {
  const [ca, cb] = [String(a).match(CHANNELS), String(b).match(CHANNELS)];
  if (!ca || !cb) {
    return false;
  }
  return [1, 2, 3, 4].every((i) => {
    const scale = i === 4 ? 255 : 1;
    const [x, y] = [ca[i] ?? '1', cb[i] ?? '1'].map(Number);
    return Math.abs(x - y) * scale <= 2;
  });
}

/**
 * The differences between the app and a concept frame, element by element: lengths beyond
 * `tolerancePx`, colours more than a rounding step apart, any other difference in weight, and elements only one side shows.
 */
export function compare(
  app: ScreenMeasure,
  frame: ScreenMeasure,
  tolerancePx = 2,
): Deviation[] {
  const deviations: Deviation[] = [];
  for (const element of new Set([...Object.keys(app), ...Object.keys(frame)])) {
    const a = app[element] ?? null;
    const f = frame[element] ?? null;
    if (a === null || f === null) {
      if (a !== f) {
        deviations.push({
          element,
          property: 'present',
          app: a === null ? 'missing' : 'shown',
          frame: f === null ? 'missing' : 'shown',
        });
      }
      continue;
    }
    for (const property of Object.keys(a) as (keyof ElementMeasure)[]) {
      const [av, fv] = [a[property], f[property]];
      const differs =
        typeof av === 'number' && typeof fv === 'number'
          ? Math.abs(av - fv) > tolerancePx
          : !sameColour(av, fv) && av !== fv;
      if (differs) {
        deviations.push({ element, property, app: av, frame: fv });
      }
    }
  }
  return deviations;
}
