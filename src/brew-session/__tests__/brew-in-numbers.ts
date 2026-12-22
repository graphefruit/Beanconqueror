import { BrewFlow } from '../../classes/brew/brewFlow';
import type { Recording } from './brew-session-driver';

/**
 * Stands in for a number that is wrong today. An itKnownWrong() says what is
 * right, and it alone turns red once the number is.
 */
export const WRONG_TODAY = jasmine.any(Number);

export const rounded = (value: number) => Number(value.toFixed(3));
export const least = (values: readonly number[]) => Math.min(...values);

/**
 * A series in two numbers: how many samples it has, and their sum, which any
 * other sample changes.
 */
function counted(values: readonly number[]): [count: number, sum: number] {
  return [values.length, rounded(values.reduce((a, b) => a + b, 0))];
}

/**
 * The flow with each reading. The second one is 0 here: where a brew begins
 * with a weight it is endless today, which an itKnownWrong() describes.
 */
const flowOf = (samples: BrewFlow['realtimeFlow']) =>
  samples.map(({ flow_value }, index) => (index === 1 ? 0 : flow_value));

/** Every series of a graph that has samples. */
export function inNumbers(flow: BrewFlow): Record<string, [number, number]> {
  const clock = (time: string) => Date.parse(`2026-01-15T${time}`);
  const series = {
    // Milliseconds since the first reading.
    readAt: flow.weight.map(
      ({ timestamp }) => clock(timestamp) - clock(flow.weight[0].timestamp),
    ),
    weight: flow.weight.map((sample) => sample.actual_weight),
    weightBefore: flow.weight.map((sample) => sample.old_weight),
    smoothed: flow.weight.map((sample) => sample.actual_smoothed_weight),
    raw: flow.weight.map((sample) => sample.not_mutated_weight),
    flow: flowOf(flow.realtimeFlow),
    // The first second is 0 here too: with an endless flow in it, it has none today.
    flowPerSecond: flow.waterFlow.map(({ brew_time, value }) =>
      brew_time === '0' ? 0 : value,
    ),
    secondWeight: flow.weightSecond.map((sample) => sample.actual_weight),
    secondFlow: flowOf(flow.realtimeFlowSecond),
    pressure: flow.pressureFlow.map((sample) => sample.actual_pressure),
    temperature: flow.temperatureFlow.map(
      (sample) => sample.actual_temperature,
    ),
    water: flow.waterDispensed.map((sample) => sample.actual),
    predictedFlow: flow.brewbyweight.map((frame) => frame.average_flow_rate),
  };
  return Object.fromEntries(
    Object.entries(series)
      .filter(([, values]) => values.length > 0)
      .map(([name, values]) => [name, counted(values)]),
  );
}

/** A scale that reports every tenth of a second what `grams` says for it. */
export function weighed(
  seconds: number,
  grams: (second: number) => number,
): Recording {
  return {
    readings: Array.from({ length: seconds * 10 }, (_, tenth) => [
      tenth * 100,
      Math.round(grams(tenth / 10) * 10) / 10,
    ]),
  };
}
