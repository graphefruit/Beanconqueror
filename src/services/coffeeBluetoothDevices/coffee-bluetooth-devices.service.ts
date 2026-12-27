import { EventEmitter, inject, Service } from '@angular/core';

import { Capacitor } from '@capacitor/core';
import { TranslateService } from '@ngx-translate/core';
import { Observable, Subject } from 'rxjs';

import { BasicGrillThermometer } from 'src/classes/devices/basicGrillThermometer';
import { BlackcoffeeScale } from 'src/classes/devices/blackcoffeeScale';
import {
  BluetoothScale,
  ConnectionStall,
} from 'src/classes/devices/bluetoothDevice';
import { BookooScale } from 'src/classes/devices/bokooScale';
import { BookooPressure } from 'src/classes/devices/bookooPressure';
import { Logger } from 'src/classes/devices/common/logger';
import { DifluidMicrobalance } from 'src/classes/devices/difluidMicrobalance';
import { DiFluidR2Refractometer } from 'src/classes/devices/difluidR2Refractometer';
import { ETITemperature } from 'src/classes/devices/etiTemperature';
import { MeaterThermometer } from 'src/classes/devices/meaterThermometer';
import { PressureDevice } from 'src/classes/devices/pressureBluetoothDevice';
import { PrsPressure } from 'src/classes/devices/prsPressure';
import { RefractometerDevice } from 'src/classes/devices/refractometerBluetoothDevice';
import { SmartchefScale } from 'src/classes/devices/smartchefScale';
import { TemperatureDevice } from 'src/classes/devices/temperatureBluetoothDevice';
import { TimemoreBasicScale } from 'src/classes/devices/timemoreBasicScale';
import { TimemoreDotScale } from 'src/classes/devices/timemoreDotScale';
import { TimemoreScale } from 'src/classes/devices/timemoreScale';
import { WeighMyBruScale } from 'src/classes/devices/weighMyBruScale';
import {
  BluetoothTypes,
  MachineType,
  makeDevice,
  makePressureDevice,
  makeRefractometerDevice,
  makeTemperatureDevice,
  PressureType,
  RefractometerType,
  ScaleType,
  sleep,
  TemperatureType,
} from '../../classes/devices';
import { ArgosThermometer } from '../../classes/devices/argosThermometer';
import { PeripheralData } from '../../classes/devices/ble.types';
import { CoffeeSensorPressure } from '../../classes/devices/coffeeSensorPressure';
import { CoffeeSensorTemperature } from '../../classes/devices/coffeeSensorTemperature';
import { CombustionThermometer } from '../../classes/devices/combustionThermometer';
import { DecentScale } from '../../classes/devices/decentScale';
import { DifluidMicrobalanceTi } from '../../classes/devices/difluidMicrobalanceTi';
import { DiyPythonCoffeeScale } from '../../classes/devices/diyPythonCoffeeScale';
import { DiyRustCoffeeScale } from '../../classes/devices/diyRustCoffeeScale';
import { EmberThermometer } from '../../classes/devices/emberThermometer';
import { EspressiScale } from '../../classes/devices/espressiScale';
import { EurekaPrecisaScale } from '../../classes/devices/eurekaPrecisaScale';
import { FelicitaScale } from '../../classes/devices/felicitaScale';
import { FutulaScale } from '../../classes/devices/futulaScale';
import { GeisingerThermometer } from '../../classes/devices/geisingerThermometer';
import { InkbirdIbbqThermometer } from '../../classes/devices/inkbirdIbbqThermometer';
import { InkbirdIht2pbThermometer } from '../../classes/devices/inkbirdIht2pbThermometer';
import { InkbirdInt11IBThermometer } from '../../classes/devices/inkbirdInt11IBThermometer';
import { InkbirdInt11PBThermometer } from '../../classes/devices/inkbirdInt11PBThermometer';
import { InkbirdTnt11BThermometer } from '../../classes/devices/inkbirdTnt11BThermometer';
import { JimmyScale } from '../../classes/devices/jimmyScale';
import { LunarScale } from '../../classes/devices/lunarScale';
import { PopsiclePressure } from '../../classes/devices/popsiclePressure';
import { SkaleScale } from '../../classes/devices/skale';
import { TransducerDirectPressure } from '../../classes/devices/transducerDirectPressure';
import { VariaAkuScale } from '../../classes/devices/variaAku';
import { WeighMasterScale } from '../../classes/devices/weighMasterScale';
import { Move2Device } from '../../classes/preparationDevice/move2/move2Device';
import BLUETOOTH_TRACKING from '../../data/tracking/bluetoothTracking';
import { KnownDeviceKind } from '../../interfaces/settings/iKnownBluetoothDevice';
import { DeviceState } from '../../stores/devices/device-state';
import { sameDevice } from '../../stores/settings/known-device-rules';
import { messageOf } from '../ports/port-result';
import { UIAnalytics } from '../uiAnalytics';
import { UIHelper } from '../uiHelper';
import { UISettingsStorage } from '../uiSettingsStorage';
import { UIToast } from '../uiToast';

declare var ble: any;
declare var cordova: any;

/** Another caller started or stopped the one native scan, so this search gets no more devices. */
export class BluetoothScanDisplacedError extends Error {
  public constructor() {
    super('Bluetooth scan displaced by another scan');
    this.name = 'BluetoothScanDisplacedError';
  }
}

export type PickedDeviceConnection = 'connected' | 'failed' | 'timeout';

/**
 * Android: the pause between dropping a stalled scale's link and connecting it
 * again by id. The stack closes the old GATT connection asynchronously, and a
 * connect issued while it does so tends to fail (status 133); the usual
 * reconnect waits 500 ms after its scan for the same reason. Kept a little
 * shorter, as brew-by-weight is blind until the scale is back.
 */
const STALL_RECONNECT_PAUSE_MS = 400;
/**
 * How long the direct connect after a stall may take before the scan-based
 * reconnect takes over. A scale in range connects in about 2 s; Android's own
 * connect timeout is about 30 s.
 */
const DIRECT_RECONNECT_TIMEOUT_MS = 5000;
/** Stalls in a row without any valid data after which a scale is no longer reconnected. */
const MAX_SILENT_STALLS = 3;

/** One connect of the saved scale, and what its reconnects carry on. */
interface ScaleConnection {
  readonly deviceType: ScaleType;
  readonly deviceId: string;
  readonly scanForDevices: boolean;
  readonly successCallback: () => void;
  readonly errorCallback: () => void;
  readonly timeout: number;
  readonly wasConnected: boolean;
  /** Set on the direct connect after a stall. */
  readonly direct?: DirectReconnect;
}

/** The direct connect after a stall, given up when it fails or takes too long. */
interface DirectReconnect {
  /** Set once given up: a late link of this connect is dropped. */
  abandoned: boolean;
  readonly linked: () => void;
  readonly failed: () => void;
}

interface ActiveScan {
  timer: ReturnType<typeof setTimeout> | null;
  onDisplaced?: () => void;
}

