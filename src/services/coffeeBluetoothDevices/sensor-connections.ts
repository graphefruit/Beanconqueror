import { Capacitor } from '@capacitor/core';

import { PeripheralData } from '../../classes/devices/ble.types';
import { Logger } from '../../classes/devices/common/logger';
import { BluetoothTypes } from '../../classes/devices/types';
import { messageOf } from '../ports/port-result';

type Connect = (
  deviceId: string,
  connected: (data: PeripheralData) => void,
  lost: (reason: unknown) => void,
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

interface Listening {
  readonly sensor: ConnectedSensor;
  /** Knows of the loss, so another failed attempt is no news to it. */
  toldLost: boolean;
}

interface SensorConnection {
  readonly sensors: Map<SensorKind, Listening>;
  startedBy: SensorKind;
  startedAt: number;
  /** The plugin connects, is connected or connects again on its own. */
  live: boolean;
  /** Set while connected. */
  data?: PeripheralData;
  /** The app has ended it. */
  left: boolean;
}

/** Android gives up a direct connection after 30 s. */
const ANDROID_CONNECT_MS = 35_000;

function connectNatively(
  deviceId: string,
  kind: SensorKind,
  connected: (data: PeripheralData) => void,
  lost: (reason: unknown) => void,
): void {
  if (kind === BluetoothTypes.TEMPERATURE) {
    ble.autoConnect(deviceId, connected, lost);
  } else {
    ble.connect(deviceId, connected, lost);
  }
}

/**
 * The connections of pressure sensors and thermometers. One device can be both,
 * but the plugin has one connection per device and answers only the last caller:
 * the two kinds share it, and it ends when the last of them leaves.
 */
export class SensorConnections {
  private readonly connections = new Map<string, SensorConnection>();
  private readonly logger = new Logger('SensorConnections');

  /**
   * Throws where the plugin refuses to start; then neither callback follows.
   * `shared` only for a device that sends each value in a characteristic of its
   * own: the plugin keeps one listener for each.
   */
  public connect(
    deviceId: string,
    kind: SensorKind,
    shared: boolean,
    sensor: ConnectedSensor,
  ): void {
    if (!shared) {
      connectNatively(
        deviceId,
        kind,
        (data) => void sensor.connected(data),
        () => void sensor.lost(),
      );
      return;
    }
    const key = deviceId.toLowerCase();
    let connection = this.connections.get(key);
    if (!connection || connection.left) {
      connection = {
        sensors: new Map(),
        startedBy: kind,
        startedAt: 0,
        live: false,
        left: false,
      };
      this.connections.set(key, connection);
    }
    const listening = { sensor, toldLost: false };
    connection.sensors.set(kind, listening);
    if (
      connection.live &&
      !this.mayBeDead(connection) &&
      (connection.sensors.size > 1 || connection.startedBy !== kind)
    ) {
      this.join(connection, kind, listening);
      return;
    }
    try {
      this.start(
        deviceId,
        connection,
        connection.sensors.has(BluetoothTypes.TEMPERATURE) &&
          this.mayBeDead(connection)
          ? BluetoothTypes.TEMPERATURE
          : kind,
      );
    } catch (error) {
      connection.live = false;
      connection.sensors.delete(kind);
      throw error;
    }
  }

  /** Whether leaving the device as one kind may leave it connected as the other. */
  public isShared(deviceId: string): boolean {
    const connection = this.connections.get(deviceId.toLowerCase());
    return !!connection && !connection.left;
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

  /** What the plugin told of the device when it connected; undefined while it is not. */
  public connectedData(deviceId: string): PeripheralData | undefined {
    return this.connections.get(deviceId.toLowerCase())?.data;
  }

  /**
   * Android drops a waiting connection without a word when Bluetooth is turned
   * off. A `ble.connect` has its answer within ANDROID_CONNECT_MS, else it is gone.
   */
  private mayBeDead(connection: SensorConnection): boolean {
    return (
      connection.live &&
      !connection.data &&
      Capacitor.getPlatform() === 'android' &&
      (connection.startedBy === BluetoothTypes.TEMPERATURE ||
        Date.now() - connection.startedAt > ANDROID_CONNECT_MS)
    );
  }

  private join(
    connection: SensorConnection,
    kind: SensorKind,
    listening: Listening,
  ): void {
    const { data } = connection;
    if (data) {
      // Later, as the plugin answers: the caller goes on first.
      queueMicrotask(() => {
        if (
          connection.data === data &&
          connection.sensors.get(kind) === listening
        ) {
          void listening.sensor.connected(data);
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
    connection.startedAt = Date.now();
    connection.live = true;
    connectNatively(
      deviceId,
      kind,
      (data) => {
        connection.data = data;
        for (const listening of [...connection.sensors.values()]) {
          listening.toldLost = false;
          void listening.sensor.connected(data);
        }
      },
      (reason) => {
        const auto = kind === BluetoothTypes.TEMPERATURE;
        // Where it could not even start, as Bluetooth is off, no device is named.
        const refused = !(reason as { id?: string } | undefined)?.id;
        connection.data = undefined;
        connection.live =
          auto && !refused && Capacitor.getPlatform() !== 'android';
        this.tellLost(connection);
        if (!auto || !refused) {
          this.keepThermometer(deviceId, connection);
        }
      },
    );
  }

  private tellLost(connection: SensorConnection): void {
    const all = [...connection.sensors.values()];
    // A pressure sensor asks for its next connection itself.
    connection.sensors.delete(BluetoothTypes.PRESSURE);
    for (const listening of all) {
      if (!listening.toldLost) {
        listening.toldLost = true;
        void listening.sensor.lost();
      }
    }
  }

  /**
   * A thermometer relies on the plugin to connect again. `ble.connect` does not,
   * and on Android `ble.autoConnect` is asked anew: the next scan makes the
   * plugin forget a device that is neither connected nor asked for.
   */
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
