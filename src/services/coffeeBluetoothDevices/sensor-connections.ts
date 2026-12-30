import { PeripheralData } from '../../classes/devices/ble.types';
import { Logger } from '../../classes/devices/common/logger';
import { BluetoothTypes } from '../../classes/devices/types';
import { messageOf } from '../ports/port-result';

type Connect = (
  deviceId: string,
  connected: (data: PeripheralData) => void,
  lost: () => void,
) => void;

declare const ble: {
  connect: Connect;
  autoConnect: Connect;
  withPromises: { disconnect(deviceId: string): Promise<void> };
};

export type SensorKind = BluetoothTypes.PRESSURE | BluetoothTypes.TEMPERATURE;

/** Hears of the connection of a device, once for each kind it is used as. */
export interface ConnectedSensor {
  readonly connected: (data: PeripheralData) => void | Promise<void>;
  readonly lost: () => void | Promise<void>;
}

interface SensorConnection {
  readonly sensors: Map<SensorKind, ConnectedSensor>;
  startedBy: SensorKind;
  /** The plugin connects, is connected or connects again on its own. */
  live: boolean;
  /** Set while connected. */
  data?: PeripheralData;
  /** The app has ended it. */
  left: boolean;
}

/**
 * The connections of pressure sensors and thermometers. One device can be both,
 * but the plugin has one connection per device and answers only the last caller:
 * the two kinds share it, and it ends when the last of them leaves.
 */
export class SensorConnections {
  private readonly connections = new Map<string, SensorConnection>();
  private readonly logger = new Logger('SensorConnections');

  /** Throws where the plugin refuses to start; then neither callback follows. */
  public connect(
    deviceId: string,
    kind: SensorKind,
    sensor: ConnectedSensor,
  ): void {
    const key = deviceId.toLowerCase();
    let connection = this.connections.get(key);
    if (!connection || connection.left) {
      connection = {
        sensors: new Map(),
        startedBy: kind,
        live: false,
        left: false,
      };
      this.connections.set(key, connection);
    }
    connection.sensors.set(kind, sensor);
    if (
      connection.live &&
      (connection.sensors.size > 1 || connection.startedBy !== kind)
    ) {
      this.join(connection, kind, sensor);
      return;
    }
    try {
      this.start(deviceId, connection, kind);
    } catch (error) {
      connection.live = false;
      connection.sensors.delete(kind);
      throw error;
    }
  }

  /** Ends the connection, unless the device is still used as the other kind. */
  public async leave(deviceId: string, kind: SensorKind): Promise<void> {
    const connection = this.connections.get(deviceId.toLowerCase());
    if (connection && !connection.left) {
      if ([...connection.sensors.keys()].some((other) => other !== kind)) {
        connection.sensors.delete(kind);
        return;
      }
      connection.left = true;
    }
    await ble.withPromises.disconnect(deviceId);
  }

  /** Whether `data` is of the connection the device still has as this kind. */
  public isConnected(
    deviceId: string,
    kind: SensorKind,
    data: PeripheralData,
  ): boolean {
    const connection = this.connections.get(deviceId.toLowerCase());
    return (
      !!connection &&
      !connection.left &&
      connection.data === data &&
      connection.sensors.has(kind)
    );
  }

  private join(
    connection: SensorConnection,
    kind: SensorKind,
    sensor: ConnectedSensor,
  ): void {
    const { data } = connection;
    if (data) {
      // Later, as the plugin answers: the caller goes on first.
      queueMicrotask(() => {
        if (
          connection.data === data &&
          connection.sensors.get(kind) === sensor
        ) {
          void sensor.connected(data);
        }
      });
    }
  }

  private start(
    deviceId: string,
    connection: SensorConnection,
    kind: SensorKind,
  ): void {
    connection.startedBy = kind;
    connection.live = true;
    const connected = (data: PeripheralData) => {
      connection.data = data;
      [...connection.sensors.values()].forEach((sensor) => {
        void sensor.connected(data);
      });
    };
    if (kind === BluetoothTypes.TEMPERATURE) {
      ble.autoConnect(deviceId, connected, () => {
        connection.data = undefined;
        [...connection.sensors.values()].forEach((sensor) => {
          void sensor.lost();
        });
      });
      return;
    }
    ble.connect(deviceId, connected, () => {
      connection.data = undefined;
      connection.live = false;
      const sensors = [...connection.sensors.values()];
      // A pressure sensor asks for its next connection itself.
      connection.sensors.delete(BluetoothTypes.PRESSURE);
      sensors.forEach((sensor) => {
        void sensor.lost();
      });
      this.keepThermometer(deviceId, connection);
    });
  }

  /** A thermometer relies on the plugin to connect again, which `ble.connect` does not. */
  private keepThermometer(
    deviceId: string,
    connection: SensorConnection,
  ): void {
    if (
      connection.left ||
      connection.live ||
      !connection.sensors.has(BluetoothTypes.TEMPERATURE)
    ) {
      return;
    }
    try {
      this.start(deviceId, connection, BluetoothTypes.TEMPERATURE);
    } catch (error) {
      connection.live = false;
      this.logger.error(
        'Connecting again could not be started: ' + messageOf(error),
      );
    }
  }
}
