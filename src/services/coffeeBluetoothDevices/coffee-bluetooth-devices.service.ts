import { EventEmitter, inject, Service } from '@angular/core';

import { Capacitor } from '@capacitor/core';
import { TranslateService } from '@ngx-translate/core';
import { Observable, Subject } from 'rxjs';

import { BasicGrillThermometer } from 'src/classes/devices/basicGrillThermometer';
import { BlackcoffeeScale } from 'src/classes/devices/blackcoffeeScale';
import { BluetoothScale } from 'src/classes/devices/bluetoothDevice';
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
import {
  readSetups,
  roleOfSetup,
  scaleTitle,
  setupOf,
  setupValues,
} from '../../stores/settings/scale-role-rules';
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

/** How connecting the scale the app wants went; 'stale' when another one was wanted meanwhile. */
export type ScaleConnection = 'connected' | 'not-found' | 'stale';

/** How long one search for the wanted scale runs. */
export const SCALE_SEARCH_MS = 10_000;
/** How long connecting the wanted scale may take; `ble.connect` waits without end on iOS. */
export const SCALE_CONNECT_MS = 30_000;
/** A search taken over by another caller is started again this often. */
const SCALE_SEARCH_TRIES = 3;
/** Android answers GATT 133 when connecting right after the scan stopped. */
const ANDROID_SCAN_SETTLE_MS = 500;

