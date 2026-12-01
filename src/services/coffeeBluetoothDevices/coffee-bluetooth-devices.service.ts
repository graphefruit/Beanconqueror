import { EventEmitter, inject, Injectable } from '@angular/core';

import { Capacitor } from '@capacitor/core';
import { TranslateService } from '@ngx-translate/core';
import { Observable, Subject, Subscription } from 'rxjs';

import { BasicGrillThermometer } from 'src/classes/devices/basicGrillThermometer';
import { BlackcoffeeScale } from 'src/classes/devices/blackcoffeeScale';
import { BluetoothScale } from 'src/classes/devices/bluetoothDevice';
import { BookooScale } from 'src/classes/devices/bokooScale';
import { BookooMotto } from 'src/classes/devices/bookooMotto';
import { BookooPressure } from 'src/classes/devices/bookooPressure';
import { Logger } from 'src/classes/devices/common/logger';
import { DifluidMicrobalance } from 'src/classes/devices/difluidMicrobalance';
import { DiFluidR2Refractometer } from 'src/classes/devices/difluidR2Refractometer';
import { ETITemperature } from 'src/classes/devices/etiTemperature';
import {
  Grinder,
  GrinderDevice,
} from 'src/classes/devices/grinderBluetoothDevice';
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
  GrinderType,
  MachineType,
  makeDevice,
  makeGrinderDevice,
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
import { UIAnalytics } from '../uiAnalytics';
import { UIHelper } from '../uiHelper';
import { UISettingsStorage } from '../uiSettingsStorage';
import { UIToast } from '../uiToast';

declare var ble: any;
declare var cordova: any;

export enum CoffeeBluetoothServiceEvent {
  CONNECTED_SCALE,
  DISCONNECTED_SCALE,
  CONNECTED_PRESSURE,
  DISCONNECTED_PRESSURE,
  CONNECTED_TEMPERATURE,
  DISCONNECTED_TEMPERATURE,
  CONNECTED_REFRACTOMETER,
  DISCONNECTED_REFRACTOMETER,
  CONNECTED_GRINDER,
  DISCONNECTED_GRINDER,
}

@Injectable({
  providedIn: 'root',
})
export class CoffeeBluetoothDevicesService {
  private readonly uiStettingsStorage = inject(UISettingsStorage);
  private readonly translate = inject(TranslateService);
  private readonly uiToast = inject(UIToast);
  private readonly uiHelper = inject(UIHelper);
  private readonly uiAnalytics = inject(UIAnalytics);

  public scale: BluetoothScale | null = null;
  public pressureDevice: PressureDevice | null = null;
  public temperatureDevice: TemperatureDevice | null = null;
  public refractometerDevice: RefractometerDevice | null = null;
  public grinderDevice: GrinderDevice | null = null;
  public failed: boolean;
  public ready: boolean;
  private readonly logger: Logger;
  private eventSubject = new Subject<CoffeeBluetoothServiceEvent>();
  private androidPermissions: any = null;

