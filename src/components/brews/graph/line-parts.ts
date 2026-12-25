import type uPlot from 'uplot';

import { lowerBound } from './flow-series-buffer';
import { facetOf } from './overlays/uplot-plugin';

/**
 * A line that is left open where its device was away. Each part is a line of its own: the
 * clip that the library has for gaps would cut the ends askew.
 *
 * @param startsOf the times at which the line goes on after a gap; asked at every draw
 */
export function inParts(
  pathOf: uPlot.Series.PathBuilder,
  startsOf: () => readonly number[],
): uPlot.Series.PathBuilder {
  return (u, index, first, last) => {
    const [times] = facetOf(u, index);
    const starts = startsOf()
      .map((time) => lowerBound(times, time))
      .filter((start) => start > first && start <= last);
    if (starts.length === 0) {
      return pathOf(u, index, first, last);
    }
    const parts = [first, ...starts].map((start, i) =>
      pathOf(u, index, start, (starts[i] ?? last + 1) - 1),
    );
    const stroke = new Path2D();
    parts.forEach((part) => stroke.addPath(part.stroke as Path2D));
    return { ...parts[0], stroke };
  };
}
