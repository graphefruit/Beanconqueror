import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import type { IBrewGraphs } from '../../../interfaces/brew/iBrewGraphs';
import type { ISettings } from '../../../interfaces/settings/iSettings';
import type { Viewport } from '../graph/brew-chart-port';
import {
  customSeriesId,
  fixedSeriesLabelKey,
  initiallyVisible,
  isCustomId,
  seriesColour,
  type FixedSeriesId,
  type SeriesDef,
  type SeriesId,
  type Translate,
} from '../graph/series-def';

/** What a chip of the live graph shows for one series. */
export interface LiveSeriesChip {
  readonly visible: boolean;
  readonly color: string | undefined;
  readonly name: string | undefined;
}

/** Toggle key of each fixed series (as `toggleChartLines` takes it) and its series. */
export const LIVE_SERIES_IDS = {
  weight: 'weight',
  calc_flow: 'flowPerSecond',
  realtime_flow: 'realtimeFlow',
  pressure: 'pressure',
  temperature: 'temperature',
  weightSecond: 'weightSecond',
  realtimeFlowSecond: 'realtimeFlowSecond',
  waterDispensed: 'waterDispensed',
  waterDispensedFlowSecond: 'waterDispensedFlowSecond',
} as const satisfies Record<string, FixedSeriesId>;

type ToggleKey = keyof typeof LIVE_SERIES_IDS;

/**
 * Chip state per fixed series, keyed like `toggleChartLines`. Custom metrics
 * sit apart, because an imported metric may share a fixed series' key.
 */
export type LiveSeriesState = Readonly<
  Partial<Record<ToggleKey, LiveSeriesChip>>
> & { readonly custom: Readonly<Record<string, LiveSeriesChip>> };

/** The series a chip toggles: a fixed one by its key, else the custom metric of that key. */
export function liveSeriesId(toggleKey: string): SeriesId {
  return Object.prototype.hasOwnProperty.call(LIVE_SERIES_IDS, toggleKey)
    ? LIVE_SERIES_IDS[toggleKey as ToggleKey]
    : customSeriesId(toggleKey);
}

/** Chips of the live series in the colours of the theme; series without a definition have none. */
export function liveSeriesState(
  defs: readonly SeriesDef[],
  hidden: ReadonlySet<SeriesId>,
  dark: boolean,
): LiveSeriesState {
  const state: Partial<Record<ToggleKey, LiveSeriesChip>> = {};
  const custom: Record<string, LiveSeriesChip> = {};
  const toggleKeys = new Map<SeriesId, ToggleKey>(
    Object.entries(LIVE_SERIES_IDS).map(([key, id]) => [id, key as ToggleKey]),
  );
  for (const def of defs) {
    if (def.kind !== 'live') {
      continue;
    }
    const chip: LiveSeriesChip = {
      visible: !hidden.has(def.id),
      color: seriesColour(def, dark),
      name: def.label,
    };
    if (isCustomId(def.id)) {
      custom[def.id.slice('custom:'.length)] = chip;
    } else {
      state[toggleKeys.get(def.id)] = chip;
    }
  }
  return { ...state, custom };
}

/** A curve of the live graph as the sheet "View" lists it. */
export interface LiveCurve {
  /** The key `toggleChartLines` takes. */
  readonly key: string;
  readonly name: string;
  readonly color: string | undefined;
  readonly visible: boolean;
  /** A custom metric, which may share its key with a fixed series. */
  readonly custom: boolean;
}

/** The fixed series the connected devices deliver, for the chips of the brew form. */
export interface DeliveredCurves {
  readonly ids: ReadonlySet<SeriesId>;
  /** Names them in the language of the app, also before their series are set up. */
  readonly text: Translate;
}

/**
 * The curves the graph has chips for, the fixed series before the custom
 * metrics. With `delivered`, the fixed series in it, even before they are set
 * up (then without colour and not shown); else those set up.
 */
export function liveCurves(
  state: LiveSeriesState,
  delivered?: DeliveredCurves,
): LiveCurve[] {
  const fixed = Object.entries(LIVE_SERIES_IDS)
    .filter(([key, id]) =>
      delivered ? delivered.ids.has(id) : !!state[key as ToggleKey]?.name,
    )
    .map(([key, id]): LiveCurve => {
      const chip = state[key as ToggleKey];
      return {
        key,
        name: delivered ? delivered.text(fixedSeriesLabelKey(id)) : chip.name,
        color: chip?.color,
        visible: chip?.visible ?? false,
        custom: false,
      };
    });
  const custom = Object.entries(state.custom)
    .filter(([, chip]) => !!chip.name)
    .map(([key, chip]): LiveCurve => ({
      key,
      name: chip.name,
      color: chip.color,
      visible: chip.visible,
      custom: true,
    }));
  return [...fixed, ...custom];
}

