import type { Suppliers } from '../../../../brew-session/rules/measure-sources';
import type { ClockTime } from '../../../../brew-session/rules/timer-status';
import type { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import type { IBrewGraphs } from '../../../../interfaces/brew/iBrewGraphs';
import type { AppText } from '../../../../interfaces/i18n/appText';
import type { IGraphColors } from '../../../../interfaces/settings/iGraphColors';
import type { BrewTarget } from '../../../../stores/brews/live-view-rules';
import {
  awaitedLiveSeries,
  LIVE_SERIES_IDS,
  seriesToHide,
  shownReferenceDefs,
  type LiveCurve,
} from '../../brew-brewing-graph/live-series-state';
import type { ChartAnnotation, Viewport } from '../../graph/brew-chart-port';
import { brewMarks } from '../../graph/brew-marks';
import {
  FIXED_SERIES_IDS,
  fixedSeriesDef,
  isCustomId,
  seriesColour,
  seriesDefsFor,
  type SeriesDef,
  type SeriesId,
  type SeriesSource,
  type Translate,
} from '../../graph/series-def';

/** What the lines of a chart follow from. */
export interface ChartSource {
  readonly live: SeriesSource;
  readonly reference: SeriesSource | null;
  readonly colors: IGraphColors;
  readonly text: Translate;
  /** The lines of a screen that leaves no choice; all of them without it. */
  readonly only?: readonly SeriesId[];
}

/**
 * Every line that a device can send, what an imported shot has measured
 * besides, and the lines of the reference. A chart is built anew for another
 * line, so they are all there from the start, also of a device that joins only
 * in the middle of the brew.
 */
export function chartSeries({
  live,
  reference,
  colors,
  text,
  only,
}: ChartSource): SeriesDef[] {
  const own = [
    ...FIXED_SERIES_IDS.map((id) => fixedSeriesDef(id, 'live', colors, text)),
    ...seriesDefsFor(live, 'live', colors, text).filter(({ id }) =>
      isCustomId(id),
    ),
  ];
  const compared = reference
    ? shownReferenceDefs(
        seriesDefsFor(reference, 'reference', colors, text),
        own,
      )
    : [];
  const all = [...own, ...compared];
  return only ? all.filter(({ id }) => only.includes(id)) : all;
}

/**
 * The lines that there is anything of: somebody sends them, they are recorded, or the
 * reference has them. The others have no axis and cannot be chosen.
 */
export function availableLines(
  defs: readonly SeriesDef[],
  suppliers: Suppliers,
  recorded: readonly SeriesId[],
): ReadonlySet<SeriesId> {
  return new Set([
    ...awaitedLiveSeries(suppliers),
    ...recorded,
    ...defs.filter(({ kind }) => kind === 'reference').map(({ id }) => id),
  ]);
}

/**
 * The lines that can be chosen, in the order in which they are offered: what most brews have
 * first, and last what only an imported shot has measured. One of the reference goes and
 * comes with that of the brew.
 */
export function choosableLines(
  defs: readonly SeriesDef[],
  available: ReadonlySet<SeriesId>,
): SeriesDef[] {
  const order: readonly SeriesId[] = Object.values(LIVE_SERIES_IDS);
  const place = ({ id }: SeriesDef) =>
    isCustomId(id) ? order.length : order.indexOf(id);
  return defs
    .filter(({ kind, id }) => kind === 'live' && available.has(id))
    .sort((a, b) => place(a) - place(b));
}

/** The lines that the user has switched on or off in a brew. */
export type SwitchedLines = ReadonlyMap<SeriesId, boolean>;

/** Two more lines among five, about the machine rather than about the cup. */
const HIDDEN_AT_FIRST: SwitchedLines = new Map<SeriesId, boolean>([
  ['waterDispensed', false],
  ['waterDispensedFlowSecond', false],
]);

/** The lines that are switched off, by the user or before anybody has chosen. */
export function hiddenLines(
  defs: readonly SeriesDef[],
  settings: IBrewGraphs,
  switched: SwitchedLines,
): ReadonlySet<SeriesId> {
  return seriesToHide(
    defs,
    settings,
    new Map([...HIDDEN_AT_FIRST, ...switched]),
  );
}

/** Lines as the sheet "View" and the chips list them, each with its id as the key. */
export function curvesOf(
  defs: readonly SeriesDef[],
  hidden: ReadonlySet<SeriesId>,
  dark: boolean,
): LiveCurve[] {
  return defs.map((def) => ({
    key: def.id,
    name: def.label,
    color: seriesColour(def, dark),
    visible: !hidden.has(def.id),
    custom: isCustomId(def.id),
  }));
}

/** What a brew has to mark, its times as the session has measured them or as corrected. */
export interface MarkedMoments {
  readonly bloom?: ClockTime;
  readonly firstDrip?: ClockTime;
  /** See brewTarget(). */
  readonly target?: BrewTarget | null;
}

/**
 * The marks of a brew that a session runs. The target is a line only where something ends
 * the brew: at the water that somebody wants to pour nothing does.
 */
export function liveMarks(
  { bloom, firstDrip, target }: MarkedMoments,
  style: PREPARATION_STYLE_TYPE | undefined,
  text: AppText,
  language: string,
): ChartAnnotation[] {
  return brewMarks(
    {
      coffee_blooming_time: bloom?.seconds,
      coffee_blooming_time_milliseconds: bloom?.milliseconds,
      coffee_first_drip_time: firstDrip?.seconds,
      coffee_first_drip_time_milliseconds: firstDrip?.milliseconds,
      preparationDeviceBrew: undefined,
    },
    style,
    text,
    language,
    { programTarget: target && target.by !== 'water' ? target.grams : 0 },
  );
}

/** Whoever works out the marks does so each second of a brew, and nearly always gets the same. */
export function sameMarks(
  a: readonly ChartAnnotation[],
  b: readonly ChartAnnotation[],
): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * The window of a running brew without the clock, while samples come: they carry it
 * along by themselves, and a tick would cost one more frame.
 */
export function windowBesideSamples(
  viewport: Viewport,
  lastSample: number,
): Viewport {
  return viewport.mode === 'grow' && viewport.nowSec <= lastSample + 1
    ? { ...viewport, nowSec: undefined }
    : viewport;
}
