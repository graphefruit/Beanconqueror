import {
  recordingSources,
  sourcesOf,
  type BrewDevices,
  type ConnectedForBrew,
  type MeasureSources,
} from '../brew-session/rules/measure-sources';

/** An espresso without a device. */
const NOTHING: ConnectedForBrew = {
  machine: undefined,
  machineAway: false,
  scale: false,
  scaleSilent: false,
  twoWeights: false,
  pressureSensor: false,
  thermometer: false,
  espresso: true,
  barista: false,
};

/** The sources of a brew with these devices; `later` is what has become of them in it. */
export function sourcesWith(
  begunWith: Partial<ConnectedForBrew>,
  later?: Partial<BrewDevices>,
): MeasureSources {
  const connected = { ...NOTHING, ...begunWith };
  const begun = sourcesOf(connected);
  return later ? recordingSources(begun, { ...connected, ...later }) : begun;
}
