import moment from 'moment';

import { BrewFlow, IBrewWeightFlow } from '../../classes/brew/brewFlow';
import { cutPauses } from './timer-pause-rules';

/** A brew's times that a cut moves along with the flow profile. */
export interface FlowCutBrewTimes {
  coffee_first_drip_time?: number;
  coffee_first_drip_time_milliseconds?: number;
  coffee_blooming_time?: number;
  coffee_blooming_time_milliseconds?: number;
}

/** The amounts of a brew that are weighed. */
const WEIGHED_AMOUNTS = ['brew_quantity', 'brew_beverage_quantity'] as const;
export type WeighedAmount = (typeof WEIGHED_AMOUNTS)[number];

/** The weights at the end of a cut, by the amount of the brew each one is. */
export type FlowCutWeights = Partial<Record<WeighedAmount, number>>;

/** The cut flow profile and the brew times that change with it. */
export interface FlowCut extends FlowCutBrewTimes {
  flowProfile: BrewFlow;
}

/** What the cut dialog hands back on save. */
export interface FlowCutSave extends FlowCut, FlowCutWeights {
  brew_time: number;
  brew_time_milliseconds: number;
}

/** The brew fields a saved cut sets. */
export interface FlowCutBrewFields extends FlowCutBrewTimes {
  brew_time: number;
  brew_time_milliseconds: number;
  brew_beverage_quantity: number;
  brew_quantity: number;
}

interface TimedSample {
  brew_time: string;
  timestamp: string;
}

function samplesOf(flowProfile: BrewFlow): TimedSample[][] {
  return [
    flowProfile.weight,
    flowProfile.pressureFlow,
    flowProfile.temperatureFlow,
    flowProfile.weightSecond,
    flowProfile.waterFlow,
    flowProfile.realtimeFlow,
    flowProfile.realtimeFlowSecond,
    flowProfile.waterDispensed,
    flowProfile.waterDispensedFlowSecond,
    flowProfile.brewbyweight,
    ...Object.values(flowProfile.customMetrics ?? {}),
  ];
}

/**
 * The time of the last sample in seconds, the upper end of a cut. Samples
 * without a brew time get it from their timestamp, in place: older imports
 * stored timestamps but left brew_time empty, and the cut needs it.
 */
export function calculateCutBounds(flowProfile: BrewFlow | undefined): number {
  let max = 0;
  if (flowProfile) {
    const arraysToCheck = samplesOf(flowProfile);

    const firstSample = arraysToCheck.find((arr) => arr?.length > 0)?.[0];
    if (firstSample) {
      const start = moment(firstSample.timestamp, 'HH:mm:ss.SSS', true);
      const startTime = Number.parseFloat(firstSample.brew_time);
      for (const arr of arraysToCheck) {
        for (const sample of arr ?? []) {
          if (!sample.brew_time?.trim()) {
            const timestamp = moment(sample.timestamp, 'HH:mm:ss.SSS', true);
            if (!start.isValid() || !timestamp.isValid()) {
              throw new Error(
                'Cannot recover brew time from invalid timestamp',
              );
            }
            sample.brew_time = (
              timestamp.diff(start, 'seconds', true) +
              (Number.isFinite(startTime) ? startTime : 0)
            ).toFixed(3);
          }
        }
      }
    }

    for (const arr of arraysToCheck) {
      if (arr && arr.length > 0) {
        const t = parseFloat(arr[arr.length - 1].brew_time);
        if (!isNaN(t) && t > max) {
          max = t;
        }
      }
    }
  }
  return Number(max.toFixed(3));
}

/**
 * The last weight up to `upper` seconds, never below 0; undefined when nothing
 * was weighed.
 */
function weightAt(
  samples: IBrewWeightFlow[] | undefined,
  upper: number,
): number | undefined {
  if (!samples?.length) {
    return undefined;
  }
  for (let i = samples.length - 1; i >= 0; i--) {
    if (parseFloat(samples[i].brew_time) <= upper) {
      return Math.max(0, Number(samples[i].actual_weight.toFixed(2)));
    }
  }
  return 0;
}

