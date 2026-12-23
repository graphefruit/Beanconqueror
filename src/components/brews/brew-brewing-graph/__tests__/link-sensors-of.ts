import { DeviceState } from '../../../../stores/devices/device-state';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';

/**
 * Gives a graph that a spec makes without Angular its links to the sensors, as
 * it makes them itself. None is connected at first; the spec connects one to
 * the returned state.
 */
export function linkSensorsOf(graph: object): DeviceState {
  const deviceState = new DeviceState();
  Object.assign(graph, { deviceState });
  const sensorLinks = (graph as BrewBrewingGraphComponent)['linkSensors']();
  Object.assign(graph, { sensorLinks });
  return deviceState;
}
