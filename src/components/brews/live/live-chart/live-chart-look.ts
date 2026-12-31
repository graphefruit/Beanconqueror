import { InjectionToken } from '@angular/core';

import type { UplotRendererOptions } from '../../graph/uplot-renderer';
import type { ChartSource } from './live-chart-rules';

/** What the chart draws in another way than the graph of the old brew form. */
export type LiveChartLook = Pick<
  UplotRendererOptions,
  'growsWithShown' | 'showsGaps' | 'holdsReference' | 'labelsOutside'
> &
  Pick<ChartSource, 'matchesReference'>;

/**
 * The look of the design. A unit test takes it away to compare the chart with that graph:
 * without it both draw the same picture. Once the graph is gone, it is the only look.
 */
export const LIVE_CHART_LOOK = new InjectionToken<LiveChartLook>(
  'LIVE_CHART_LOOK',
  {
    providedIn: 'root',
    factory: () => ({
      growsWithShown: true,
      showsGaps: true,
      holdsReference: true,
      labelsOutside: true,
      matchesReference: true,
    }),
  },
);
