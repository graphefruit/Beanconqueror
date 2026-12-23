import { BrewFlow } from '../../classes/brew/brewFlow';
import type { Recording } from './brew-session-driver';

export const rounded = (value: number) => Number(value.toFixed(3));
export const least = (values: readonly number[]) => Math.min(...values);

/**
 * A series in two numbers: how many samples it has, and the sum of each value
 * times its place. A sample with another value or at another place changes it.
 */
function counted(values: readonly number[]): [count: number, sum: number] {
  return [
    values.length,
    rounded(values.reduce((sum, value, i) => sum + value * (i + 1), 0)),
  ];
}

/** The time a sample is stored with: "29.10" is the tenth of its second, not the first. */
function timeOf({ brew_time }: { brew_time: string }): number {
  const [second, place] = brew_time.split('.').map(Number);
  return second + place / 100;
}

/**
 * The flow with each reading. An endless one counts as 0: that is wrong today,
 * see 'has no endless flow when the weight changes between the first two
 * readings', and with it the numbers of those brews will change.
 */
const flowOf = (samples: BrewFlow['realtimeFlow']) =>
  samples.map(({ flow_value }) =>
    Number.isFinite(flow_value) ? flow_value : 0,
  );

/** Every series of a graph that has samples, each as counted() says. */
export function inNumbers(flow: BrewFlow): Record<string, [number, number]> {
  const clock = (time: string) => Date.parse(`2026-01-15T${time}`);
  const series = {
    // Milliseconds since the first reading.
    readAt: flow.weight.map(
      ({ timestamp }) => clock(timestamp) - clock(flow.weight[0].timestamp),
    ),
    weightTime: flow.weight.map(timeOf),
    weight: flow.weight.map((sample) => sample.actual_weight),
    weightBefore: flow.weight.map((sample) => sample.old_weight),
    smoothed: flow.weight.map((sample) => sample.actual_smoothed_weight),
    raw: flow.weight.map((sample) => sample.not_mutated_weight),
    flow: flowOf(flow.realtimeFlow),
    flowPerSecond: flow.waterFlow.map(({ value }) => value),
    secondWeight: flow.weightSecond.map((sample) => sample.actual_weight),
    secondFlow: flowOf(flow.realtimeFlowSecond),
    pressureTime: flow.pressureFlow.map(timeOf),
    pressure: flow.pressureFlow.map((sample) => sample.actual_pressure),
    temperatureTime: flow.temperatureFlow.map(timeOf),
    temperature: flow.temperatureFlow.map(
      (sample) => sample.actual_temperature,
    ),
    water: flow.waterDispensed.map((sample) => sample.actual),
    waterPerSecond: flow.waterDispensedFlowSecond.map(
      (sample) => sample.actual,
    ),
    predictedFlow: flow.brewbyweight.map((frame) => frame.average_flow_rate),
  };
  return Object.fromEntries(
    Object.entries(series)
      .filter(([, values]) => values.length > 0)
      .map(([name, values]) => [name, counted(values)]),
  );
}

/** What `value` says for each moment, one every `ms`. */
function readings(
  seconds: number,
  value: (second: number) => number,
  ms: number,
): number[][] {
  return Array.from({ length: (seconds * 1000) / ms }, (_, i) => [
    i * ms,
    value((i * ms) / 1000),
  ]);
}

/** A scale that reports every tenth of a second what `grams` says for it. */
export function weighed(
  seconds: number,
  grams: (second: number) => number,
): Recording {
  const shown = (second: number) => Math.round(grams(second) * 10) / 10;
  return { readings: readings(seconds, shown, 100) };
}

/** A pour of 5 g a second. */
export const STEADY_POUR = weighed(30, (second) => 5 * second);

/** A pressure sensor that reports every `ms` what `bar` says for it. */
export function pressed(
  seconds: number,
  bar: (second: number) => number,
  ms = 100,
): Recording {
  return { pressure: readings(seconds, bar, ms) };
}