/**
 * Whether the weights are a shot taken over from the history of a machine: the
 * app smooths each weight it records itself. The id of the shot does not tell,
 * as later brews copy it with the settings of the machine, and for the
 * Meticulous older versions stored none.
 */
function takenOverFromMachine(samples: IBrewWeightFlow[] | undefined): boolean {
  return (
    !!samples?.some((sample) => sample.actual_weight > 0) &&
    samples.every((sample) => sample.actual_smoothed_weight === 0)
  );
}

/**
 * The weights at the end of a cut at `upper` seconds, told apart as the brew
 * form records them: the cup of an espresso stands on the scale, so the weight
 * is its beverage; onto the scale of every other brew the water is poured, and
 * a second weight is the beverage below. A shot taken over from a machine and a
 * brew `handedOver` by another app come with the weight of the cup, whatever
 * kind of brew it is.
 */
export function cutWeights(
  flowProfile: BrewFlow | undefined,
  upper: number,
  { espresso, handedOver }: { espresso: boolean; handedOver: boolean },
): FlowCutWeights {
  const weight = weightAt(flowProfile?.weight, upper);
  if (espresso || handedOver || takenOverFromMachine(flowProfile?.weight)) {
    return { brew_beverage_quantity: weight };
  }
  return {
    brew_quantity: weight,
    brew_beverage_quantity: weightAt(flowProfile?.weightSecond, upper),
  };
}

/**
 * The amounts of `brew` that its graph weighs, without one that was not
 * entered: a cut leaves it empty.
 */
export function weighedAmounts(
  brew: FlowCutWeights,
  weights: FlowCutWeights,
): WeighedAmount[] {
  return WEIGHED_AMOUNTS.filter(
    (amount) => brew[amount] > 0 && weights[amount] !== undefined,
  );
}

/**
 * The amounts of `brew` that the weights of a cut replace: as in a recording,
 * only a weight above 0 is one. The brew keeps the others.
 */
export function replacedAmounts(
  brew: FlowCutWeights,
  weights: FlowCutWeights,
): WeighedAmount[] {
  return weighedAmounts(brew, weights).filter((amount) => weights[amount] > 0);
}

/** A time in seconds and milliseconds, moved `shiftMs` earlier, not below 0. */
function shiftTime(
  seconds: number,
  milliseconds: number,
  shiftMs: number,
): [number, number] {
  if (!(seconds > 0 || milliseconds > 0)) {
    return [seconds, milliseconds];
  }
  const shifted = seconds * 1000 + milliseconds - shiftMs;
  if (shifted <= 0) {
    return [0, 0];
  }
  return [Math.floor(shifted / 1000), Math.round(shifted % 1000)];
}

/**
 * Keeps the samples from `lower` to `upper` seconds and moves them so the
 * first kept sample starts at 0. Weights keep their absolute values; first
 * drip and blooming time of `brew` move along.
 */
