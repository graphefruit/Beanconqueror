/** How much of its square a drawing takes, as shares of it. */
type Area = readonly [left: number, top: number, right: number, bottom: number];

/**
 * The drawings of grinders and methods, measured (`drawn-areas.spec.ts`): some stand small
 * in the middle of their square, some reach from edge to edge of it.
 */
const AREAS: Readonly<Record<string, Area>> = {
  mill: [0.23, 0.05, 0.83, 0.93],
  'mill-electric': [0.26, 0.08, 0.74, 0.89],
  'mill-hand': [0.23, 0.09, 0.81, 0.88],
  'preparation-aeropress': [0.287, 0.125, 0.719, 0.875],
  'preparation-aeropress-inverted': [0.285, 0.125, 0.715, 0.873],
  'preparation-april-brewer': [0.12, 0.145, 0.875, 0.855],
  'preparation-bialetti': [0.22, 0.12, 0.777, 0.882],
  'preparation-blue-dripper': [0.182, 0.175, 0.83, 0.823],
  'preparation-cafec-flower': [0.16, 0.245, 0.845, 0.757],
  'preparation-cafelat': [0.168, 0.07, 0.833, 0.945],
  'preparation-chemex': [0.26, 0.085, 0.745, 0.912],
  'preparation-cold-brew': [0.225, 0.115, 0.85, 0.89],
  'preparation-cold-drip': [0.34, 0.03, 0.665, 0.968],
  'preparation-custom': [0.125, 0.205, 0.863, 0.792],
  'preparation-december-dripper': [0.225, 0.255, 0.785, 0.743],
  'preparation-decent-espresso': [0.03, 0.045, 0.968, 0.953],
  'preparation-delter-press': [0.305, 0.085, 0.695, 0.91],
  'preparation-dripper': [0.18, 0.26, 1, 0.743],
  'preparation-espro-bloom': [0.155, 0.225, 0.845, 0.777],
  'preparation-fellow-stagg': [0.307, 0.13, 0.695, 0.873],
  'preparation-flair': [0, 0.07, 0.998, 0.93],
  'preparation-frenchpress': [0.216, 0.15, 0.784, 0.853],
  'preparation-gaggimate': [0.114, 0, 0.886, 1],
  'preparation-gaggiuino': [0.293, 0.188, 0.691, 0.811],
  'preparation-gina': [0.313, 0.04, 0.69, 0.958],
  'preparation-hand-lever': [0, 0.09, 0.78, 0.907],
  'preparation-hario-switch': [0.223, 0.145, 0.775, 0.86],
  'preparation-hario-woodneck': [0.24, 0.07, 1, 0.935],
  'preparation-hsiao-50': [0.212, 0.237, 0.785, 0.772],
  'preparation-kalita-wave': [0.147, 0.31, 0.868, 0.695],
  'preparation-karlsbader-kanne': [0.225, 0.077, 0.877, 1],
  'preparation-kono': [0.138, 0.29, 0.858, 0.728],
  'preparation-meticulous': [0.29, 0.123, 0.709, 0.87],
  'preparation-mocca-master': [0.055, 0.04, 0.943, 0.963],
  'preparation-move2': [0.18, 0.115, 0.793, 0.885],
  'preparation-orea': [0.125, 0.205, 0.81, 0.795],
  'preparation-origami': [0.18, 0.29, 0.825, 0.71],
  'preparation-portafilter': [0.155, 0.155, 0.845, 0.845],
  'preparation-ratio-six-coffee-brewer': [0.072, 0.07, 0.927, 0.932],
  'preparation-rok': [0.125, 0.035, 0.88, 0.963],
  'preparation-sanremo-you': [0.184, 0.225, 0.881, 0.784],
  'preparation-siphon': [0.258, 0.02, 0.743, 0.978],
  'preparation-swanneck': [0.037, 0.175, 0.953, 0.83],
  'preparation-tornado-duo': [0.145, 0.205, 0.853, 0.795],
  'preparation-tricolate': [0.34, 0.03, 0.665, 0.968],
  'preparation-turkish': [0.207, 0.175, 1, 0.825],
  'preparation-v60': [0.153, 0.287, 0.85, 0.722],
  'preparation-xbloom': [0.313, 0.122, 0.688, 0.907],
  'preparation-xenia': [0.105, 0.199, 0.893, 0.856],
};

/** Wide and dark, these look larger than others of the same width. */
const LOOKS_LARGE: ReadonlySet<string> = new Set([
  'preparation-decent-espresso',
  'preparation-mocca-master',
  'preparation-ratio-six-coffee-brewer',
  'preparation-sanremo-you',
  'preparation-xenia',
]);

/** Dark enough to stand off the sand of their tile; the others are about as light as it is. */
const DARK: ReadonlySet<string> = new Set([
  'mill',
  'mill-electric',
  'mill-hand',
  'preparation-decent-espresso',
  'preparation-gaggiuino',
  'preparation-meticulous',
  'preparation-mocca-master',
  'preparation-move2',
  'preparation-ratio-six-coffee-brewer',
  'preparation-sanremo-you',
  'preparation-xenia',
]);

/** Mostly glass: the shadows an edge is made of would show through and darken it. */
const SEE_THROUGH: ReadonlySet<string> = new Set([
  'preparation-cold-drip',
  'preparation-delter-press',
  'preparation-fellow-stagg',
  'preparation-frenchpress',
  'preparation-hario-switch',
  'preparation-hario-woodneck',
  'preparation-siphon',
  'preparation-tornado-duo',
  'preparation-tricolate',
]);

/** How a drawing stands in its tile, for `app-thumb`. */
export interface Drawing {
  /** Styles that place it there. */
  readonly place: {
    /** The drawn part of the square, as a share of its side. */
    readonly '--wide': number;
    readonly '--high': number;
    /** From the middle of the drawn part to the middle of the square. */
    readonly '--aside': number;
    readonly '--down': number;
    /** How much of the width of the tile the drawn part may take, in percent. */
    readonly '--most': number;
  };
  /** It is pale and would be lost on the sand without an edge; not for see-through ones. */
  readonly needsEdge: boolean;
  /** It is see-through: small, a finer edge tells it from the sand. */
  readonly isGlass: boolean;
}

/**
 * How to show the drawing `picture`, an icon or the path of its file, so that all of them
 * look equally large in their tile; null for any other picture.
 */
export function drawingOf(picture: string): Drawing | null {
  const name = /beanconqueror-([a-z0-9-]+)(?:\.svg)?$/.exec(picture)?.[1] ?? '';
  const area = AREAS[name];
  if (!area) {
    return null;
  }
  const [left, top, right, bottom] = area;
  return {
    place: {
      '--wide': right - left,
      '--high': bottom - top,
      '--aside': 0.5 - (left + right) / 2,
      '--down': 0.5 - (top + bottom) / 2,
      '--most': LOOKS_LARGE.has(name) ? 82 : 92,
    },
    needsEdge: !DARK.has(name) && !SEE_THROUGH.has(name),
    isGlass: SEE_THROUGH.has(name),
  };
}
