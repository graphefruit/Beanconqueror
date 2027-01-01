import type { WeightStop } from '../../../../brew-session/brew-session';
import type { Suppliers } from '../../../../brew-session/rules/measure-sources';
import type { ClockTime } from '../../../../brew-session/rules/timer-status';
import type { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import type { IBrewGraphs } from '../../../../interfaces/brew/iBrewGraphs';
import type { AppText } from '../../../../interfaces/i18n/appText';
import type { IGraphColors } from '../../../../interfaces/settings/iGraphColors';
import { clockText } from '../../../../stores/core/clock-text';
import { numberText } from '../../../../stores/core/number-text';
import {
  awaitedLiveSeries,
  LIVE_SERIES_IDS,
  seriesToHide,
  shownReferenceDefs,
  type LiveCurve,
} from '../../brew-brewing-graph/live-series-state';
import type { ChartAnnotation, Viewport } from '../../graph/brew-chart-port';
import { brewMarks } from '../../graph/brew-marks';
import { matchedToLines } from '../../graph/reference-look';
import {
  FIXED_SERIES_IDS,
  fixedSeriesDef,
  isCustomId,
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
  /** The reference looks like the lines it belongs to, see matchedToLines(). */
  readonly matchesReference?: boolean;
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
  matchesReference,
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
  const all = [
    ...own,
    ...(matchesReference ? matchedToLines(compared, own, colors) : compared),
  ];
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

/** `switched` with one line shown that was hidden, or hidden that was shown. */
export function withLineSwitched(
  switched: SwitchedLines,
  { key, visible }: Pick<LiveCurve, 'key' | 'visible'>,
): SwitchedLines {
  return new Map([...switched, [key as SeriesId, !visible]]);
}

/** What a brew has to mark, its times as the session has measured them or as corrected. */
export interface MarkedMoments {
  readonly bloom?: ClockTime;
  readonly firstDrip?: ClockTime;
  /** Where the app ends the brew, see BrewSession. */
  readonly stopsAt?: WeightStop | null;
}

/**
 * The marks of a brew that a session runs, named to stand around the plot. The line at a
 * weight says where the app stops it, not where its bar leads: that of a pour over goes to
 * its water, past the weight at which the webhook is called. Where nobody weighs the brew,
 * nothing stops it at a weight.
 */
export function liveMarks(
  { weight }: Pick<Suppliers, 'weight'>,
  { bloom, firstDrip, stopsAt }: MarkedMoments,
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
    { programTarget: weight === null ? 0 : (stopsAt?.grams ?? 0) },
  ).map((mark) => ({ ...mark, ...outsideNameOf(mark, text, language) }));
}

/** The words of the bar below the chart, and the time or the weight of the mark beside them. */
function outsideNameOf(
  { id, t, t2 = t, y, short }: ChartAnnotation,
  text: AppText,
  language: string,
): Pick<ChartAnnotation, 'label' | 'short' | 'figure'> {
  const time = clockText(t2, { hours: true });
  switch (id) {
    case 'bloom':
      return { label: short, short: undefined, figure: time };
    case 'firstDrip':
      return {
        label: text('BREW_DETAIL_FIRST_DRIP'),
        short: text('BREW_BAR.FIRST_DRIP_SHORT'),
        figure: time,
      };
    case 'target':
      return {
        label: text('GRAPH_MARK_STOP'),
        short: undefined,
        figure: numberText(y, language, { max: 1 }),
      };
  }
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
