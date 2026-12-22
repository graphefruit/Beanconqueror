import type { BrewFlow, IBrewWaterFlow } from '../../classes/brew/brewFlow';

/**
 * Walks through the whole series. The graph still asks for that with every
 * reading of a running brew, so at least nothing is copied; it no longer will
 * once the recording adds up the flow of its seconds as they end.
 */
function averageOfPositive<T>(
  entries: readonly T[],
  valueOf: (entry: T) => unknown,
): number {
  let sum = 0;
  let count = 0;
  for (const entry of entries) {
    const value = valueOf(entry);
    if (typeof value === 'number' && value > 0) {
      sum += value;
      count++;
    }
  }
  return count > 0 ? sum / count : 0;
}

/** The average of the flow per second of a scale in g/s, over the seconds in which something flowed. */
export function averageScaleFlow(flow: readonly IBrewWaterFlow[]): number {
  return averageOfPositive(flow, (entry) => entry?.value);
}

/**
 * The average flow of a brew in g/s, over the moments something flowed: the
 * flow per second of the scale, else, e.g. on the Meticulous, the realtime
 * flow. 0 without either.
 */
export function averageFlow(flow: BrewFlow | null | undefined): number {
  if (flow?.waterFlow?.length > 0) {
    return averageScaleFlow(flow.waterFlow);
  }
  if (flow?.realtimeFlow?.length > 0) {
    return averageOfPositive(flow.realtimeFlow, (entry) => entry?.flow_value);
  }
  return 0;
}

/** The highest realtime flow of a brew in g/s, 0 without one. */
export function peakFlow(flow: BrewFlow | null | undefined): number {
  let peak = -Infinity;
  for (const entry of flow?.realtimeFlow ?? []) {
    if (Number.isFinite(entry?.flow_value) && entry.flow_value > peak) {
      peak = entry.flow_value;
    }
  }
  return Number.isFinite(peak) ? peak : 0;
}
