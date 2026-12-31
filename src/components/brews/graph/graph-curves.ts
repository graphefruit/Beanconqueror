import type { LiveCurve } from '../brew-brewing-graph/live-series-state';
import {
  isCustomId,
  seriesColour,
  type SeriesDef,
  type SeriesId,
} from './series-def';

/** A line of a graph as the sheet "View", the chips and the names beside it list it. */
export interface GraphCurve extends LiveCurve {
  /** The id of its series. */
  readonly key: SeriesId;
}

/** The lines `defs` in their colours, and whether each is shown. */
export function curvesOf(
  defs: readonly SeriesDef[],
  hidden: ReadonlySet<SeriesId>,
  dark: boolean,
): GraphCurve[] {
  return defs.map((def) => ({
    key: def.id,
    name: def.label,
    color: seriesColour(def, dark),
    visible: !hidden.has(def.id),
    custom: isCustomId(def.id),
  }));
}