function sameDeviceId(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

export enum CoffeeBluetoothServiceEvent {
  CONNECTED_SCALE,
  DISCONNECTED_SCALE,
  CONNECTED_PRESSURE,
  DISCONNECTED_PRESSURE,
  CONNECTED_TEMPERATURE,
  DISCONNECTED_TEMPERATURE,
  CONNECTED_REFRACTOMETER,
  DISCONNECTED_REFRACTOMETER,
}

@Service()
export class CoffeeBluetoothDevicesService {
  private readonly uiStettingsStorage = inject(UISettingsStorage);
  private readonly translate = inject(TranslateService);
  private readonly uiToast = inject(UIToast);
  private readonly uiHelper = inject(UIHelper);
  private readonly uiAnalytics = inject(UIAnalytics);

  private readonly deviceState = inject(DeviceState);

  public get scale(): BluetoothScale | null {
    return this.deviceState.scale();
  }
  public set scale(scale: BluetoothScale | null) {
    this.deviceState.setScale(scale);
  }
  public get pressureDevice(): PressureDevice | null {
    return this.deviceState.pressureDevice();
  }
  public set pressureDevice(device: PressureDevice | null) {
    this.deviceState.setPressureDevice(device);
  }
  public get temperatureDevice(): TemperatureDevice | null {
    return this.deviceState.temperatureDevice();
  }
  public set temperatureDevice(device: TemperatureDevice | null) {
    this.deviceState.setTemperatureDevice(device);
  }
  public get refractometerDevice(): RefractometerDevice | null {
    return this.deviceState.refractometerDevice();
  }
  public set refractometerDevice(device: RefractometerDevice | null) {
    this.deviceState.setRefractometerDevice(device);
  }
  public failed: boolean;
  public ready: boolean;
  private readonly logger: Logger;
  private eventSubject = new Subject<CoffeeBluetoothServiceEvent>();
  private androidPermissions: any = null;

  /** The scan that owns the one native scan; a new scan or a stop by anyone else displaces it. */
  private activeScan: ActiveScan | null = null;

  /**
   * Stalls in a row of the scale on connections that sent no valid data. A
   * connection that sends valid data ends the row.
   */
  private silentScaleStalls = 0;

  /**
   * Counts the connects of a scale from outside the reconnects. A reconnect
   * that sees it change while it waits leaves the scale to the newer connect.
   */
  private scaleConnectGeneration = 0;

  /**
   * Singelton instance
   */
  public static instance: CoffeeBluetoothDevicesService;

  constructor() {
    this.logger = new Logger('CoffeeBluetoothDevices');
    this.failed = false;
    this.ready = true;

    if (CoffeeBluetoothDevicesService.instance === undefined) {
      CoffeeBluetoothDevicesService.instance = this;
    }

    if (Capacitor.getPlatform() === 'android') {
      this.androidPermissions = cordova.plugins.permissions;
    }
  }
  public static getInstance(): CoffeeBluetoothDevicesService {
    if (CoffeeBluetoothDevicesService.instance) {
      return CoffeeBluetoothDevicesService.instance;
    }

    return undefined;
  }
  public attachOnEvent(): Observable<CoffeeBluetoothServiceEvent> {
    return this.eventSubject.asObservable();
  }

  public async hasLocationPermission(): Promise<boolean> {
    if (Capacitor.getPlatform() !== 'android') {
      return true;
    }
    return this.hasAndroidPermission(
      this.androidPermissions?.ACCESS_FINE_LOCATION,
    );
  }

  public async hasBluetoothPermission(): Promise<boolean> {
    if (Capacitor.getPlatform() !== 'android') {
      return true;
    }
    // BLUETOOTH_ADMIN is declared up to Android 11 only and granted on install. Android 12 and
    // later grant BLUETOOTH_SCAN and BLUETOOTH_CONNECT instead, which the user can deny.
    const permissions = this.androidPermissions;
    return (
      (await this.hasAndroidPermission(permissions?.BLUETOOTH_ADMIN)) ||
      ((await this.hasAndroidPermission(permissions?.BLUETOOTH_SCAN)) &&
        (await this.hasAndroidPermission(permissions?.BLUETOOTH_CONNECT)))
    );
  }

  private hasAndroidPermission(permission: string): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      try {
        this.androidPermissions.hasPermission(
          permission,
          (_status: { hasPermission: boolean }) =>
            resolve(_status.hasPermission !== false),
          () => resolve(false),
        );
      } catch {
        resolve(true);
      }
    });
  }

  /** Only asked when hasBluetoothPermission() is false, i.e. on Android 12 and later. */
  public async requestBluetoothPermissions(): Promise<boolean> {
    return this.requestAndroidPermissions([
      this.androidPermissions?.BLUETOOTH_SCAN,
      this.androidPermissions?.BLUETOOTH_CONNECT,
    ]);
  }

  public async requestLocationPermissions(): Promise<boolean> {
    return this.requestAndroidPermissions([
      this.androidPermissions?.ACCESS_FINE_LOCATION,
    ]);
  }

  private requestAndroidPermissions(permissions: string[]): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      try {
        this.androidPermissions.requestPermissions(
          permissions,
          (_status: { hasPermission: boolean }) =>
            resolve(_status.hasPermission !== false),
          () => resolve(false),
        );
      } catch {
        resolve(true);
      }
    });
  }

  private displaceScan() {
    const scan = this.activeScan;
    if (scan) {
      this.activeScan = null;
      this.logger.log('Running scan displaced by another caller');
      scan.onDisplaced?.();
    }
  }

  /** Ends a scan; the native scan is stopped only while this scan still owns it. */
  private releaseScan(_timer: ReturnType<typeof setTimeout>) {
    clearTimeout(_timer);
    if (this.activeScan?.timer === _timer) {
      this.activeScan = null;
      void this.stopScanning();
    }
  }

  /**
   * `_stopOwnScan` ends this scan and stops the native scan, unless another caller has taken it over meanwhile.
   * `_displacedFunction` is called once another caller starts or stops a scan; a displaced scan still finishes at
   * its timeout, but leaves the native scan of the other caller running.
   */
  public scanAllBluetoothDevicesAndPassBack(
    _foundDeviceFunction = (foundDevice: any, _stopOwnScan?: () => void) => {},
    _finishedFunction = (finsishedDevices: any) => {},
    _timeout: number = 60000,
    _displacedFunction?: () => void,
  ): ReturnType<typeof setTimeout> {
    const devicesFound: Array<any> = [];
    // A new native scan takes the results of the running one.
    this.displaceScan();
    const scan: ActiveScan = { timer: null, onDisplaced: _displacedFunction };
    const stopOwnScan = () => {
      clearTimeout(scan.timer);
      if (this.activeScan === scan) {
        this.activeScan = null;
        void this.stopScanning();
      }
    };
    const stopScanningAndFinish = async () => {
      this.logger.log(
        'Error called or timeout ' + _timeout + ' milliseconds exceeded',
      );
      stopOwnScan();
      if (_finishedFunction) {
        _finishedFunction(devicesFound);
      }
    };
    scan.timer = setTimeout(async () => {
      this.logger.log('scanAllBluetoothDevicesAndPassBack timeout triggered');
      stopScanningAndFinish();
    }, _timeout);
    this.activeScan = scan;

    let searchOptions: any = {
      reportDuplicates: true,
    };
    if (Capacitor.getPlatform() === 'android') {
      searchOptions = {
        reportDuplicates: true,
      };
    }

    ble.startScanWithOptions(
      [],
      searchOptions,
      async (scanDevice: any) => {
        devicesFound.push(scanDevice);
        if (_foundDeviceFunction) {
          _foundDeviceFunction(scanDevice, stopOwnScan);
        }
      },
      () => {
        stopScanningAndFinish();
      },
    );
    return scan.timer;
  }

  public scanForDevicesAndReport(_searchingType: BluetoothTypes) {
    const observable: Observable<any> = new Observable((subscriber) => {
      const foundDevices = [];
      const scanTimeout = this.scanAllBluetoothDevicesAndPassBack(
        (scanDevice) => {
          let type;
          if (_searchingType === BluetoothTypes.SCALE) {
            type = this.getScaleDeviceType(scanDevice);
          } else if (_searchingType === BluetoothTypes.PRESSURE) {
            type = this.getPressureDeviceType(scanDevice);
          } else if (_searchingType === BluetoothTypes.TEMPERATURE) {
            type = this.getTemperatureDeviceType(scanDevice);
          } else if (_searchingType === BluetoothTypes.TDS) {
            type = this.getRefractometerDeviceType(scanDevice);
          } else if (_searchingType === BluetoothTypes.MACHINE) {
            type = this.getMachineDeviceType(scanDevice);
          }

          if (type) {
            if (scanDevice && scanDevice.name) {
              type.name = scanDevice.name;
            } else {
              type.name = '';
            }
            if (foundDevices.indexOf(type.id) === -1) {
              foundDevices.push(type.id);
              subscriber.next(type);

              this.logger.log('Supported device found ' + type.type);
            }
          }
        },
        (_devices: Array<any>) => {
          subscriber.complete();
        },
        undefined,
        () => subscriber.error(new BluetoothScanDisplacedError()),
      );
      // Ends only this search, so a closed chooser neither stops a later search nor the start scan.
      return () => this.releaseScan(scanTimeout);
    });
    return observable;
  }

  public async findDeviceWithDirectIds(
    _ids: Array<any>,
    _timeout: number = 60000,
  ): Promise<boolean> {
    return await new Promise((resolve) => {
      let counter: number = 1;

      if (_ids && _ids.length <= 0) {
        resolve(false);
      }

      const iOSScanInterval = setInterval(async () => {
        try {
          this.logger.log(
            'findDeviceWithDirectIds - Try to get bluetooth state',
          );
          // We need to check iOS if bluetooth enabled, else devices would not get connected.
          const enabled: boolean = await this.isBleEnabled();
          if (enabled === true) {
            clearInterval(iOSScanInterval);

            const checkIds = {};
            for (const deviceId of _ids) {
              checkIds[deviceId.toLowerCase()] = false;
            }

            let promiseResolved: boolean = false;
            this.scanAllBluetoothDevicesAndPassBack(
              (scanDevice, stopOwnScan) => {
                if (
                  scanDevice.id &&
                  checkIds[scanDevice.id.toLowerCase()] === false
                ) {
                  checkIds[scanDevice.id.toLowerCase()] = true;
                  this.logger.log(
                    'findDeviceWithDirectIds - we found the exact searched device',
                  );

                  let areAllDevicesFound: boolean = true;
                  for (const deviceKey in checkIds) {
                    if (checkIds[deviceKey] === false) {
                      areAllDevicesFound = false;
                      return;
                    }
                  }

                  this.logger.log(
                    'findDeviceWithDirectIds - we found ALL to searching devices ',
                  );

                  // We found all needed devices.
                  promiseResolved = true;
                  stopOwnScan();
                  resolve(true);
                }
              },
              (_devices: Array<any>) => {
                if (promiseResolved === false) {
                  // If we didn't resolve, we didn't find a matching one.
                  resolve(false);
                }
              },
              _timeout,
            );
          } else {
            this.logger.log(
              'findDeviceWithDirectId - Bluetooth not enabled, try again',
            );
          }
        } catch (ex) {
          this.logger.log(
            'findDeviceWithDirectId - Bluetooth error occured ' +
              JSON.stringify(ex),
          );
        }
        counter++;
        if (counter > 10) {
          this.logger.log(
            '__iOSAccessBleStackAndAutoConnect - iOS - Stop after 10 tries',
          );
          clearInterval(iOSScanInterval);
          resolve(false);
        }
      }, 1000);
    });
  }

  public async enableIOSBluetooth() {
    return await new Promise((resolve) => {
      let counter: number = 1;

      const iOSScanInterval = setInterval(async () => {
        try {
          this.logger.log(
            '__iOSAccessBleStackAndAutoConnect - Try to get bluetooth state',
          );
          // We need to check iOS if bluetooth enabled, else devices would not get connected.
          const enabled: boolean = await this.isBleEnabled();
          if (enabled === true) {
            clearInterval(iOSScanInterval);

            resolve(true);
          } else {
            this.logger.log(
              'findDeviceWithDirectId - Bluetooth not enabled, try again',
            );
          }
        } catch (ex) {
          this.logger.log(
            'findDeviceWithDirectId - Bluetooth error occured ' +
              JSON.stringify(ex),
          );
        }
        counter++;
        if (counter > 10) {
          this.logger.log(
            '__iOSAccessBleStackAndAutoConnect - iOS - Stop after 10 tries',
          );
          clearInterval(iOSScanInterval);
          resolve(false);
        }
      }, 1000);
    });
  }
  public async findDeviceWithDirectId(
    _id,
    _timeout: number = 15000,
  ): Promise<boolean> {
    return await new Promise((resolve) => {
      let counter: number = 1;

      const iOSScanInterval = setInterval(async () => {
        try {
          this.logger.log(
            '__iOSAccessBleStackAndAutoConnect - Try to get bluetooth state',
          );
          // We need to check iOS if bluetooth enabled, else devices would not get connected.
          const enabled: boolean = await this.isBleEnabled();
          if (enabled === true) {
            clearInterval(iOSScanInterval);

            let promiseResolved: boolean = false;
            this.scanAllBluetoothDevicesAndPassBack(
              (scanDevice, stopOwnScan) => {
                if (
                  scanDevice.id &&
                  scanDevice.id.toLowerCase() === _id.toLowerCase()
                ) {
                  this.logger.log(
                    'findDeviceWithDirectId - we found the exact searched device',
                  );
                  // We found all needed devices.
                  promiseResolved = true;
                  stopOwnScan();
                  resolve(true);
                }
              },
              (_devices: Array<any>) => {
                if (promiseResolved === false) {
                  // If we didn't resolve, we didn't find a matching one.
                  resolve(false);
                }
              },
              _timeout,
            );
          } else {
            this.logger.log(
              'findDeviceWithDirectId - Bluetooth not enabled, try again',
            );
          }
        } catch (ex) {
          this.logger.log(
            'findDeviceWithDirectId - Bluetooth error occured ' +
              JSON.stringify(ex),
          );
        }
        counter++;
        if (counter > 10) {
          this.logger.log(
            '__iOSAccessBleStackAndAutoConnect - iOS - Stop after 10 tries',
          );
          clearInterval(iOSScanInterval);
          resolve(false);
        }
      }, 1000);
    });
  }

  public async scanTemperatureDevices(): Promise<Array<any>> {
    return new Promise<Array<any>>((resolve, reject) => {
      let promiseResolved: boolean = false;
      this.scanAllBluetoothDevicesAndPassBack(
        (scanDevice, stopOwnScan) => {
          if (
            ETITemperature.test(scanDevice) ||
            BasicGrillThermometer.test(scanDevice) ||
            MeaterThermometer.test(scanDevice) ||
            CombustionThermometer.test(scanDevice) ||
            ArgosThermometer.test(scanDevice) ||
            GeisingerThermometer.test(scanDevice) ||
            EmberThermometer.test(scanDevice) ||
            InkbirdInt11IBThermometer.test(scanDevice) ||
            InkbirdInt11PBThermometer.test(scanDevice) ||
            InkbirdIht2pbThermometer.test(scanDevice) ||
            InkbirdIbbqThermometer.test(scanDevice) ||
            InkbirdTnt11BThermometer.test(scanDevice)
          ) {
            // We found all needed devices.
            promiseResolved = true;
            stopOwnScan();
            const devices = [scanDevice];
            resolve(devices);
            this.logger.log('Temperature devices found');
          }
        },
        (_devices: Array<any>) => {
          if (promiseResolved === false) {
            // If we didn't resolve, we didn't find a matching one.
            resolve([]);
          }
        },
      );
    });
  }

  public disconnect(
    deviceId: string,
    show_toast: boolean = true,
  ): Promise<boolean> {
    return new Promise<boolean>(async (resolve, reject) => {
      try {
        await ble.withPromises.disconnect(deviceId);
        this.scale?.disconnectTriggered();
        this.scale = null;
        if (show_toast) {
          this.uiToast.showInfoToast('SCALE.DISCONNECTED_SUCCESSFULLY');
        }
        resolve(true);
      } catch (ex) {
        this.disconnectFailed('SCALE', ex, show_toast);
        resolve(false);
      }
    });
  }

  public disconnectPressureDevice(
    deviceId: string,
    show_toast: boolean = true,
  ): Promise<boolean> {
    return new Promise<boolean>(async (resolve, reject) => {
      try {
        await ble.withPromises.disconnect(deviceId);
        this.pressureDevice = null;
        if (show_toast) {
          this.uiToast.showInfoToast('PRESSURE.DISCONNECTED_SUCCESSFULLY');
        }
        resolve(true);
      } catch (ex) {
        this.disconnectFailed('PRESSURE', ex, show_toast);
        resolve(false);
      }
    });
  }

  public disconnectTemperatureDevice(
    deviceId: string,
    show_toast: boolean = true,
  ): Promise<boolean> {
    return new Promise<boolean>(async (resolve, reject) => {
      try {
        await ble.withPromises.disconnect(deviceId);
        this.temperatureDevice = null;
        if (show_toast) {
          this.uiToast.showInfoToast('TEMPERATURE.DISCONNECTED_SUCCESSFULLY');
        }
        resolve(true);
      } catch (ex) {
        this.disconnectFailed('TEMPERATURE', ex, show_toast);
        resolve(false);
      }
    });
  }

  public disconnectRefractometerDevice(
    deviceId: string,
    show_toast: boolean = true,
  ): Promise<boolean> {
    return new Promise<boolean>(async (resolve, reject) => {
      try {
        await ble.withPromises.disconnect(deviceId);
        this.refractometerDevice = null;
        if (show_toast) {
          this.uiToast.showInfoToast('REFRACTOMETER.DISCONNECTED_SUCCESSFULLY');
        }
        resolve(true);
      } catch (ex) {
        this.disconnectFailed('REFRACTOMETER', ex, show_toast);
        resolve(false);
      }
    });
  }

  /**
   * Disconnects by id, also a device without a device object: this ends a native connecting that is still
   * waiting, e.g. `ble.autoConnect` of a thermometer that is offline. A failure is only logged.
   */
  public async disconnectById(deviceId: string): Promise<void> {
    try {
      await ble.withPromises.disconnect(deviceId);
    } catch (ex) {
      this.logger.log('Disconnecting by id failed: ' + messageOf(ex));
    }
  }

  /**
   * Connects a device the user picked after a scan found it. Settles on the first answer; after `_timeout` it
   * disconnects, because `ble.connect` waits without end on iOS.
   */
  public connectPickedDevice(
    _kind: KnownDeviceKind,
    _type: string,
    deviceId: string,
    _timeout: number = 30000,
  ): Promise<PickedDeviceConnection> {
    return new Promise<PickedDeviceConnection>((resolve) => {
      let settled = false;
      const settle = (result: PickedDeviceConnection) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(result);
        }
      };
      const timer = setTimeout(() => {
        this.logger.log(
          'Connecting timed out after ' + _timeout + ' milliseconds',
        );
        settle('timeout');
        void this.disconnectById(deviceId);
      }, _timeout);
      const connected = () => settle('connected');
      const failed = () => settle('failed');
      if (_kind === BluetoothTypes.SCALE) {
        void this.autoConnectScale(
          _type as ScaleType,
          deviceId,
          false,
          connected,
          failed,
        );
      } else if (_kind === BluetoothTypes.PRESSURE) {
        void this.autoConnectPressureDevice(
          _type as PressureType,
          deviceId,
          false,
          connected,
          failed,
        );
      } else if (_kind === BluetoothTypes.TEMPERATURE) {
        void this.autoConnectTemperatureDevice(
          _type as TemperatureType,
          deviceId,
          false,
          connected,
          failed,
        );
      } else {
        void this.autoConnectRefractometerDevice(
          _type as RefractometerType,
          deviceId,
          false,
          connected,
          failed,
        );
      }
    });
  }

  /**
   * A callback of a device the user switched away from or forgot can come late. It must neither replace nor
   * drop the device now in use.
   */
  private isLeftDevice(savedId: string | undefined, deviceId: string) {
    return !!savedId && !sameDeviceId(savedId, deviceId);
  }

  private isOtherThanCurrent(
    current: { device_id: string } | null,
    deviceId: string,
  ) {
    return !!current && !sameDeviceId(current.device_id ?? '', deviceId);
  }

  private ignoreLeftConnect(deviceId: string) {
    this.logger.log('Connection of a device no longer in use ignored');
    void this.disconnectById(deviceId);
  }

  private ignoreOtherDisconnect() {
    this.logger.log('Disconnect of a device no longer in use ignored');
  }

  public isBleEnabled(): Promise<boolean> {
    return new Promise(async (resolve, reject) => {
      try {
        await ble.withPromises.isEnabled();
        resolve(true);
      } catch (ex) {
        resolve(false);
      }
    });
  }

  public getScale() {
    return this.scale;
  }

  public getPressureDevice() {
    return this.pressureDevice;
  }

  public getTemperatureDevice() {
    return this.temperatureDevice;
  }

  public getRefractometerDevice() {
    return this.refractometerDevice;
  }

  public getPressure() {
    try {
      if (this.pressureDevice) {
        return this.toFixedIfNecessary(this.pressureDevice.getPressure(), 2);
      }
      return 0;
    } catch (ex) {
      return 0;
    }
  }

  public getScaleWeight() {
    try {
      if (this.scale) {
        return this.toFixedIfNecessary(this.scale.getWeight(), 1);
      }
      return 0;
    } catch (ex) {
      return 0;
    }
  }

  public getTemperature() {
    try {
      if (this.temperatureDevice) {
        return this.toFixedIfNecessary(
          this.temperatureDevice.getTemperature(),
          2,
        );
      }
      return 0;
    } catch (ex) {
      return 0;
    }
  }

  public getScaleDeviceType(deviceScale) {
    if (DecentScale.test(deviceScale)) {
      this.logger.log('BleManager - We found a decent scale');
      return { id: deviceScale.id, type: ScaleType.DECENT };
    }
    if (EspressiScale.test(deviceScale)) {
      this.logger.log('BleManager - We found a espressiscale scale');
      return { id: deviceScale.id, type: ScaleType.ESPRESSI };
    }
    if (LunarScale.test(deviceScale)) {
      this.logger.log('BleManager - We found a lunar/acaia scale');
      return { id: deviceScale.id, type: ScaleType.LUNAR };
    }
    if (JimmyScale.test(deviceScale)) {
      this.logger.log('BleManager - We found a jimmy scale');
      return { id: deviceScale.id, type: ScaleType.JIMMY };
    }
    if (FelicitaScale.test(deviceScale)) {
      this.logger.log('BleManager - We found a felicita scale');
      return { id: deviceScale.id, type: ScaleType.FELICITA };
    }
    if (FutulaScale.test(deviceScale)) {
      this.logger.log('BleManager - We found a futula scale');
      return { id: deviceScale.id, type: ScaleType.FUTULA };
    }
    if (EurekaPrecisaScale.test(deviceScale)) {
      this.logger.log('BleManager - We found a eureka scale');
      return { id: deviceScale.id, type: ScaleType.EUREKAPRECISA };
    }
    if (SkaleScale.test(deviceScale)) {
      this.logger.log('BleManager - We found a skale scale');
      return { id: deviceScale.id, type: ScaleType.SKALE };
    }
    if (SmartchefScale.test(deviceScale)) {
      this.logger.log('BleManager - We found a smartchef scale');
      return { id: deviceScale.id, type: ScaleType.SMARTCHEF };
    }
    if (DifluidMicrobalance.test(deviceScale)) {
      this.logger.log('BleManager - We found a difluid scale');
      return {
        id: deviceScale.id,
        type: ScaleType.DIFLUIDMICROBALANCE,
      };
    }
    if (DifluidMicrobalanceTi.test(deviceScale)) {
      this.logger.log('BleManager - We found a difluid ti scale');
      return {
        id: deviceScale.id,
        type: ScaleType.DIFLUIDMICROBALANCETI,
      };
    }
    if (BlackcoffeeScale.test(deviceScale)) {
      this.logger.log('BleManager - We found a blackcoffee scale');
      return { id: deviceScale.id, type: ScaleType.BLACKCOFFEE };
    }
    if (DiyPythonCoffeeScale.test(deviceScale)) {
      this.logger.log('BleManager - We found a diy python coffee scale');
      return {
        id: deviceScale.id,
        type: ScaleType.DIYPYTHONCOFFEESCALE,
      };
    }
    if (DiyRustCoffeeScale.test(deviceScale)) {
      this.logger.log('BleManager - We found a diy rust coffee scale');
      return {
        id: deviceScale.id,
        type: ScaleType.DIYRUSTCOFFEESCALE,
      };
    }
    if (BookooScale.test(deviceScale)) {
      this.logger.log('BleManager - We found a Bokoo scale');
      return {
        id: deviceScale.id,
        type: ScaleType.BOKOOSCALE,
      };
    }
    if (TimemoreScale.test(deviceScale)) {
      this.logger.log('BleManager - We found a Timemore scale');
      return {
        id: deviceScale.id,
        type: ScaleType.TIMEMORESCALE,
      };
    }
    if (TimemoreBasicScale.test(deviceScale)) {
      this.logger.log('BleManager - We found a Timemore Basic scale');
      return {
        id: deviceScale.id,
        type: ScaleType.TIMEMORE_BASIC,
      };
    }
    if (TimemoreDotScale.test(deviceScale)) {
      this.logger.log('BleManager - We found a Timemore Dot scale');
      return {
        id: deviceScale.id,
        type: ScaleType.TIMEMORE_DOT,
      };
    }
    if (VariaAkuScale.test(deviceScale)) {
      this.logger.log('BleManager - We found a Varia AKU scale');
      return {
        id: deviceScale.id,
        type: ScaleType.VARIA_AKU,
      };
    }
    if (WeighMyBruScale.test(deviceScale)) {
      this.logger.log('BleManager - We found a WeighMyBru scale');
      return {
        id: deviceScale.id,
        type: ScaleType.WEIGHMYBRUSCALE,
      };
    }
    if (WeighMasterScale.test(deviceScale)) {
      this.logger.log('BleManager - We found a WeighMaster scale');
      return {
        id: deviceScale.id,
        type: ScaleType.WEIGHMASTER,
      };
    }

    return undefined;
  }

  public getPressureDeviceType(devicePressure) {
    if (PopsiclePressure.test(devicePressure)) {
      this.logger.log('BleManager - We found a popsicle pressure device ');
      return { id: devicePressure.id, type: PressureType.POPSICLE };
    } else if (TransducerDirectPressure.test(devicePressure)) {
      this.logger.log(
        'BleManager - We found a Transducer Direct pressure device ',
      );
      return { id: devicePressure.id, type: PressureType.DIRECT };
    } else if (PrsPressure.test(devicePressure)) {
      this.logger.log('BleManager - We found a PRS Direct pressure device ');
      return { id: devicePressure.id, type: PressureType.PRS };
    } else if (BookooPressure.test(devicePressure)) {
      this.logger.log('BleManager - We found a Bokoo pressure device ');
      return {
        id: devicePressure.id,
        type: PressureType.BOKOOPRESSURE,
      };
    } else if (CoffeeSensorPressure.test(devicePressure)) {
      this.logger.log('BleManager - We found a CoffeeSensor pressure device ');
      return {
        id: devicePressure.id,
        type: PressureType.COFFEESENSOR,
      };
    }

    return undefined;
  }

  public getTemperatureDeviceType(deviceTemperature) {
    if (ETITemperature.test(deviceTemperature)) {
      this.logger.log('BleManager - We found a ETI Ltd Thermometer device ');
      return { id: deviceTemperature.id, type: TemperatureType.ETI };
    } else if (BasicGrillThermometer.test(deviceTemperature)) {
      this.logger.log(
        'BleManager - We found a Basic Grill Thermometer device ',
      );
      return {
        id: deviceTemperature.id,
        type: TemperatureType.BASICGRILL,
      };
    } else if (MeaterThermometer.test(deviceTemperature)) {
      this.logger.log(
        'BleManager - We found a Meater Grill Thermometer device ',
      );
      return {
        id: deviceTemperature.id,
        type: TemperatureType.MEATER,
      };
    } else if (CombustionThermometer.test(deviceTemperature)) {
      this.logger.log(
        'BleManager - We found a Combustion Grill Thermometer device ',
      );
      return {
        id: deviceTemperature.id,
        type: TemperatureType.COMBUSTION,
      };
    } else if (ArgosThermometer.test(deviceTemperature)) {
      this.logger.log('BleManager - We found a Argos Thermometer device ');
      return {
        id: deviceTemperature.id,
        type: TemperatureType.ARGOS,
      };
    } else if (GeisingerThermometer.test(deviceTemperature)) {
      this.logger.log('BleManager - We found a Geisinger Thermometer device ');
      return {
        id: deviceTemperature.id,
        type: TemperatureType.GEISINGER,
      };
    } else if (CoffeeSensorTemperature.test(deviceTemperature)) {
      this.logger.log(
        'BleManager - We found a CoffeeSensor temperature device ',
      );
      return {
        id: deviceTemperature.id,
        type: TemperatureType.COFFEESENSOR,
      };
    } else if (EmberThermometer.test(deviceTemperature)) {
      this.logger.log('BleManager - We found an Ember Thermometer device ');
      return {
        id: deviceTemperature.id,
        type: TemperatureType.EMBER,
      };
    } else if (InkbirdInt11IBThermometer.test(deviceTemperature)) {
      this.logger.log('BleManager - We found an INKBIRD INT-11I-B device ');
      return {
        id: deviceTemperature.id,
        type: TemperatureType.INKBIRD_INT11IB,
      };
    } else if (InkbirdInt11PBThermometer.test(deviceTemperature)) {
      this.logger.log('BleManager - We found an INKBIRD INT-11P-B device ');
      return {
        id: deviceTemperature.id,
        type: TemperatureType.INKBIRD_INT11PB,
      };
    } else if (InkbirdIht2pbThermometer.test(deviceTemperature)) {
      this.logger.log('BleManager - We found an INKBIRD IHT-2PB device ');
      return {
        id: deviceTemperature.id,
        type: TemperatureType.INKBIRD_IHT2PB,
      };
    } else if (InkbirdIbbqThermometer.test(deviceTemperature)) {
      this.logger.log('BleManager - We found an INKBIRD iBBQ device ');
      return {
        id: deviceTemperature.id,
        type: TemperatureType.INKBIRD_IBBQ,
      };
    } else if (InkbirdTnt11BThermometer.test(deviceTemperature)) {
      this.logger.log(
        'BleManager - We found an INKBIRD TNT-11-B (BG-BT1W) device ',
      );
      return {
        id: deviceTemperature.id,
        type: TemperatureType.INKBIRD_TNT11B,
      };
    }

    return undefined;
  }
  public getRefractometerDeviceType(deviceRefractometer) {
    if (DiFluidR2Refractometer.test(deviceRefractometer)) {
      this.logger.log('BleManager - We found a Difluid R2 device ');
      return { id: deviceRefractometer.id, type: RefractometerType.R2 };
    }

    return undefined;
  }

  public getMachineDeviceType(deviceMachine) {
    if (Move2Device.test(deviceMachine)) {
      this.logger.log('BleManager - We found a MOVE2 device ');
      return { id: deviceMachine.id, type: MachineType.MOVE2 };
    }

    return undefined;
  }

  public async reconnectScale(
    deviceType: ScaleType,
    deviceId: string,
    successCallback: any = () => {},
    errorCallback: any = () => {},
  ) {
    try {
      await ble.withPromises.disconnect(deviceId);
      // ble.disconnect does not report the disconnect through the connect's
      // callbacks: drop the scale here, so its stall cannot end the new connect.
      this.disconnectCallback();
      setTimeout(() => {
        this.autoConnectScale(
          deviceType,
          deviceId,
          true,
          successCallback,
          errorCallback,
        );
      }, 2000);
    } catch (ex) {
      errorCallback();
    }
  }

  public async reconnectPressureDevice(
    pressureType: PressureType,
    deviceId: string,
    successCallback: any = () => {},
    errorCallback: any = () => {},
  ) {
    try {
      await ble.withPromises.disconnect(deviceId);
      setTimeout(() => {
        this.autoConnectPressureDevice(
          pressureType,
          deviceId,
          true,
          successCallback,
          errorCallback,
          15000,
        );
      }, 2000);
    } catch (ex) {
      errorCallback();
    }
  }

  public async reconnectTemperatureDevice(
    temperatureType: TemperatureType,
    deviceId: string,
    successCallback: any = () => {},
    errorCallback: any = () => {},
  ) {
    try {
      await ble.withPromises.disconnect(deviceId);
      setTimeout(() => {
        this.autoConnectTemperatureDevice(
          temperatureType,
          deviceId,
          true,
          successCallback,
          errorCallback,
        );
      }, 2000);
    } catch (ex) {
      errorCallback();
    }
  }

  public async reconnectRefractometerDevice(
    refractometerType: RefractometerType,
    deviceId: string,
    successCallback: any = () => {},
    errorCallback: any = () => {},
  ) {
    try {
      await ble.withPromises.disconnect(deviceId);
      setTimeout(() => {
        this.autoConnectRefractometerDevice(
          refractometerType,
          deviceId,
          true,
          successCallback,
          errorCallback,
        );
      }, 2000);
    } catch (ex) {
      errorCallback();
    }
  }

  public async autoConnectScale(
    deviceType: ScaleType,
    deviceId: string,
    _scanForDevices: boolean = false,
    successCallback: any = () => {},
    errorCallback: any = () => {},
    _timeout: number = 60000,
  ) {
    // A connect from outside the reconnects (the user's, at app start or on
    // resume) tries a scale that kept going silent again, and takes over from
    // a reconnect still under way.
    this.silentScaleStalls = 0;
    this.scaleConnectGeneration++;
    await this.connectScale({
      deviceType,
      deviceId,
      scanForDevices: _scanForDevices,
      successCallback,
      errorCallback,
      timeout: _timeout,
      wasConnected: false,
    });
  }

  private async connectScale(connection: ScaleConnection) {
    const {
      deviceType,
      deviceId,
      scanForDevices,
      successCallback,
      errorCallback,
      timeout,
      direct,
    } = connection;
    let wasConnected = connection.wasConnected;
    if (scanForDevices) {
      this.logger.log('AutoConnectScale - Scan for device');
      // iOS needs to know the scale, before auto connect can be done
      await this.findDeviceWithDirectId(deviceId, timeout);
    }

    this.logger.log(
      'AutoConnectScale - We can start to connect to the type ' + deviceType,
    );
    // Set when the scale connected but its driver can't use it: we drop that
    // link ourselves and have already reported it.
    let connectFailed = false;
    // Set when the scale stopped sending and we dropped the link ourselves:
    // the reconnect already runs, a late disconnect callback must not start
    // a second one.
    let droppedAfterStall = false;
    // Set once ble.connect reported the link: a later error is a disconnect.
    let linked = false;
    /** Whether the settings still name this scale as the saved one. */
    const isSavedScale = (): boolean => {
      const settings = this.uiStettingsStorage.getSettings();
      return !!settings.scale_id && settings.scale_id === deviceId;
    };
    /**
     * Reports the lost link; true when the saved scale is to be connected
     * again. `afterStall`: we dropped the link ourselves after a stall.
     */
    const reportDisconnected = (afterStall: boolean): boolean => {
      if (connectFailed) {
        // We dropped this link ourselves because the scale isn't
        // supported and reported it then: don't report it a second time
        // or start a reconnect loop for a scale we can't use.
        return false;
      }
      const settings = this.uiStettingsStorage.getSettings();
      const inBackground = this.keepsScaleDisconnected();
      if (inBackground && !afterStall) {
        //The app is actually not active, so we ignore the whole disconnect call, because we will connect again when we go active.
        return false;
      }
      if (this.isOtherThanCurrent(this.scale, deviceId)) {
        this.ignoreOtherDisconnect();
        errorCallback();
        return false;
      }
      if (inBackground) {
        // The link we dropped after a stall is gone for good: drop its scale
        // and report it, so nothing goes on reading a dead scale. As for
        // any disconnect in the background, the app connects the scale
        // again on resume, so there is no reconnect and no message.
        this.logger.log(
          'AutoConnectScale - Scale stopped sending in the background.',
        );
        this.disconnectCallback();
        return false;
      }
      this.logger.log('AutoConnectScale - Scale device disconnected.');
      if (wasConnected === true && settings.scale_id) {
        if (settings.bluetooth_devices_show_connection_messages === true) {
          this.uiToast.showInfoToast('SCALE.DISCONNECTED_UNPLANNED');
        }
        wasConnected = false;
      }

      this.disconnectCallback();
      errorCallback();
      // as long as the scale id is known, and the device id is still the same try to reconnect.
      return isSavedScale();
    };
    /**
     * Whether a reconnect started at `generation` is still wanted: no connect
     * from outside came meanwhile, the scale is still the saved one, and the
     * app does not keep it disconnected in the background.
     */
    const reconnectWanted = (generation: number): boolean => {
      if (this.scaleConnectGeneration !== generation) {
        this.logScaleConnectedMeanwhile();
        return false;
      }
      if (!isSavedScale()) {
        this.logger.log(
          'AutoConnectScale - Scale forgotten or switched meanwhile, reconnect dropped.',
        );
        return false;
      }
      if (this.keepsScaleDisconnected()) {
        this.logKeptDisconnected();
        return false;
      }
      return true;
    };
    const reconnect = async (generation = this.scaleConnectGeneration) => {
      if (!reconnectWanted(generation)) {
        return;
      }
      const settings = this.uiStettingsStorage.getSettings();
      if (Capacitor.getPlatform() === 'android') {
        await this.findDeviceWithDirectId(deviceId, 6000);
        // Give it a short delay before reconnect

        await sleep(500);
      } else if (Capacitor.getPlatform() === 'ios') {
        if (settings?.scale_type === ScaleType.LUNAR) {
          await this.enableIOSBluetooth();
          await this.findDeviceWithDirectId(deviceId, 6000);
          // Give it a short delay before reconnect

          await sleep(500);
        }
      }

      await sleep(2000);
      if (!reconnectWanted(generation)) {
        return;
      }

      void this.connectScale({
        ...connection,
        direct: undefined,
        wasConnected,
      });
    };
    const onDisconnected = async () => {
      if (reportDisconnected(false)) {
        await reconnect();
      }
    };
    const onStalled = async (stall: ConnectionStall) => {
      // Taken before the link is dropped: a connect from outside while
      // ble.disconnect runs takes over from this reconnect.
      const generation = this.scaleConnectGeneration;
      droppedAfterStall = true;
      // ble.disconnect does not call the connect error callback, so the
      // disconnect handling is run here.
      await this.disconnectById(deviceId);
      if (!reportDisconnected(true) || !this.countStall(stall)) {
        return;
      }
      if (Capacitor.getPlatform() === 'android') {
        await this.reconnectScaleDirectly(
          { ...connection, wasConnected },
          generation,
          reconnectWanted,
          () => reconnect(generation),
        );
      } else {
        await reconnect(generation);
      }
    };
    try {
      ble.connect(
        deviceId,
        (data: PeripheralData) => {
          if (direct?.abandoned) {
            // The scan-based reconnect has taken over: this link must not
            // make a second scale.
            this.logger.log(
              'AutoConnectScale - Late connection of a given up reconnect dropped',
            );
            void this.disconnectById(deviceId);
            return;
          }
          linked = true;
          direct?.linked();
          if (
            this.isLeftDevice(
              this.uiStettingsStorage.getSettings()?.scale_id,
              deviceId,
            )
          ) {
            this.ignoreLeftConnect(deviceId);
            return;
          }
          this.logger.log('AutoConnectScale - Scale device connected.');
          wasConnected = true;
          this.uiAnalytics.trackEvent(
            BLUETOOTH_TRACKING.TITLE,
            BLUETOOTH_TRACKING.ACTIONS.SCALE_USED,
            deviceType,
          );
          const previous = this.scale;
          try {
            this.connectCallback(deviceType, data);
          } catch (ex) {
            // The driver can't use this device (e.g. unknown BLE
            // characteristics). Report it now instead of leaving the caller
            // waiting for its timeout, and drop the link without reconnecting.
            this.logger.error(
              'AutoConnectScale - Scale connected but is not supported: ' +
                messageOf(ex),
            );
            connectFailed = true;
            // Drop any previous scale instance (e.g. after "reconnect scale").
            this.disconnectCallback();
            errorCallback();
            void this.disconnectById(deviceId);
            return;
          }
          successCallback();
          if (this.scale && this.scale !== previous) {
            this.reconnectScaleWhenStalled(onStalled);
          }

          try {
            const settings = this.uiStettingsStorage.getSettings();
            if (settings.bluetooth_devices_show_connection_messages === true) {
              this.uiToast.showInfoToast(
                this.translate.instant('SCALE.CONNECTED_SUCCESSFULLY') +
                  ' - ' +
                  this.getScale().device_name +
                  ' / ' +
                  this.getScale().device_id,
                false,
              );
            }
          } catch (ex) {}
        },
        async () => {
          if (direct && !linked) {
            // The direct connect after a stall failed: the scan-based
            // reconnect takes over (once, also when it was given up already).
            direct.failed();
            return;
          }
          if (droppedAfterStall) {
            return;
          }
          await onDisconnected();
        },
      );
    } catch (ex) {
      this.connectFailed('AutoConnectScale', ex, errorCallback);
    }
  }

  /**
   * Counts a stall towards the silent-scale limit. A connection that sent no
   * valid data at all counts; valid data on a connection, stalled or not,
   * starts the count again (see reconnectScaleWhenStalled).
   *
   * @returns false when the scale stalled MAX_SILENT_STALLS times in a row
   *   without sending any valid data: it is then left disconnected until the
   *   app connects it again.
   */
  private countStall(stall: ConnectionStall): boolean {
    this.silentScaleStalls = stall.receivedData
      ? 0
      : this.silentScaleStalls + 1;
    if (this.silentScaleStalls >= MAX_SILENT_STALLS) {
      this.logger.log(
        'AutoConnectScale - Scale sent no data on ' +
          MAX_SILENT_STALLS +
          ' connections in a row, no more reconnects.',
      );
      return false;
    }
    return true;
  }

  /**
   * Android, after a stall: the scale is most likely still in range, so connect
   * by its id after a short pause, without the scan and the 2 s wait of the
   * usual reconnect. When that brings no link within
   * DIRECT_RECONNECT_TIMEOUT_MS, or fails, give it up and run `fallback`.
   *
   * @param generation scaleConnectGeneration when the stall was reported: a
   *   connect from outside since then takes over.
   * @param reconnectWanted checked again after the pause: the scale may have
   *   been forgotten or switched, or the app sent to the background, meanwhile.
   */
  private async reconnectScaleDirectly(
    connection: ScaleConnection,
    generation: number,
    reconnectWanted: (generation: number) => boolean,
    fallback: () => Promise<void>,
  ) {
    await sleep(STALL_RECONNECT_PAUSE_MS);
    if (!reconnectWanted(generation)) {
      return;
    }
    const attempt: DirectReconnect = {
      abandoned: false,
      linked: () => clearTimeout(timer),
      failed: () => {
        if (attempt.abandoned) {
          return;
        }
        attempt.abandoned = true;
        clearTimeout(timer);
        if (this.scaleConnectGeneration !== generation) {
          // On Android a newer connect replaced this one's callbacks: the
          // link may be the newer connect's, so leave it and do not scan.
          this.logScaleConnectedMeanwhile();
          return;
        }
        this.logger.log(
          'AutoConnectScale - Direct reconnect failed, scan for the scale.',
        );
        void this.disconnectById(connection.deviceId);
        fallback().catch((error: unknown) =>
          this.logger.error(
            'AutoConnectScale - Reconnect failed: ' + messageOf(error),
          ),
        );
      },
    };
    const timer = setTimeout(
      () => attempt.failed(),
      DIRECT_RECONNECT_TIMEOUT_MS,
    );
    this.logger.log('AutoConnectScale - Scale stopped sending, connect by id.');
    await this.connectScale({
      ...connection,
      scanForDevices: false,
      direct: attempt,
    });
  }

  /**
   * With "stay connected" off, the scale is left disconnected while the app
   * is in the background: the app connects it again on resume.
   */
  private keepsScaleDisconnected(): boolean {
    return (
      this.uiHelper.isActualAppStateActive() === false &&
      this.uiStettingsStorage.getSettings().bluetooth_scale_stay_connected ===
        false
    );
  }

  private logKeptDisconnected() {
    this.logger.log(
      'AutoConnectScale - App in the background, reconnect left to the resume.',
    );
  }

  private logScaleConnectedMeanwhile() {
    this.logger.log(
      'AutoConnectScale - Scale connected again meanwhile, reconnect dropped.',
    );
  }

  /**
   * Some scales go silent while the phone still reports them as connected,
   * and Android can take close to a minute to notice. When the scale that was
   * just connected reports a stalled link, drop it and reconnect right away.
   * Its first valid data ends a row of silent stalls.
   */
  private reconnectScaleWhenStalled(
    reconnect: (stall: ConnectionStall) => Promise<void>,
  ) {
    const scale = this.scale;
    let handled = false;
    scale.dataReceived.subscribe(() => {
      // The connection works: a later stall starts a new row.
      this.silentScaleStalls = 0;
    });
    scale.connectionStalled.subscribe((stall?: ConnectionStall) => {
      // Only for the scale in use: not for one that was dropped or replaced,
      // e.g. by another device, in the meantime.
      if (handled || this.scale !== scale) {
        return;
      }
      handled = true;
      this.logger.log('AutoConnectScale - Scale stopped sending, reconnect.');
      // A scale whose driver does not say counts as one that sent data, so
      // it is always reconnected.
      reconnect(stall ?? { receivedData: true }).catch((error: unknown) =>
        this.logger.error(
          'AutoConnectScale - Reconnect failed: ' + messageOf(error),
        ),
      );
    });
  }

  public async autoConnectPressureDevice(
    pressureType: PressureType,
    deviceId: string,
    _scanForDevices: boolean = false,
    successCallback: any = () => {},
    errorCallback: any = () => {},
    _timeout: number = 15000,
    _wasConnected: boolean = false,
  ) {
    if (_scanForDevices) {
      // iOS needs to know the scale, before auto connect can be done
      this.logger.log('AutoConnectPressureDevice - Scan for device');
      await this.findDeviceWithDirectId(deviceId, _timeout);
    }

    this.logger.log(
      'AutoConnectPressureDevice - We can start to connect to the type ' +
        pressureType,
    );
    try {
      ble.connect(
        deviceId,
        (data: PeripheralData) => {
          if (
            this.isLeftDevice(
              this.uiStettingsStorage.getSettings()?.pressure_id,
              deviceId,
            )
          ) {
            this.ignoreLeftConnect(deviceId);
            return;
          }
          // Update the connection retry, because we're in
          _wasConnected = true;
          this.logger.log(
            'AutoConnectPressureDevice - Pressure device connected.',
          );
          this.uiAnalytics.trackEvent(
            BLUETOOTH_TRACKING.TITLE,
            BLUETOOTH_TRACKING.ACTIONS.PRESSURE_USED,
            pressureType,
          );
          this.connectPressureCallback(pressureType, data);
          successCallback();

          try {
            const settings = this.uiStettingsStorage.getSettings();
            if (settings.bluetooth_devices_show_connection_messages === true) {
              this.uiToast.showInfoToast(
                this.translate.instant('PRESSURE.CONNECTED_SUCCESSFULLY') +
                  ' - ' +
                  this.getPressureDevice().device_name +
                  ' / ' +
                  this.getPressureDevice().device_id,
                false,
              );
            }
          } catch (ex) {}
        },
        async (e) => {
          const settings = this.uiStettingsStorage.getSettings();
          if (
            this.uiHelper.isActualAppStateActive() === false &&
            settings.pressure_stay_connected === false
          ) {
            //The app is actually not active, so we ignore the whole disconnect call, because we will connect again when we go active.
            return;
          }
          if (this.isOtherThanCurrent(this.pressureDevice, deviceId)) {
            this.ignoreOtherDisconnect();
            errorCallback();
            return;
          }
          this.logger.log(
            'AutoConnectPressureDevice - Pressure device disconnected.',
          );
          if (_wasConnected === true && settings.pressure_id) {
            if (settings.bluetooth_devices_show_connection_messages === true) {
              this.uiToast.showInfoToast('PRESSURE.DISCONNECTED_UNPLANNED');
            }
            _wasConnected = false;
          }

          this.disconnectPressureCallback();
          errorCallback();

          if (settings.pressure_id && settings.pressure_id === deviceId) {
            if (Capacitor.getPlatform() === 'android') {
              await this.findDeviceWithDirectId(deviceId, 6000);
              // Give it a short delay before reconnect
              await sleep(500);
            }

            await sleep(2000);

            // as long as the pressure id is known, and the device id is still the same try to reconnect.
            this.autoConnectPressureDevice(
              pressureType,
              deviceId,
              _scanForDevices,
              successCallback,
              errorCallback,
              _timeout,
              _wasConnected,
            );
          }
        },
      );
    } catch (ex) {
      this.connectFailed('AutoConnectPressureDevice', ex, errorCallback);
    }
  }

  public async autoConnectTemperatureDevice(
    temperatureType: TemperatureType,
    deviceId: string,
    _scanForDevices: boolean = false,
    successCallback: any = () => {},
    errorCallback: any = () => {},
    _timeout: number = 15000,
    _wasConnected: boolean = false,
  ) {
    if (_scanForDevices) {
      // iOS needs to know the scale, before auto connect can be done
      this.logger.log('AutoConnectTemperatureDevice - Scan for device');
      await this.findDeviceWithDirectId(deviceId, _timeout);
    }

    this.logger.log(
      'AutoConnectTemperatureDevice - We can start to connect to the type ' +
        temperatureType,
    );
    try {
      ble.autoConnect(
        deviceId,
        (data: PeripheralData) => {
          if (
            this.isLeftDevice(
              this.uiStettingsStorage.getSettings()?.temperature_id,
              deviceId,
            )
          ) {
            this.ignoreLeftConnect(deviceId);
            return;
          }
          this.logger.log(
            'AutoConnectTemperatureDevice - Temperature device connected.',
          );
          this.uiAnalytics.trackEvent(
            BLUETOOTH_TRACKING.TITLE,
            BLUETOOTH_TRACKING.ACTIONS.TEMPERATURE_USED,
            temperatureType,
          );
          this.connectTemperatureCallback(temperatureType, data);
          successCallback();

          try {
            const settings = this.uiStettingsStorage.getSettings();
            if (settings.bluetooth_devices_show_connection_messages === true) {
              this.uiToast.showInfoToast(
                this.translate.instant('TEMPERATURE.CONNECTED_SUCCESSFULLY') +
                  ' - ' +
                  this.getTemperatureDevice().device_name +
                  ' / ' +
                  this.getTemperatureDevice().device_id,
                false,
              );
            }
          } catch (ex) {}
        },
        () => {
          if (this.isOtherThanCurrent(this.temperatureDevice, deviceId)) {
            this.ignoreOtherDisconnect();
            errorCallback();
            return;
          }
          this.logger.log(
            'AutoConnectTemperatureDevice - Temperature device disconnected.',
          );
          const settings = this.uiStettingsStorage.getSettings();
          if (settings.bluetooth_devices_show_connection_messages === true) {
            this.uiToast.showInfoToast('TEMPERATURE.DISCONNECTED_UNPLANNED');
          }
          this.disconnectTemperatureCallback();
          errorCallback();
        },
      );
    } catch (ex) {
      this.connectFailed('AutoConnectTemperatureDevice', ex, errorCallback);
    }
  }

  public async autoConnectRefractometerDevice(
    refractometerType: RefractometerType,
    deviceId: string,
    _scanForDevices: boolean = false,
    successCallback: any = () => {},
    errorCallback: any = () => {},
    _timeout: number = 15000,
    _connectionRetry: number = 0,
  ) {
    if (_scanForDevices) {
      // iOS needs to know the scale, before auto connect can be done
      this.logger.log('AutoConnectRefractometerDevice - Scan for device');
      await this.findDeviceWithDirectId(deviceId, _timeout);
    }

    this.logger.log(
      'AutoConnectRefractometerDevice - We can start to connect to the type ' +
        refractometerType,
    );
    try {
      ble.autoConnect(
        deviceId,
        (data: PeripheralData) => {
          if (
            this.isLeftDevice(
              this.uiStettingsStorage.getSettings()?.refractometer_id,
              deviceId,
            )
          ) {
            this.ignoreLeftConnect(deviceId);
            return;
          }
          this.logger.log(
            'AutoConnectRefractometerDevice - Refractometer device connected.',
          );

          this.uiAnalytics.trackEvent(
            BLUETOOTH_TRACKING.TITLE,
            BLUETOOTH_TRACKING.ACTIONS.REFRACTOMETER_USED,
            refractometerType,
          );
          this.connectRefractometerCallback(refractometerType, data);
          successCallback();

          try {
            const settings = this.uiStettingsStorage.getSettings();
            let device = this.getRefractometerDevice();
            device.setTestType(settings.refractometer_test_type);
            device.setAutoTest(settings.refractometer_auto_test);
            device.setTestNumber(settings.refractometer_test_number);

            this.uiToast.showInfoToast(
              this.translate.instant('REFRACTOMETER.CONNECTED_SUCCESSFULLY') +
                ' - ' +
                this.getRefractometerDevice().device_name +
                ' / ' +
                this.getRefractometerDevice().device_id,
              false,
            );
          } catch (ex) {}
        },
        () => {
          if (this.isOtherThanCurrent(this.refractometerDevice, deviceId)) {
            this.ignoreOtherDisconnect();
            errorCallback();
            return;
          }
          this.logger.log(
            'AutoConnectRefractometerDevice - Refractometer device disconnected.',
          );
          const settings = this.uiStettingsStorage.getSettings();
          if (settings.bluetooth_devices_show_connection_messages === true) {
            this.uiToast.showInfoToast('REFRACTOMETER.DISCONNECTED_UNPLANNED');
          }
          this.disconnectRefractometerCallback();
          errorCallback();
        },
      );
    } catch (ex) {
      this.connectFailed('AutoConnectRefractometerDevice', ex, errorCallback);
    }
  }

  public stopScanning() {
    this.displaceScan();
    return new Promise(async (resolve, reject) => {
      try {
        await ble.withPromises.stopScan();
        resolve(undefined);
      } catch (ex) {
        resolve(undefined);
      }
    });
  }

  /** `ble` refused to start connecting, so neither of its callbacks follows. */
  private connectFailed(
    _context: string,
    _error: unknown,
    _errorCallback: () => void,
  ) {
    this.logger.error(
      _context + ' - Connecting could not be started: ' + messageOf(_error),
    );
    _errorCallback();
  }

  private disconnectFailed(
    _deviceKey: string,
    _error: unknown,
    _showToast: boolean,
  ) {
    this.logger.error(
      'Disconnecting the ' +
        _deviceKey.toLowerCase() +
        ' device failed: ' +
        messageOf(_error),
    );
    if (_showToast) {
      void this.uiToast.showInfoToast(_deviceKey + '.DISCONNECT_FAILED');
    }
  }

  private __sendEvent(_type: CoffeeBluetoothServiceEvent) {
    this.eventSubject.next(_type);
  }

  private toFixedIfNecessary(value: any, dp: any) {
    const parsedFloat = parseFloat(value);
    if (isNaN(parsedFloat)) {
      return 0;
    }
    return +parsedFloat.toFixed(dp);
  }

  private connectCallback(deviceType: ScaleType, data: PeripheralData) {
    // wait for full data
    if (!this.scale || 'characteristics' in data) {
      // A scale built for an earlier callback, and never told of a disconnect,
      // would otherwise keep its timers and go on writing.
      this.scale?.release();
      this.scale = makeDevice(deviceType, this.withSavedScaleName(data));
      this.logger.log('Connected successfully');
      // this.uiToast.showInfoToast('SCALE.CONNECTED_SUCCESSFULLY');
      this.__sendEvent(CoffeeBluetoothServiceEvent.CONNECTED_SCALE);
    }
  }

  /**
   * The connect data with the name saved for this scale when the plugin reports
   * none: the Acaia driver picks its model rules (timer, status unit) by name.
   */
  private withSavedScaleName(data: PeripheralData): PeripheralData {
    if (data.name) {
      return data;
    }
    const known = (
      this.uiStettingsStorage.getSettings()?.known_bluetooth_devices ?? []
    ).find((device) =>
      sameDevice(device, { kind: BluetoothTypes.SCALE, id: data.id }),
    );
    return known?.name ? { ...data, name: known.name } : data;
  }

  private disconnectCallback() {
    if (this.scale) {
      this.scale.disconnectTriggered();
      this.scale = null;
      // this.uiToast.showInfoToast('SCALE.DISCONNECTED_UNPLANNED');
      this.logger.log('Disconnected successfully');
    }
    // Send disconnect callback, even if scale is already null/not existing anymore
    this.__sendEvent(CoffeeBluetoothServiceEvent.DISCONNECTED_SCALE);
  }

  private connectPressureCallback(
    pressureTaype: PressureType,
    data: PeripheralData,
  ) {
    // wait for full data
    if (!this.pressureDevice || 'characteristics' in data) {
      this.pressureDevice = makePressureDevice(pressureTaype, data);
      this.logger.log('Pressure Connected successfully');
      // this.uiToast.showInfoToast('PRESSURE.CONNECTED_SUCCESSFULLY');
      this.__sendEvent(CoffeeBluetoothServiceEvent.CONNECTED_PRESSURE);
    }
  }

  private disconnectPressureCallback() {
    if (this.pressureDevice) {
      this.pressureDevice.disconnect();
      this.pressureDevice = null;
      // this.uiToast.showInfoToast('PRESSURE.DISCONNECTED_UNPLANNED');
      this.logger.log('Disconnected successfully');
    }
    // Send disconnect callback, even if scale is already null/not existing anymore
    this.__sendEvent(CoffeeBluetoothServiceEvent.DISCONNECTED_PRESSURE);
  }

  private connectTemperatureCallback(
    temperatureType: TemperatureType,
    data: PeripheralData,
  ) {
    // wait for full data
    if (!this.temperatureDevice || 'characteristics' in data) {
      this.temperatureDevice = makeTemperatureDevice(temperatureType, data);
      this.logger.log('Temperature Connected successfully');
      // this.uiToast.showInfoToast('PRESSURE.CONNECTED_SUCCESSFULLY');
      this.__sendEvent(CoffeeBluetoothServiceEvent.CONNECTED_TEMPERATURE);
    }
  }

  private disconnectTemperatureCallback() {
    if (this.temperatureDevice) {
      this.temperatureDevice.disconnect();
      this.temperatureDevice = null;
      // this.uiToast.showInfoToast('PRESSURE.DISCONNECTED_UNPLANNED');
      this.logger.log('Disconnected successfully');
    }
    // Send disconnect callback, even if scale is already null/not existing anymore
    this.__sendEvent(CoffeeBluetoothServiceEvent.DISCONNECTED_TEMPERATURE);
  }

  private connectRefractometerCallback(
    refractometerType: RefractometerType,
    data: PeripheralData,
  ) {
    // wait for full data
    if (!this.refractometerDevice || 'characteristics' in data) {
      this.refractometerDevice = makeRefractometerDevice(
        refractometerType,
        data,
      );
      this.logger.log('Refractometer Connected successfully');
      this.__sendEvent(CoffeeBluetoothServiceEvent.CONNECTED_REFRACTOMETER);
    }
  }

  private disconnectRefractometerCallback() {
    if (this.refractometerDevice) {
      this.refractometerDevice.disconnect();
      this.refractometerDevice = null;
      this.logger.log('Disconnected successfully');
    }
    // Send disconnect callback, even if scale is already null/not existing anymore
    this.__sendEvent(CoffeeBluetoothServiceEvent.DISCONNECTED_REFRACTOMETER);
  }
}