export function performFlowCut(
  flowProfile: BrewFlow,
  lower: number,
  upper: number,
  brew?: FlowCutBrewTimes,
): FlowCut {
  let shiftSeconds = lower;
  let minTime = Infinity;
  for (const arr of samplesOf(flowProfile)) {
    const firstItem = arr?.find((item) => parseFloat(item.brew_time) >= lower);
    if (firstItem) {
      minTime = Math.min(minTime, parseFloat(firstItem.brew_time));
    }
  }
  if (minTime !== Infinity) {
    shiftSeconds = minTime;
  }
  const shiftMs = Math.round(shiftSeconds * 1000);

  const processArray = <T extends TimedSample>(arr: T[]): T[] => {
    if (!arr) return [];
    return arr
      .filter((item) => {
        const t = parseFloat(item.brew_time);
        return t >= lower && t <= upper;
      })
      .map((item) => ({
        ...item,
        brew_time: (parseFloat(item.brew_time) - shiftSeconds).toFixed(1),
        timestamp: moment(item.timestamp, 'HH:mm:ss.SSS')
          .subtract(shiftMs, 'milliseconds')
          .format('HH:mm:ss.SSS'),
      }));
  };

  const newProfile = new BrewFlow();
  newProfile.weight = processArray(flowProfile.weight);
  newProfile.weightSecond = processArray(flowProfile.weightSecond);
  newProfile.waterFlow = processArray(flowProfile.waterFlow);
  newProfile.realtimeFlow = processArray(flowProfile.realtimeFlow);
  newProfile.realtimeFlowSecond = processArray(flowProfile.realtimeFlowSecond);
  newProfile.pressureFlow = processArray(flowProfile.pressureFlow);
  newProfile.temperatureFlow = processArray(flowProfile.temperatureFlow);
  newProfile.waterDispensed = processArray(flowProfile.waterDispensed);
  newProfile.waterDispensedFlowSecond = processArray(
    flowProfile.waterDispensedFlowSecond,
  );
  newProfile.brewbyweight = processArray(flowProfile.brewbyweight);
  for (const [key, val] of Object.entries(flowProfile.customMetrics ?? {})) {
    newProfile.customMetrics[key] = processArray(val);
  }
  newProfile.customAxes = flowProfile.customAxes || [];
  const pauses = cutPauses(flowProfile.pauses, shiftSeconds, upper);
  if (pauses) {
    newProfile.pauses = pauses;
  }

  const [coffee_first_drip_time, coffee_first_drip_time_milliseconds] =
    shiftTime(
      brew?.coffee_first_drip_time ?? 0,
      brew?.coffee_first_drip_time_milliseconds ?? 0,
      shiftMs,
    );
  const [coffee_blooming_time, coffee_blooming_time_milliseconds] = shiftTime(
    brew?.coffee_blooming_time ?? 0,
    brew?.coffee_blooming_time_milliseconds ?? 0,
    shiftMs,
  );

  return {
    flowProfile: newProfile,
    coffee_first_drip_time,
    coffee_first_drip_time_milliseconds,
    coffee_blooming_time,
    coffee_blooming_time_milliseconds,
  };
}

/** Sets the brew values of a saved cut on `brew`. */
export function applyFlowCut(brew: FlowCutBrewFields, cut: FlowCutSave): void {
  brew.brew_time = cut.brew_time;
  brew.brew_time_milliseconds = cut.brew_time_milliseconds;
  for (const amount of replacedAmounts(brew, cut)) {
    brew[amount] = cut[amount];
  }
  if (cut.coffee_first_drip_time !== undefined) {
    brew.coffee_first_drip_time = cut.coffee_first_drip_time;
    brew.coffee_first_drip_time_milliseconds =
      cut.coffee_first_drip_time_milliseconds;
  }
  if (cut.coffee_blooming_time !== undefined) {
    brew.coffee_blooming_time = cut.coffee_blooming_time;
    brew.coffee_blooming_time_milliseconds =
      cut.coffee_blooming_time_milliseconds;
  }
}

/** The values of `brew` that a cut sets, to take it back with. */
export function flowCutFields({
  brew_time,
  brew_time_milliseconds,
  brew_beverage_quantity,
  brew_quantity,
  coffee_first_drip_time,
  coffee_first_drip_time_milliseconds,
  coffee_blooming_time,
  coffee_blooming_time_milliseconds,
}: FlowCutBrewFields): FlowCutBrewFields {
  return {
    brew_time,
    brew_time_milliseconds,
    brew_beverage_quantity,
    brew_quantity,
    coffee_first_drip_time,
    coffee_first_drip_time_milliseconds,
    coffee_blooming_time,
    coffee_blooming_time_milliseconds,
  };
}