type ScaleScan = 'found' | 'displaced' | 'ended' | 'stale';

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

  /**
   * The scale the app wants now (two scales by brewing style); undefined
   * until one is chosen, and then the stored scale (`scale_id`) is wanted,
   * as with one scale. Only a scale that is set up counts, or one the
   * chooser tries (`scaleTrial`).
   */
  private wantedScaleId: string | undefined;
  private scaleTrial = false;
  /** Counts up with every switch; the reconnecting of an older one ends. */
  private scaleGeneration = 0;
  /** Ends the running search for the wanted scale. */
  private endScaleSearch?: () => void;
  /** Ids of scales whose `ble.connect` has not answered yet. */
  private readonly scaleConnecting = new Set<string>();
  /** The direct searches of other callers (start, Move 2, reconnecting); a scale search waits for them. */
  private directSearches: Promise<unknown> = Promise.resolve();
  private androidPermissions: any = null;

  /** The scan that owns the one native scan; a new scan or a stop by anyone else displaces it. */
  private activeScan: ActiveScan | null = null;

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

  /** The id of the scale the app wants now; '' for none. */
  public scaleTarget(): string {
    const settings = this.uiStettingsStorage.getSettings();
    const wanted = this.wantedScaleId;
    if (
      wanted !== undefined &&
      (this.scaleTrial || (settings && setupOf(readSetups(settings), wanted)))
    ) {
      return wanted;
    }
    return settings?.scale_id ?? '';
  }

  /**
   * Makes `id` the wanted scale and ends the reconnecting of any other one.
   * `trial`: the chooser connects a scale that is not set up yet.
   */
  public useScale(id: string, trial = false): void {
    const before = this.scaleTarget();
    this.wantedScaleId = id;
    this.scaleTrial = trial;
    if (!sameDeviceId(before, this.scaleTarget())) {
      this.scaleGeneration++;
      // A search for another scale ends here; it must not stay "searching".
      const search = this.deviceState.scaleSearch();
      if (search?.state === 'searching' && !sameDeviceId(search.id, id)) {
        this.endScaleSearch?.();
        this.deviceState.setScaleSearch(undefined);
      }
    }
  }

  /**
   * Disconnects the scale `id` without giving up its role: no scale is
   * wanted until a brew, the barista mode or the user asks for one again.
   */
  public async leaveScale(id: string): Promise<boolean> {
    this.endScaleSearch?.();
    if (sameDeviceId(this.scaleTarget(), id)) {
      this.wantedScaleId = '';
      this.scaleTrial = true;
    }
    this.scaleGeneration++;
    this.deviceState.setScaleSearch(undefined);
    if (this.scale && sameDeviceId(this.scale.device_id ?? '', id)) {
      return this.disconnect(id, false);
    }
    await this.disconnectById(id);
    return true;
  }

  /** The chooser is done with its trial; the wanted scale counts again only when set up. */
  public endScaleTrial(): void {
    if (this.scaleTrial) {
      this.scaleTrial = false;
      this.scaleGeneration++;
    }
  }

  /**
   * Connects the wanted scale on demand (two scales by brewing style): the
   * other scale is disconnected and its reconnecting ends, then a search of
   * its own looks for `id` (a search another caller took over is started
   * again, it is not "not found") and connects it within SCALE_CONNECT_MS.
   * Never more than one such search runs; a newer call ends this one.
   */
  public async connectScale(
    id: string,
    type: ScaleType,
  ): Promise<ScaleConnection> {
    const current = this.scale;
    if (current && sameDeviceId(current.device_id ?? '', id)) {
      this.useScale(id);
      this.deviceState.setScaleSearch({ id, state: 'connected' });
      return 'connected';
    }
    this.endScaleSearch?.();
    this.useScale(id);
    const generation = ++this.scaleGeneration;
    const stale = () => generation !== this.scaleGeneration;
    this.deviceState.setScaleSearch({ id, state: 'searching' });
    this.logger.log('Looking for the ' + this.roleName(id));
    await this.leaveScaleBefore(current, stale);
    const searched = await this.lookForScale(id, stale);
    if (searched !== 'found') {
      return searched;
    }
    if (Capacitor.getPlatform() === 'android') {
      await sleep(ANDROID_SCAN_SETTLE_MS);
      if (stale()) {
        return 'stale';
      }
    }
    const connected = await this.connectFoundScale(id, type);
    this.endScaleSearch = undefined;
    if (stale()) {
      return 'stale';
    }
    if (!connected) {
      // Ends a connecting that still waits, and the reconnecting with it.
      this.scaleGeneration++;
      void this.disconnectById(id);
      return this.scaleNotFound(id);
    }
    this.deviceState.setScaleSearch({ id, state: 'connected' });
    return 'connected';
  }

  /**
   * Ends every connecting that still waits, also one of this scale from
   * before (e.g. the start), so that one search and one connect run; then
   * disconnects the scale of before, unless a newer switch came meanwhile.
   */
  private async leaveScaleBefore(
    current: BluetoothScale | null,
    stale: () => boolean,
  ): Promise<void> {
    await Promise.all(
      [...this.scaleConnecting].map((pending) => this.disconnectById(pending)),
    );
    if (!stale() && current && this.scale === current) {
      await this.disconnect(current.device_id, false);
    }
  }

  /** 'found', else how the search ended: not found, could not search, or stale. */
  private async lookForScale(
    id: string,
    stale: () => boolean,
  ): Promise<'found' | ScaleConnection> {
    const problem = stale() ? undefined : await this.scaleSearchProblem();
    if (stale()) {
      return 'stale';
    }
    if (problem) {
      this.logger.log(
        'The ' + this.roleName(id) + ' cannot be searched: ' + problem,
      );
      this.deviceState.setScaleSearch({ id, state: problem });
      return 'not-found';
    }
    const found = await this.searchScale(id, stale);
    if (stale()) {
      return 'stale';
    }
    return found ? 'found' : this.scaleNotFound(id);
  }

  /**
   * Resolves whether the scale connected within SCALE_CONNECT_MS; a newer
   * search ends the wait. A failed attempt (e.g. Android's GATT 133) does not
   * end it: the reconnecting of autoConnectScale tries again meanwhile.
   */
  private connectFoundScale(id: string, type: ScaleType): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => resolve(false), SCALE_CONNECT_MS);
      this.endScaleSearch = () => {
        clearTimeout(timer);
        resolve(false);
      };
      void this.autoConnectScale(type, id, false, () => {
        clearTimeout(timer);
        resolve(true);
      });
    });
  }

  /** Why the scale cannot be searched now; asks for nothing, as a brew may run. */
  private async scaleSearchProblem(): Promise<
    'bluetooth-off' | 'permission' | undefined
  > {
    if (
      !(await this.hasLocationPermission()) ||
      !(await this.hasBluetoothPermission())
    ) {
      return 'permission';
    }
    return (await this.bluetoothOn()) ? undefined : 'bluetooth-off';
  }

  private scaleNotFound(id: string): ScaleConnection {
    this.logger.log('The ' + this.roleName(id) + ' was not found');
    this.deviceState.setScaleSearch({ id, state: 'not-found' });
    return 'not-found';
  }

  /** "scale for filter" and the like, for the log; the role tells two scales apart. */
  private roleName(id: string): string {
    const settings = this.uiStettingsStorage.getSettings();
    const role = settings ? roleOfSetup(readSetups(settings), id) : undefined;
    return role ? 'scale for ' + role : 'scale';
  }

  private async searchScale(
    id: string,
    stale: () => boolean,
  ): Promise<boolean> {
    for (let attempt = 0; attempt < SCALE_SEARCH_TRIES; attempt++) {
      await this.directSearches;
      if (stale() || !(await this.bluetoothOn())) {
        return false;
      }
      if (stale()) {
        return false;
      }
      const result = await this.scanForScale(id);
      if (result !== 'displaced') {
        return result === 'found';
      }
      this.logger.log('Scale search displaced, searching again');
    }
    return false;
  }

  /** iOS reports Bluetooth only after a while; Android at once. */
  private async bluetoothOn(): Promise<boolean> {
    if (await this.isBleEnabled()) {
      return true;
    }
    return (
      Capacitor.getPlatform() === 'ios' &&
      (await this.enableIOSBluetooth()) === true
    );
  }

  private scanForScale(id: string): Promise<ScaleScan> {
    return new Promise<ScaleScan>((resolve) => {
      let done = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const finish = (result: ScaleScan) => {
        if (!done) {
          done = true;
          this.endScaleSearch = undefined;
          resolve(result);
        }
      };
      this.endScaleSearch = () => {
        if (timer !== undefined) {
          this.releaseScan(timer);
        }
        finish('stale');
      };
      try {
        timer = this.scanAllBluetoothDevicesAndPassBack(
          (device: { id?: string }, stopOwnScan) => {
            if (device?.id && sameDeviceId(device.id, id)) {
              stopOwnScan();
              finish('found');
            }
          },
          () => finish('ended'),
          SCALE_SEARCH_MS,
          () => finish('displaced'),
        );
      } catch (ex) {
        this.logger.error('Scale search could not start: ' + messageOf(ex));
        if (timer !== undefined) {
          this.releaseScan(timer);
        }
        finish('ended');
      }
    });
  }

  /** The direct searches run one after another with a scale search; see connectScale. */
  private trackDirectSearch<T>(search: Promise<T>): Promise<T> {
    this.directSearches = Promise.allSettled([this.directSearches, search]);
    return search;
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

  public findDeviceWithDirectIds(
    _ids: readonly string[],
    _timeout: number = 60000,
  ): Promise<boolean> {
    return this.trackDirectSearch(this.searchDirectIds(_ids, _timeout));
  }

  private searchDirectIds(
    _ids: readonly string[],
    _timeout: number,
  ): Promise<boolean> {
    return new Promise((resolve) => {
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
  public findDeviceWithDirectId(
    _id,
    _timeout: number = 15000,
  ): Promise<boolean> {
    return this.trackDirectSearch(this.searchDirectId(_id, _timeout));
  }

  /** Untracked: the reconnecting of the scale uses it, which a switch displaces. */
  private searchDirectId(_id, _timeout: number): Promise<boolean> {
    return new Promise((resolve) => {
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
        // Another scale in the slot stays: only the own one is dropped. It ends
        // its notifications while still connected; afterwards that only fails.
        if (!this.isOtherThanCurrent(this.scale, deviceId)) {
          this.scale?.disconnectTriggered();
        }
        await ble.withPromises.disconnect(deviceId);
        if (!this.isOtherThanCurrent(this.scale, deviceId)) {
          this.scale = null;
        }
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
        this.useScale(deviceId, true);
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
    _wasConnected: boolean = false,
  ) {
    const generation = this.scaleGeneration;
    // The reconnecting goes on only for the wanted scale and until another switch.
    const wanted = () =>
      generation === this.scaleGeneration &&
      sameDeviceId(this.scaleTarget(), deviceId);
    if (_scanForDevices) {
      this.logger.log('AutoConnectScale - Scan for device');
      // iOS needs to know the scale, before auto connect can be done
      await this.findDeviceWithDirectId(deviceId, _timeout);
    }

    this.logger.log(
      'AutoConnectScale - We can start to connect to the type ' + deviceType,
    );
    try {
      this.scaleConnecting.add(deviceId);
      ble.connect(
        deviceId,
        (data: PeripheralData) => {
          this.scaleConnecting.delete(deviceId);
          if (this.isLeftDevice(this.scaleTarget(), deviceId)) {
            this.ignoreLeftConnect(deviceId);
            return;
          }
          this.logger.log(
            'AutoConnectScale - ' + this.roleName(deviceId) + ' connected.',
          );
          _wasConnected = true;
          this.uiAnalytics.trackEvent(
            BLUETOOTH_TRACKING.TITLE,
            BLUETOOTH_TRACKING.ACTIONS.SCALE_USED,
            deviceType,
          );
          this.connectCallback(deviceType, data, deviceId);
          successCallback();

          try {
            const settings = this.uiStettingsStorage.getSettings();
            if (settings.bluetooth_devices_show_connection_messages === true) {
              // Said in the words of the scale row and the scale page: the
              // announcer drops the repeat, so a screen reader hears it once.
              this.uiToast.showInfoToast(
                this.translate.instant('SCALE.CONNECTED_SUCCESSFULLY') +
                  ' - ' +
                  this.getScale().device_name +
                  ' / ' +
                  this.getScale().device_id,
                false,
                `${scaleTitle(settings, deviceId)}, ${this.translate.instant(
                  'BLUETOOTH_DEVICE_CHOOSER.STATUS.CONNECTED',
                )}`,
              );
            }
          } catch (ex) {}
        },
        async () => {
          this.scaleConnecting.delete(deviceId);
          const settings = this.uiStettingsStorage.getSettings();
          if (
            this.uiHelper.isActualAppStateActive() === false &&
            setupValues(settings, deviceId).stayConnected === false
          ) {
            //The app is actually not active, so we ignore the whole disconnect call, because we will connect again when we go active.
            return;
          }
          if (this.isOtherThanCurrent(this.scale, deviceId)) {
            this.ignoreOtherDisconnect();
            errorCallback();
            return;
          }
          this.logger.log(
            'AutoConnectScale - ' + this.roleName(deviceId) + ' disconnected.',
          );
          if (_wasConnected === true && this.scaleTarget()) {
            if (settings.bluetooth_devices_show_connection_messages === true) {
              this.uiToast.showInfoToast('SCALE.DISCONNECTED_UNPLANNED');
            }
            _wasConnected = false;
          }

          this.disconnectCallback();
          errorCallback();

          if (!wanted()) {
            return;
          }
          if (Capacitor.getPlatform() === 'android') {
            await this.searchDirectId(deviceId, 6000);
            // Give it a short delay before reconnect
            await sleep(500);
          } else if (Capacitor.getPlatform() === 'ios') {
            if (deviceType === ScaleType.LUNAR) {
              await this.enableIOSBluetooth();
              await this.searchDirectId(deviceId, 6000);
              // Give it a short delay before reconnect
              await sleep(500);
            }
          }

          await sleep(2000);

          // As long as this scale is wanted and no switch came in between, try to reconnect.
          if (wanted()) {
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
    } catch (ex) {
      this.scaleConnecting.delete(deviceId);
      this.connectFailed('AutoConnectScale', ex, errorCallback);
    }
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

  private connectCallback(
    deviceType: ScaleType,
    data: PeripheralData,
    deviceId: string,
  ) {
    // wait for full data
    if (!this.scale || 'characteristics' in data) {
      this.scale = makeDevice(deviceType, data);
      this.logger.log('Connected successfully');
      const search = this.deviceState.scaleSearch();
      if (search && sameDeviceId(search.id, deviceId)) {
        this.deviceState.setScaleSearch({ id: search.id, state: 'connected' });
      }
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
}
