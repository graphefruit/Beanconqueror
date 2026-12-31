import { computed } from '@angular/core';

import type { LiveBrew } from '../../app/brew/brew-flow/live-brew';
import type { BrewSession } from '../../brew-session/brew-session';
import type { BrewBrewingGraphComponent } from './brew-brewing-graph/brew-brewing-graph.component';
import { liveCurves } from './brew-brewing-graph/live-series-state';

/** What the live view of a brew needs besides its session and its graph. */
export interface FormOfLiveBrew extends Pick<
  LiveBrew,
  'bar' | 'sources' | 'stopped$' | 'suppliers' | 'timer' | 'title'
> {
  /** Seconds, 0 until it fell. */
  readonly firstDrip: () => number;
  /** Of the button on its mark. */
  readonly changeFirstDrip: (tap: Event) => void;
  readonly chooseReference: () => void;
}

/** A brew of the form for the live view, which gets nothing else of it. */
export function liveBrewOf(
  session: Pick<BrewSession, 'offers' | 'press'>,
  graph: BrewBrewingGraphComponent,
  { changeFirstDrip, chooseReference, firstDrip, ...form }: FormOfLiveBrew,
): LiveBrew {
  return {
    ...form,
    faults: graph.deviceSilenceHints,
    readings$: graph.readings$,
    firstDrip: {
      seconds: firstDrip,
      button: graph.firstDripButton,
      locate: () => graph.firstDripBox(true),
      correct: changeFirstDrip,
    },
    graph: {
      label: graph.graphLabel,
      curves: computed(() => liveCurves(graph.seriesState())),
      toggleCurve: (key) => graph.toggleChartLines(key),
      chooseReference,
      show: (host, width, height) => graph.showMaximized(host, width, height),
      resize: (width, height) => graph.resizeMaximized(width, height),
      close: () => graph.closeMaximized(),
    },
    canZeroPressure: computed(() => session.offers().has('zeroPressure')),
    zeroPressure: () => session.press('zeroPressure'),
  };
}
