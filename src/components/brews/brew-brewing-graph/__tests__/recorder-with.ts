import { signal } from '@angular/core';

import { BrewEnd } from '../../../../brew-session/brew-end';
import { FlowRecorder } from '../../../../brew-session/flow-recorder';
import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { FlowSeriesBuffer } from '../../graph/flow-series-buffer';
import type { SeriesId } from '../../graph/series-def';

/**
 * What a graph records with, for a spec that makes one without Angular. It is
 * spread into its fields before `flow_profile_raw`, which the recorder takes.
 *
 * @param seconds what the clock of the brew shows
 */
export function recorderWith(flow = new BrewFlow(), seconds = () => 0) {
  const liveBuffer = new FlowSeriesBuffer();
  const recorder = new FlowRecorder(
    { seconds, now: () => Date.now() },
    liveBuffer,
  );
  recorder.load(flow);
  return {
    recorder,
    liveBuffer,
    brewEnd: new BrewEnd(),
    hasFlowProfile: recorder.hasData,
    importedSeries: signal<readonly SeriesId[]>([]),
  };
}
