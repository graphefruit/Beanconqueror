import {
  SensorLinks,
  SensorListener,
} from '../../../../brew-session/sensor-links';
import { DeviceState } from '../../../../stores/devices/device-state';

const nothing = () => undefined;
/** Without a sensor nobody has anything to tell. */
const NOBODY: SensorListener = {
  pressure: nothing,
  temperature: nothing,
  reached: nothing,
  silent: nothing,
  failed: nothing,
};

/**
 * Gives a graph that a spec makes without Angular its links to the sensors, of
 * which it has none: what a brew does with sensors is in the specs of whole
 * brews and of SensorLinks. It goes with the old graph, as those specs do.
 */
export function linkSensorsOf(graph: object): void {
  const deviceState = new DeviceState();
  const sensorLinks = new SensorLinks(
    {
      pressureSensor: deviceState.pressureDevice,
      thermometer: deviceState.temperatureDevice,
      isSource: () => false,
      running: () => false,
      waitsForWeight: () => false,
      startsAt: () => ({}),
    },
    NOBODY,
  );
  Object.assign(graph, { deviceState, sensorLinks });
}