  private scanBluetoothTimeout: any = null;
  private grinderConnectionGeneration = 0;
  private grinderReconnectTimeout: any = null;
  private grinderDisconnectRequested = false;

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
    return new Promise<boolean>((resolve, reject) => {
      try {
        if (Capacitor.getPlatform() === 'android') {
          this.androidPermissions.hasPermission(
            this.androidPermissions.ACCESS_FINE_LOCATION,
            (_status: any) => {
              if (_status.hasPermission === false) {
                resolve(false);
              } else {
                resolve(true);
              }
            },
            () => {
              resolve(false);
            },
          );
        } else {
          resolve(true);
        }
      } catch (ex) {
        resolve(true);
      }
    });
  }

  public async hasBluetoothPermission(): Promise<boolean> {
    return new Promise<boolean>((resolve, reject) => {
      try {
        if (Capacitor.getPlatform() === 'android') {
          this.androidPermissions.hasPermission(
            this.androidPermissions.BLUETOOTH_ADMIN,
            (_status: any) => {
              if (_status.hasPermission === false) {
                resolve(false);
              } else {
                resolve(true);
              }
            },
            () => {
              resolve(false);
            },
          );
        } else {
          resolve(true);
        }
      } catch (ex) {
        resolve(true);
      }
    });
  }

  public async requestBluetoothPermissions() {
    return new Promise<boolean>((resolve, reject) => {
      try {
        this.androidPermissions.requestPermission(
          this.androidPermissions.BLUETOOTH_ADMIN,
          (_status: any) => {
            if (_status.hasPermission === false) {
              resolve(false);
            } else {
              resolve(true);
            }
          },
          () => {
            resolve(false);
          },
        );
      } catch (ex) {
        resolve(true);
      }
    });
  }

  public async requestLocationPermissions() {
    return new Promise<boolean>((resolve, reject) => {
      try {
        this.androidPermissions.requestPermission(
          this.androidPermissions.ACCESS_FINE_LOCATION,
          (_status: any) => {
            if (_status.hasPermission === false) {
              resolve(false);
            } else {
              resolve(true);
            }
          },
          () => {
            resolve(false);
          },
        );
      } catch (ex) {
        resolve(true);
      }
    });
  }

  private clearScanAllBluetoothDevicesAndPassBackTimeout() {
    if (this.scanBluetoothTimeout !== null) {
      clearTimeout(this.scanBluetoothTimeout);
      this.scanBluetoothTimeout = null;
    }
  }
  public async scanAllBluetoothDevicesAndPassBack(
    _foundDeviceFunction = (foundDevice: any) => {},
    _finishedFunction = (finsishedDevices: any) => {},
    _timeout: number = 60000,
  ) {
    const devicesFound: Array<any> = [];
    const stopScanningAndFinish = async () => {
      this.logger.log(
        'Error called or timeout ' + _timeout + ' milliseconds exceeded',
      );
      this.stopScanning();
      if (_finishedFunction) {
        _finishedFunction(devicesFound);
      }
    };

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
        this.logger.log(
          Date().toString() + 'Device found ' + JSON.stringify(scanDevice),
        );
        devicesFound.push(scanDevice);
        if (_foundDeviceFunction) {
          _foundDeviceFunction(scanDevice);
        }
      },
      () => {
        this.clearScanAllBluetoothDevicesAndPassBackTimeout();
        stopScanningAndFinish();
      },
    );
    this.scanBluetoothTimeout = setTimeout(async () => {
      this.logger.log('scanAllBluetoothDevicesAndPassBack timeout triggered');
      stopScanningAndFinish();
    }, _timeout);
  }

  public scanForDevicesAndReport(_searchingType: BluetoothTypes) {
    const observable: Observable<any> = new Observable((subscriber) => {
      const foundDevices = [];
      this.scanAllBluetoothDevicesAndPassBack(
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
          } else if (_searchingType === BluetoothTypes.GRINDER) {
            type = this.getGrinderDeviceType(scanDevice);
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

              this.logger.log(
                'Supported device found ' + JSON.stringify(scanDevice),
              );
            }
          }
        },
        (_devices: Array<any>) => {
          subscriber.complete();
        },
      );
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
              (scanDevice) => {
                if (
                  scanDevice.id &&
                  checkIds[scanDevice.id.toLowerCase()] === false
                ) {
                  checkIds[scanDevice.id.toLowerCase()] = true;
                  this.logger.log(
                    'findDeviceWithDirectIds - we found the exact searched device  ' +
                      JSON.stringify(scanDevice),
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
                  this.clearScanAllBluetoothDevicesAndPassBackTimeout();
                  this.stopScanning();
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
              (scanDevice) => {
                if (
                  scanDevice.id &&
                  scanDevice.id.toLowerCase() === _id.toLowerCase()
                ) {
                  this.logger.log(
                    'findDeviceWithDirectId - we found the exact searched device  ' +
                      JSON.stringify(scanDevice),
                  );
                  // We found all needed devices.
                  promiseResolved = true;
                  this.clearScanAllBluetoothDevicesAndPassBackTimeout();
                  this.stopScanning();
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
        (scanDevice) => {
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
            this.clearScanAllBluetoothDevicesAndPassBackTimeout();
            this.stopScanning();
            const devices = [scanDevice];
            resolve(devices);
            this.logger.log(
              'Temperature devices found ' + JSON.stringify(scanDevice),
            );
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
        resolve(false);
      }
    });
  }

  public disconnectGrinderDevice(
    deviceId: string,
    show_toast: boolean = true,
  ): Promise<boolean> {
    return new Promise<boolean>(async (resolve, reject) => {
      try {
        ++this.grinderConnectionGeneration;
        this.grinderDisconnectRequested = true;
        this.clearGrinderReconnectTimeout();

        const grinderDevice = this.grinderDevice;
        this.grinderDevice = null;
        await grinderDevice?.disconnectAndWait();
        await ble.withPromises.disconnect(deviceId);
        if (show_toast) {
          void this.uiToast.showInfoToast('GRINDER.DISCONNECTED_SUCCESSFULLY');
        }
        resolve(true);
      } catch (ex) {
        resolve(false);
      }
    });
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

  public getGrinderDevice() {
    return this.grinderDevice;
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

  public async setGrinderLiveSettings(
    attributes: Partial<Grinder>,
  ): Promise<boolean> {
    if (!this.grinderDevice) {
      return false;
    }
    try {
      return await this.grinderDevice.setLiveSettings(attributes);
    } catch (ex) {
      this.logger.error('Setting grinder live settings failed', ex);
      return false;
    }
  }

  public getGrinderBurrGap() {
    try {
      if (this.grinderDevice) {
        return this.toFixedIfNecessary(this.grinderDevice.getBurrGap(), 2);
      }
      return 0;
    } catch (ex) {
      return 0;
    }
  }

  public getGrinderRpmSpeed() {
    try {
      if (this.grinderDevice) {
        return this.toFixedIfNecessary(this.grinderDevice.getRpmSpeed(), 0);
      }
      return 0;
    } catch (ex) {
      return 0;
    }
  }

  public getGrinderFeedspeed() {
    try {
      if (this.grinderDevice) {
        return this.toFixedIfNecessary(this.grinderDevice.getFeedspeed(), 2);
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

  public getGrinderDeviceType(deviceGrinder) {
    if (BookooMotto.test(deviceGrinder)) {
      this.logger.log('BleManager - We found a Bookoo Motto grinder device ');
      return { id: deviceGrinder.id, type: GrinderType.BOOKOO_MOTTO };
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

  public async reconnectGrinderDevice(
    grinderType: GrinderType,
    deviceId: string,
    successCallback: any = () => undefined,
    errorCallback: any = () => undefined,
  ) {
    try {
      const reconnectGeneration = ++this.grinderConnectionGeneration;
      this.grinderDisconnectRequested = true;
      this.clearGrinderReconnectTimeout();

      const grinderDevice = this.grinderDevice;
      this.grinderDevice = null;
      await grinderDevice?.disconnectAndWait();
      try {
        await ble.withPromises.disconnect(deviceId);
      } catch (ex) {
        this.logger.log('Reconnect grinder disconnect cleanup failed');
      }

      if (
        this.grinderConnectionGeneration !== reconnectGeneration ||
        !this.grinderDisconnectRequested
      ) {
        return;
      }

      this.grinderReconnectTimeout = setTimeout(() => {
        this.grinderReconnectTimeout = null;
        if (
          this.grinderConnectionGeneration !== reconnectGeneration ||
          !this.grinderDisconnectRequested
        ) {
          return;
        }

        void this.autoConnectGrinderDevice(
          grinderType,
          deviceId,
          true,
          successCallback,
          errorCallback,
        );
      }, 2000);
    } catch (ex) {
      void errorCallback();
    }
  }

  public async autoConnectScale(
    deviceType: ScaleType,
    deviceId: string,
    _scanForDevices: boolean = false,
    successCallback: any = () => {},
    errorCallback: any = () => {},
    _timeout: number = 60000,
    _wasConnected: boolean = false,
  ) {
    if (_scanForDevices) {
      this.logger.log('AutoConnectScale - Scan for device');
      // iOS needs to know the scale, before auto connect can be done
      await this.findDeviceWithDirectId(deviceId, _timeout);
    }

    this.logger.log(
      'AutoConnectScale - We can start to connect to the id ' +
        deviceId +
        ' and type ' +
        deviceType,
    );
    try {
      ble.connect(
        deviceId,
        (data: PeripheralData) => {
          this.logger.log('AutoConnectScale - Scale device connected.');
          _wasConnected = true;
          this.uiAnalytics.trackEvent(
            BLUETOOTH_TRACKING.TITLE,
            BLUETOOTH_TRACKING.ACTIONS.SCALE_USED,
            deviceType,
          );
          this.connectCallback(deviceType, data);
          successCallback();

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
          const settings = this.uiStettingsStorage.getSettings();
          if (
            this.uiHelper.isActualAppStateActive() === false &&
            settings.bluetooth_scale_stay_connected === false
          ) {
            //The app is actually not active, so we ignore the whole disconnect call, because we will connect again when we go active.
            return;
          }
          this.logger.log('AutoConnectScale - Scale device disconnected.');
          if (_wasConnected === true && settings.scale_id) {
            if (settings.bluetooth_devices_show_connection_messages === true) {
              this.uiToast.showInfoToast('SCALE.DISCONNECTED_UNPLANNED');
            }
            _wasConnected = false;
          }

          this.disconnectCallback();
          errorCallback();

          if (settings.scale_id && settings.scale_id === deviceId) {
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

            // as long as the pressure id is known, and the device id is still the same try to reconnect.
            this.autoConnectScale(
              deviceType,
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
    } catch (ex) {}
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
      'AutoConnectPressureDevice - We can start to connect to the id ' +
        deviceId +
        ' and type ' +
        pressureType,
    );
    try {
    } catch (ex) {}
    try {
      ble.connect(
        deviceId,
        (data: PeripheralData) => {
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
    } catch (ex) {}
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
      'AutoConnectTemperatureDevice - We can start to connect to the id ' +
        deviceId +
        ' and type ' +
        temperatureType,
    );
    try {
      ble.autoConnect(
        deviceId,
        (data: PeripheralData) => {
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
    } catch (ex) {}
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
      'AutoConnectRefractometerDevice - We can start to connect to the id ' +
        deviceId +
        ' and type ' +
        refractometerType,
    );
    try {
      ble.autoConnect(
        deviceId,
        (data: PeripheralData) => {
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
    } catch (ex) {}
  }

  public async autoConnectGrinderDevice(
    grinderType: GrinderType,
    deviceId: string,
    _scanForDevices: boolean = false,
    successCallback: any = () => undefined,
    errorCallback: any = () => undefined,
    _timeout: number = 15000,
    _wasConnected: boolean = false,
  ) {
    const connectionGeneration = ++this.grinderConnectionGeneration;
    this.grinderDisconnectRequested = false;
    this.clearGrinderReconnectTimeout();
    let disconnectHandled = false;

    if (_scanForDevices) {
      this.logger.log('AutoConnectGrinderDevice - Scan for device');
      await this.findDeviceWithDirectId(deviceId, _timeout);
    }

    if (!this.isCurrentGrinderConnection(connectionGeneration)) {
      return;
    }

    this.logger.log(
      'AutoConnectGrinderDevice - We can start to connect to the id ' +
        deviceId +
        ' and type ' +
        grinderType,
    );
    // Service discovery must not race an active Android LE scan. This also
    // covers automatic reconnects, which scan for the saved device first.
    await this.stopScanning();
    if (!this.isCurrentGrinderConnection(connectionGeneration)) {
      return;
    }

    try {
      ble.connect(
        deviceId,
        (data: PeripheralData) => {
          if (!this.isCurrentGrinderConnection(connectionGeneration)) {
            return;
          }

          this.logger.log(
            'AutoConnectGrinderDevice - Grinder device connected.',
          );
          void this.connectGrinderCallback(
            grinderType,
            data,
            connectionGeneration,
          )
            .then(async (grinderConnected) => {
              if (!this.isCurrentGrinderConnection(connectionGeneration)) {
                return;
              }

              if (!grinderConnected) {
                await this.disconnectGrinderDevice(deviceId, false);
                void errorCallback();
                return;
              }

              const grinderDevice = this.getGrinderDevice();
              if (
                !this.isCurrentGrinderConnection(connectionGeneration) ||
                !grinderDevice
              ) {
                return;
              }

              _wasConnected = true;
              try {
                this.uiAnalytics.trackEvent(
                  BLUETOOTH_TRACKING.TITLE,
                  BLUETOOTH_TRACKING.ACTIONS.GRINDER_USED,
                  grinderType,
                );
                const settings = this.uiStettingsStorage.getSettings();
                if (
                  settings.bluetooth_devices_show_connection_messages === true
                ) {
                  void this.uiToast.showInfoToast(
                    this.translate.instant('GRINDER.CONNECTED_SUCCESSFULLY') +
                      ' - ' +
                      grinderDevice.device_name +
                      ' / ' +
                      grinderDevice.device_id,
                    false,
                  );
                }
              } catch (ex) {
                this.logger.error(
                  'AutoConnectGrinderDevice success failed',
                  ex,
                );
              }

              void successCallback();
            })
            .catch((error) => {
              if (!this.isCurrentGrinderConnection(connectionGeneration)) {
                return;
              }

              this.logger.error('AutoConnectGrinderDevice init failed', error);
              void this.disconnectGrinderDevice(deviceId, false).finally(() => {
                void errorCallback();
              });
            });
        },
        async () => {
          if (
            disconnectHandled ||
            !this.isCurrentGrinderConnection(connectionGeneration)
          ) {
            return;
          }
          disconnectHandled = true;

          const settings = this.uiStettingsStorage.getSettings();
          if (
            this.uiHelper.isActualAppStateActive() === false &&
            settings.grinder_stay_connected === false
          ) {
            return;
          }

          this.logger.log(
            'AutoConnectGrinderDevice - Grinder device disconnected.',
          );
          const shouldReconnect =
            _wasConnected === true &&
            settings.grinder_id &&
            settings.grinder_id === deviceId;

          if (_wasConnected === true && settings.grinder_id) {
            if (settings.bluetooth_devices_show_connection_messages === true) {
              void this.uiToast.showInfoToast('GRINDER.DISCONNECTED_UNPLANNED');
            }
          }
          _wasConnected = false;

          await this.disconnectGrinderCallback(connectionGeneration);
          void errorCallback();

          if (shouldReconnect) {
            if (Capacitor.getPlatform() === 'android') {
              await this.findDeviceWithDirectId(deviceId, 6000);
              if (!this.isCurrentGrinderConnection(connectionGeneration)) {
                return;
              }
              await sleep(500);
            }

            await sleep(2000);
            if (!this.isCurrentGrinderConnection(connectionGeneration)) {
              return;
            }

            void this.autoConnectGrinderDevice(
              grinderType,
              deviceId,
              _scanForDevices,
              successCallback,
              errorCallback,
              _timeout,
              false,
            );
          }
        },
      );
    } catch (ex) {
      this.logger.error('AutoConnectGrinderDevice failed', ex);
    }
  }

  public stopScanning() {
    return new Promise(async (resolve, reject) => {
      try {
        await ble.withPromises.stopScan();
        resolve(undefined);
      } catch (ex) {
        resolve(undefined);
      }
    });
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
      this.scale = makeDevice(deviceType, data);
      this.logger.log('Connected successfully');
      // this.uiToast.showInfoToast('SCALE.CONNECTED_SUCCESSFULLY');
      this.__sendEvent(CoffeeBluetoothServiceEvent.CONNECTED_SCALE);
    }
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

  private connectGrinderCallback(
    grinderType: GrinderType,
    data: PeripheralData,
    connectionGeneration: number,
  ): Promise<boolean> {
    return this.initializeGrinder(grinderType, data, connectionGeneration);
  }

  private async initializeGrinder(
    grinderType: GrinderType,
    data: PeripheralData,
    connectionGeneration: number,
  ): Promise<boolean> {
    if (!this.isCurrentGrinderConnection(connectionGeneration)) {
      return false;
    }

    if (!data.characteristics?.length) {
      this.logger.log(
        'Grinder connected before service discovery finished, waiting for characteristics',
      );
      return Promise.resolve(false);
    }

    if (
      this.grinderDevice?.device_id === data.id &&
      this.grinderDevice.hasGrinderData()
    ) {
      this.logger.log('Grinder device already initialized');
      return Promise.resolve(true);
    }

    if (this.grinderDevice) {
      const previousGrinderDevice = this.grinderDevice;
      this.grinderDevice = null;
      await previousGrinderDevice.disconnectAndWait();
      if (!this.isCurrentGrinderConnection(connectionGeneration)) {
        return false;
      }
    }

    const grinderDevice = makeGrinderDevice(grinderType, data);
    if (!grinderDevice) {
      this.logger.log('Grinder device type could not be initialized');
      return Promise.resolve(false);
    }

    this.grinderDevice = grinderDevice;
    const ready = await this.waitForGrinderReady(grinderDevice);
    if (
      !ready ||
      !this.isCurrentGrinderConnection(connectionGeneration) ||
      this.grinderDevice !== grinderDevice
    ) {
      if (this.grinderDevice === grinderDevice) {
        this.grinderDevice = null;
      }
      await grinderDevice.disconnectAndWait();
      this.logger.log('Grinder did not become ready after connection');
      return false;
    }

    this.logger.log('Grinder Connected successfully');
    this.__sendEvent(CoffeeBluetoothServiceEvent.CONNECTED_GRINDER);
    return true;
  }

  private waitForGrinderReady(grinderDevice: GrinderDevice): Promise<boolean> {
    if (
      grinderDevice.waitForInitialData === false ||
      grinderDevice.hasGrinderData()
    ) {
      return Promise.resolve(true);
    }

    return new Promise<boolean>((resolve) => {
      let resolved = false;
      let subscription: Subscription | undefined = undefined;
      const timeout = setTimeout(() => {
        if (resolved) {
          return;
        }

        resolved = true;
        subscription?.unsubscribe();
        resolve(false);
      }, 5000);

      subscription = grinderDevice.grinderChange.subscribe(() => {
        if (resolved) {
          return;
        }

        resolved = true;
        clearTimeout(timeout);
        subscription?.unsubscribe();
        resolve(true);
      });
    });
  }

  private async disconnectGrinderCallback(
    connectionGeneration: number,
  ): Promise<void> {
    if (!this.isCurrentGrinderConnection(connectionGeneration)) {
      return;
    }

    const grinderDevice = this.grinderDevice;
    this.grinderDevice = null;
    if (grinderDevice) {
      await grinderDevice.disconnectAndWait();
      this.logger.log('Disconnected successfully');
    }
    // Send disconnect callback, even if scale is already null/not existing anymore
    this.__sendEvent(CoffeeBluetoothServiceEvent.DISCONNECTED_GRINDER);
  }

  private isCurrentGrinderConnection(connectionGeneration: number): boolean {
    return (
      this.grinderConnectionGeneration === connectionGeneration &&
      !this.grinderDisconnectRequested
    );
  }

  private clearGrinderReconnectTimeout(): void {
    if (this.grinderReconnectTimeout) {
      clearTimeout(this.grinderReconnectTimeout);
      this.grinderReconnectTimeout = null;
    }
  }
}
