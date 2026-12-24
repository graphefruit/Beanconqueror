import { signal } from '@angular/core';

import {
  sourcesOf,
  suppliersInReach,
  type ConnectedForBrew,
} from '../../../../brew-session/rules/measure-sources';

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
const nothing = () => undefined;

/**
 * Who delivers what to a graph that a spec makes without Angular; it is spread
 * into its fields. `connected` says what is different from an espresso without
 * a device, and is asked each time. It goes with the old graph.
 */
export function sourcesWith(
  connected: () => Partial<ConnectedForBrew> = () => ({}),
) {
  const sources = () => sourcesOf({ ...NOTHING, ...connected() });
  const sourcesInReach = () => suppliersInReach(sources());
  return {
    sources,
    sourcesInReach,
    weighedByScale: () => sourcesInReach().weight === 'scale',
    // Which of them a recording holds is in the specs of BrewSources and of whole brews.
    brewSources: {
      hold: nothing,
      follow: nothing,
      release: nothing,
      machineUnreachable: nothing,
      machineAnswered: nothing,
    },
    preparationStyle: signal(undefined),
  };
}