/** Series the brew form starts with hidden, per settings.graph of its preparation style. */
export function initiallyHidden(
  defs: readonly SeriesDef[],
  graphSettings: IBrewGraphs,
): Set<SeriesId> {
  return new Set(
    defs
      .filter((def) => !initiallyVisible(def, graphSettings))
      .map((def) => def.id),
  );
}

/** The devices the brew form has connected, as its chips ask for them. */
export interface ConnectedDevices {
  scale: boolean;
  scaleTwoWeights: boolean;
  pressure: boolean;
  temperature: boolean;
  /** Type of the connected machine, undefined without one. */
  machine: PreparationDeviceType | undefined;
  style: PREPARATION_STYLE_TYPE | undefined;
}

/**
 * The live series the connected devices deliver, by the rules of the chips,
 * so the graph shows their axes before the first sample.
 */
export function awaitedLiveSeries(devices: ConnectedDevices): Set<SeriesId> {
  const { machine } = devices;
  const ids: SeriesId[] = [];
  if (devices.scale || machine === PreparationDeviceType.METICULOUS) {
    ids.push('weight', 'flowPerSecond', 'realtimeFlow');
  }
  if (
    (devices.pressure && devices.style === PREPARATION_STYLE_TYPE.ESPRESSO) ||
    machine !== undefined
  ) {
    ids.push('pressure');
  }
  if (
    devices.temperature ||
    (machine !== undefined && machine !== PreparationDeviceType.METICULOUS)
  ) {
    ids.push('temperature');
  }
  if (
    machine === PreparationDeviceType.SANREMO_YOU ||
    machine === PreparationDeviceType.GAGGIMATE
  ) {
    ids.push('waterDispensed');
  }
  if (machine === PreparationDeviceType.SANREMO_YOU) {
    ids.push('waterDispensedFlowSecond');
  }
  if (devices.scaleTwoWeights) {
    ids.push('weightSecond', 'realtimeFlowSecond');
  }
  return new Set(ids);
}

/**
 * Width of each live value tile in the 12-column grid: the scale fills two
 * tiles, pressure (espresso only) and temperature one each.
 */
export function liveTileColumns(
  devices: Omit<ConnectedDevices, 'scaleTwoWeights'>,
): number {
  const { machine } = devices;
  if (machine === PreparationDeviceType.METICULOUS) {
    return 4;
  }
  const pressure =
    (devices.pressure || machine !== undefined) &&
    devices.style === PREPARATION_STYLE_TYPE.ESPRESSO;
  const temperature = devices.temperature || machine !== undefined;
  const tiles =
    (devices.scale ? 2 : 0) + (pressure ? 1 : 0) + (temperature ? 1 : 0);
  if (tiles >= 4) {
    return 3;
  }
  if (tiles === 3) {
    return 4;
  }
  if (tiles === 2) {
    return 6;
  }
  return 12;
}

/** Which kinds of sensor the brew form shows a reference line for. */
export interface ReferenceSensors {
  pressure: boolean;
  temperature: boolean;
}

/**
 * The reference series drawn under the live graph, as the brew form had them:
 * weight, flow and water always, pressure and temperature only with such a
 * sensor, a custom metric only next to a live one of the same key, and the
 * second scale never.
 */
export function shownReferenceDefs(
  references: readonly SeriesDef[],
  live: readonly SeriesDef[],
  sensors: ReferenceSensors,
): SeriesDef[] {
  const liveIds = new Set(live.map((def) => def.id));
  return references.filter((def) => {
    if (isCustomId(def.id)) {
      return liveIds.has(def.id);
    }
    switch (def.id) {
      case 'pressure':
        return sensors.pressure;
      case 'temperature':
        return sensors.temperature;
      case 'weightSecond':
      case 'realtimeFlowSecond':
        return false;
      default:
        return true;
    }
  });
}

/** What decides the visible time range of the live graph. */
export interface LiveViewportInput {
  graphTime: ISettings['graph_time'];
  style: PREPARATION_STYLE_TYPE | undefined;
  maximized: boolean;
  timerRunning: boolean;
  hasSamples: boolean;
  /** The timer's seconds. */
  timerSec?: number;
}

/**
 * While the timer runs, or before anything was recorded, the window starts
 * with graph_time (normal or maximized) and grows with the brew, also with a
 * timer alone, e.g. a machine without a scale. A stopped brew with samples,
 * e.g. one being edited or imported, is shown whole.
 */
export function liveViewport(input: LiveViewportInput): Viewport {
  if (!input.timerRunning && input.hasSamples) {
    return { mode: 'fitAll' };
  }
  const times =
    input.style === PREPARATION_STYLE_TYPE.ESPRESSO
      ? input.graphTime.ESPRESSO
      : input.graphTime.FILTER;
  const startSec = input.maximized ? times.FULL_SCREEN : times.NORMAL_SCREEN;
  return input.timerRunning && input.timerSec > 0
    ? { mode: 'grow', startSec, nowSec: input.timerSec }
    : { mode: 'grow', startSec };
}
