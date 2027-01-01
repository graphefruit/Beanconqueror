import { EventEmitter, inject, Service } from '@angular/core';

import { Capacitor } from '@capacitor/core';
import { TranslateService } from '@ngx-translate/core';
import { Observable, Subject } from 'rxjs';

import { BluetoothScale } from 'src/classes/devices/bluetoothDevice';
import { Logger } from 'src/classes/devices/common/logger';
import { PressureDevice } from 'src/classes/devices/pressureBluetoothDevice';
import { RefractometerDevice } from 'src/classes/devices/refractometerBluetoothDevice';
import { TemperatureDevice } from 'src/classes/devices/temperatureBluetoothDevice';
import {
  BluetoothTypes,
  deviceTypeOf,
  isSensorPair,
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
import {
  LimitedPeripheralData,
  PeripheralData,
} from '../../classes/devices/ble.types';
import { GeisingerPressure } from '../../classes/devices/geisingerPressure';
import { Move2Device } from '../../classes/preparationDevice/move2/move2Device';
import BLUETOOTH_TRACKING from '../../data/tracking/bluetoothTracking';
import { KnownDeviceKind } from '../../interfaces/settings/iKnownBluetoothDevice';
import {
  AndroidNativeCalls,
  BCAndroidNativeCalls,
  BluetoothPermissions,
} from '../../native/android-native-calls-plugin';
import { blockedSearch, DeviceState } from '../../stores/devices/device-state';
import { connectedTitle } from '../../stores/settings/known-device-rules';
import {
  readSetups,
  roleOfSetup,
  setupOf,
  setupValues,
} from '../../stores/settings/scale-role-rules';
import { messageOf } from '../ports/port-result';
import { UIAnalytics } from '../uiAnalytics';
import { UIHelper } from '../uiHelper';
import { UISettingsStorage } from '../uiSettingsStorage';
import { UIToast } from '../uiToast';
import { bluetoothOn, searchProblem } from './search-problem';
import { SensorConnections, SensorKind } from './sensor-connections';
import { pauseUnlessEnded } from './until-ended';

declare let ble: any;

/** Another caller started or stopped the one native scan, so this search gets no more devices. */
export class BluetoothScanDisplacedError extends Error {
  public constructor() {
    super('Bluetooth scan displaced by another scan');
    this.name = 'BluetoothScanDisplacedError';
  }
}

/** Why a device picked as a pressure sensor is none, or cannot be told to be one. */
type PressureProblem = 'no-pressure' | 'model-unread';

/**
 * After 'no-pressure' the device is still connected, so that a thermometer can
 * take the connection over; whoever picked it leaves it with disconnectById().
 */
export type PickedDeviceConnection =
  'connected' | 'failed' | 'timeout' | PressureProblem;

/** How connecting the scale the app wants went; 'stale' when another one was wanted meanwhile. */
export type ScaleConnection = 'connected' | 'not-found' | 'stale';

/** How long one search for the wanted scale runs. */
export const SCALE_SEARCH_MS = 10_000;
/** How long connecting the wanted scale may take; `ble.connect` waits without end on iOS. */
export const SCALE_CONNECT_MS = 30_000;
/** A search taken over by another caller is started again this often. */
const SCALE_SEARCH_TRIES = 3;
/** A search behind others is given up once it was displaced this often. */
const SEARCH_BEHIND_TRIES = 3;
/** Android holds back an app that starts many scans in a short time. */
const SEARCH_BEHIND_EVERY_MS = 10_000;
/** How often a search behind others looks whether it is its turn. */
const TURN_CHECK_MS = 250;
/** A scale that is switched off may be waited for without end. */
const SCALE_FIRST_MS = 10_000;
/** Android answers GATT 133 when connecting right after the scan stopped. */
export const ANDROID_SCAN_SETTLE_MS = 500;

/**
 * After a scale went silent it is most likely still in range: Android connects it by its id,
 * without the scan and the longer wait of the usual reconnecting, as a running brew has no weight
 * meanwhile. The pause lets Android close the old link, or it answers GATT 133.
 */
const SILENT_RECONNECT_PAUSE_MS = 400;
/** The direct connect may take this long before the usual reconnecting takes over. */
const DIRECT_CONNECT_MS = 5_000;
/** A scale that went silent on this many connections in a row without any data stays disconnected. */
const MAX_CONNECTIONS_WITHOUT_DATA = 3;

/** What one connecting of a scale hands on to the next. */
interface ScaleReconnect {
  /** Connections in a row that ended silent without any data. */
  readonly withoutData: number;
  /** Set for the direct connect: without an answer for this long it is given up. */
  readonly answerWithinMs?: number;
}

/** How one scan for a certain device ended; with the device where it was seen. */
type ScanEnd<T> = { readonly seen: T } | 'displaced' | 'ended' | 'stale';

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
  private readonly androidNativeCalls: Pick<
    BCAndroidNativeCalls,
    'checkBluetoothPermissions' | 'requestBluetoothPermissions'
  > = AndroidNativeCalls;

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
  private directSearchesRunning = 0;

  private readonly sensorConnections = new SensorConnections();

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
    const problem = stale() ? undefined : await searchProblem(this);
    if (stale()) {
      return 'stale';
    }
    if (problem) {
      this.logger.log(
        'The ' + this.roleName(id) + ' cannot be searched: ' + problem.reason,
      );
      this.deviceState.setScaleSearch(blockedSearch(id, problem));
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
      if (stale() || !(await bluetoothOn(this))) {
        return false;
      }
      if (stale()) {
        return false;
      }
      const ended = new AbortController();
      const endSearch = () => ended.abort();
      this.endScaleSearch = endSearch;
      const result = await this.scanFor(
        (device) => sameDeviceId(device.id, id) || undefined,
        SCALE_SEARCH_MS,
        ended.signal,
      );
      if (this.endScaleSearch === endSearch) {
        this.endScaleSearch = undefined;
      }
      if (result !== 'displaced') {
        return typeof result === 'object';
      }
      this.logger.log('Scale search displaced, searching again');
    }
    return false;
  }

  /** One scan until `match` makes something of a device; it displaces the running one. */
  private scanFor<T>(
    match: (device: LimitedPeripheralData) => T | undefined,
    ms: number,
    ended: AbortSignal,
  ): Promise<ScanEnd<T>> {
    return new Promise<ScanEnd<T>>((resolve) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const finish = (result: ScanEnd<T>) => {
        ended.removeEventListener('abort', stop);
        if (timer !== undefined) {
          this.releaseScan(timer);
        }
        resolve(result);
      };
      const stop = () => finish('stale');
      ended.addEventListener('abort', stop);
      try {
        timer = this.scanAllBluetoothDevicesAndPassBack(
          (device: LimitedPeripheralData | undefined, stopOwnScan) => {
            const seen = device?.id ? match(device) : undefined;
            if (seen !== undefined) {
              stopOwnScan();
              finish({ seen });
            }
          },
          () => finish('ended'),
          ms,
          () => finish('displaced'),
        );
      } catch (ex) {
        this.logger.error('The search could not start: ' + messageOf(ex));
        finish('ended');
      }
    });
  }

  /**
   * What `match` makes of the first device it knows, seen within `ms` of
   * scanning. It never gets in the way of another search: it begins when nobody
   * else searches, no search waits for it, and a new one displaces it. Then it
   * queues again, a few times.
   */
  public async searchBehindOthers<T>(
    match: (device: LimitedPeripheralData) => T | undefined,
    ms: number,
    ended: AbortSignal,
  ): Promise<T | undefined> {
    let scaleWaitLeft = SCALE_FIRST_MS;
    let begun = -Infinity;
    for (let attempt = 0; attempt < SEARCH_BEHIND_TRIES; attempt++) {
      await pauseUnlessEnded(
        begun + SEARCH_BEHIND_EVERY_MS - Date.now(),
        ended,
      );
      // Checked and begun in one go, or a search in between would be cut off.
      while (
        !ended.aborted &&
        (this.othersSearch() || this.scaleConnectsFirst(scaleWaitLeft))
      ) {
        if (!this.othersSearch()) {
          scaleWaitLeft -= TURN_CHECK_MS;
        }
        await pauseUnlessEnded(TURN_CHECK_MS, ended);
      }
      if (ended.aborted) {
        return undefined;
      }
      begun = Date.now();
      const result = await this.scanFor(match, ms, ended);
      if (result !== 'displaced') {
        return typeof result === 'object' ? result.seen : undefined;
      }
      this.logger.log('Search displaced by another one, it queues again');
    }
    return undefined;
  }

  /** Whether anyone scans, or is about to. */
  private othersSearch(): boolean {
    return (
      this.activeScan !== null ||
      this.directSearchesRunning > 0 ||
      this.deviceState.startConnectionRunning() ||
      this.deviceState.scaleSearch()?.state === 'searching'
    );
  }

  private scaleConnectsFirst(waitLeft: number): boolean {
    return this.scaleConnecting.size > 0 && waitLeft > 0;
  }

  /** The direct searches run one after another with a scale search; see connectScale. */
  private trackDirectSearch<T>(search: Promise<T>): Promise<T> {
    this.directSearches = Promise.allSettled([this.directSearches, search]);
    this.directSearchesRunning++;
    return search.finally(() => this.directSearchesRunning--);
  }

  public async hasLocationPermission(): Promise<boolean> {
    if (Capacitor.getPlatform() !== 'android') {
      return true;
    }
    return (await this.androidPermissions()).location;
  }

  public async hasBluetoothPermission(): Promise<boolean> {
    if (Capacitor.getPlatform() !== 'android') {
      return true;
    }
    return (await this.androidPermissions()).bluetooth;
  }

  /** Only asked when hasBluetoothPermission() is false, i.e. on Android 12 and later. */
  public async requestBluetoothPermissions(): Promise<boolean> {
    return (await this.androidPermissions('bluetooth')).bluetooth;
  }

  public async requestLocationPermissions(): Promise<boolean> {
    return (await this.androidPermissions('location')).location;
  }

  /** Whether Android still shows a question for the missing permission. */
  public async permissionAskable(): Promise<boolean> {
    return (await this.androidPermissions()).askable !== false;
  }

  /** Checks, or asks for one permission first; a failing plugin counts as missing permissions. */
  private async androidPermissions(
    ask?: keyof BluetoothPermissions,
  ): Promise<BluetoothPermissions> {
    try {
      return ask
        ? await this.androidNativeCalls.requestBluetoothPermissions({
            permission: ask,
          })
        : await this.androidNativeCalls.checkBluetoothPermissions();
    } catch (error) {
      this.logger.error('Could not read the Bluetooth permissions', error);
      return { location: false, bluetooth: false };
    }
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
    const observable = new Observable<any>((subscriber) => {
      const foundDevices = [];
      const connected = this.connectedAsOther(_searchingType);
      if (connected) {
        foundDevices.push(connected.id);
        subscriber.next(connected);
      }
      const scanTimeout = this.scanAllBluetoothDevicesAndPassBack(
        (scanDevice) => {
          const type =
            _searchingType === BluetoothTypes.MACHINE
              ? Move2Device.test(scanDevice) && MachineType.MOVE2
              : deviceTypeOf(_searchingType, scanDevice);
          if (type && !foundDevices.includes(scanDevice.id)) {
            foundDevices.push(scanDevice.id);
            subscriber.next({
              id: scanDevice.id,
              type,
              name: scanDevice.name || '',
            });
            this.logger.log('Supported device found ' + type);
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

  /**
   * A device in use as the other kind of sensor that is one of `kind` too, or the
   * grinder of any mill. While it is connected it need not advertise, so no scan
   * would find it.
   */
  public connectedAsOther(kind: BluetoothTypes) {
    const isGrinder = kind === BluetoothTypes.GRINDER;
    const device =
      kind === BluetoothTypes.PRESSURE
        ? this.temperatureDevice
        : kind === BluetoothTypes.TEMPERATURE
          ? this.pressureDevice
          : isGrinder
            ? this.deviceState.grinder()
            : null;
    if (!device) {
      return undefined;
    }
    const { device_id: id, device_name: name = '' } = device;
    const type = deviceTypeOf(kind, { id, name, advertising: {}, rssi: 0 });
    return type && (isGrinder || isSensorPair(type))
      ? { id, type, name }
      : undefined;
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
        if (this.sensorConnections.isShared(deviceId)) {
          // The connection may stay, for the thermometer of the same device.
          this.pressureDevice?.disconnect();
        }
        await this.sensorConnections.leave(deviceId, BluetoothTypes.PRESSURE);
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
        // Nothing else ends the reading of a polled thermometer that is let go.
        this.temperatureDevice?.disconnect();
        await this.sensorConnections.leave(
          deviceId,
          BluetoothTypes.TEMPERATURE,
        );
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
   * With its kind, a device also used as another one stays connected as that.
   */
  public async disconnectById(
    deviceId: string,
    kind?: BluetoothTypes,
  ): Promise<void> {
    try {
      if (
        kind === BluetoothTypes.PRESSURE ||
        kind === BluetoothTypes.TEMPERATURE
      ) {
        await this.sensorConnections.leave(deviceId, kind);
      } else {
        await ble.withPromises.disconnect(deviceId);
      }
    } catch (ex) {
      this.logger.log('Disconnecting by id failed: ' + messageOf(ex));
    }
  }

  /**
   * Connects a device the user picked after a scan found it. Settles on the first answer; after `_timeout` it
   * disconnects, because `ble.connect` waits without end on iOS. Aborting `_signal` ends it the same way.
   */
  public connectPickedDevice(
    _kind: KnownDeviceKind,
    _type: string,
    deviceId: string,
    _timeout: number = 30000,
    _signal?: AbortSignal,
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
        void this.disconnectById(deviceId, _kind);
      }, _timeout);
      _signal?.addEventListener('abort', () => {
        if (!settled) {
          settle('failed');
          void this.disconnectById(deviceId, _kind);
        }
      });
      const connected = () => settle('connected');
      const failed = (why?: PressureProblem) => settle(why ?? 'failed');
      this.startPicked(_kind, _type, deviceId, connected, failed);
    });
  }

  private startPicked(
    _kind: KnownDeviceKind,
    _type: string,
    deviceId: string,
    connected: () => void,
    failed: (why?: PressureProblem) => void,
  ): void {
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

  private ignoreLeftConnect(deviceId: string, kind?: SensorKind) {
    this.logger.log('Connection of a device no longer in use ignored');
    void this.disconnectById(deviceId, kind);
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

  public async autoConnectScale(
    deviceType: ScaleType,
    deviceId: string,
    _scanForDevices: boolean = false,
    successCallback: any = () => {},
    errorCallback: any = () => {},
    _timeout: number = 60000,
    _wasConnected: boolean = false,
    _reconnect: ScaleReconnect = { withoutData: 0 },
  ) {
    let withoutData = _reconnect.withoutData;
    let answerTimer: ReturnType<typeof setTimeout> | undefined;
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
    // Android tells nothing of a disconnect by the app itself, iOS may; after one it is not heard twice.
    let left = false;
    const connectAgain = (answerWithinMs?: number) => {
      // As long as this scale is wanted and no switch came in between, try to reconnect.
      if (wanted()) {
        void this.autoConnectScale(
          deviceType,
          deviceId,
          _scanForDevices && answerWithinMs === undefined,
          successCallback,
          errorCallback,
          _timeout,
          _wasConnected,
          { withoutData, answerWithinMs },
        );
      }
    };
    const onLost = async (wentSilent = false) => {
      clearTimeout(answerTimer);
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
      // The end of a connection the app left itself is planned: iOS reports
      // it only after the same scale is wanted again, in another mode.
      if (_wasConnected === true && wanted()) {
        if (settings.bluetooth_devices_show_connection_messages === true) {
          this.uiToast.showNoteToast('SCALE.DISCONNECTED_UNPLANNED');
        }
        _wasConnected = false;
      }

      this.disconnectCallback();
      errorCallback();

      if (!wanted()) {
        return;
      }
      if (withoutData >= MAX_CONNECTIONS_WITHOUT_DATA) {
        this.logger.log(
          'AutoConnectScale - ' +
            this.roleName(deviceId) +
            ' never sends data, it stays disconnected.',
        );
        return;
      }
      if (wentSilent && Capacitor.getPlatform() === 'android') {
        await sleep(SILENT_RECONNECT_PAUSE_MS);
        connectAgain(DIRECT_CONNECT_MS);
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
      connectAgain();
    };
    try {
      this.scaleConnecting.add(deviceId);
      if (_reconnect.answerWithinMs !== undefined) {
        answerTimer = setTimeout(() => {
          // Another connecting of this scale owns the link by now, or none is wanted.
          if (this.scale || !wanted()) {
            return;
          }
          left = true;
          void this.disconnectById(deviceId).then(() => onLost());
        }, _reconnect.answerWithinMs);
      }
      ble.connect(
        deviceId,
        (data: PeripheralData) => {
          clearTimeout(answerTimer);
          this.scaleConnecting.delete(deviceId);
          if (left || this.isLeftDevice(this.scaleTarget(), deviceId)) {
            this.ignoreLeftConnect(deviceId);
            return;
          }
          this.logger.log(
            'AutoConnectScale - ' + this.roleName(deviceId) + ' connected.',
          );
          try {
            this.connectCallback(deviceType, data, deviceId);
          } catch (ex) {
            this.logger.error(
              'AutoConnectScale - The connected scale cannot be used: ' +
                messageOf(ex),
            );
            left = true;
            this.disconnectCallback();
            void this.disconnectById(deviceId);
            errorCallback();
            return;
          }
          _wasConnected = true;
          const scale = this.scale;
          scale.connectionLost.subscribe(() => {
            if (left || this.scale !== scale) {
              return;
            }
            left = true;
            withoutData = scale.hasSentData ? 0 : withoutData + 1;
            this.logger.log(
              'AutoConnectScale - ' + this.roleName(deviceId) + ' went silent.',
            );
            void this.disconnectById(deviceId).then(() => onLost(true));
          });
          this.uiAnalytics.trackEvent(
            BLUETOOTH_TRACKING.TITLE,
            BLUETOOTH_TRACKING.ACTIONS.SCALE_USED,
            deviceType,
          );
          successCallback();

          try {
            const settings = this.uiStettingsStorage.getSettings();
            if (settings.bluetooth_devices_show_connection_messages === true) {
              const name = this.nameOf(
                BluetoothTypes.SCALE,
                deviceType,
                this.getScale(),
              );
              // Said in the words of the scale row and the scale page: the
              // announcer drops the repeat, so a screen reader hears it once.
              this.uiToast.showInfoToast(
                `${this.translate.instant('SCALE.CONNECTED_SUCCESSFULLY')} - ${name}`,
                false,
                `${name}, ${this.translate.instant(
                  'BLUETOOTH_DEVICE_CHOOSER.STATUS.CONNECTED',
                )}`,
              );
            }
          } catch (ex) {}
        },
        () => {
          if (!left) {
            withoutData = this.scale?.hasSentData ? 0 : withoutData;
            void onLost();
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
      this.sensorConnections.connect(
        deviceId,
        BluetoothTypes.PRESSURE,
        isSensorPair(pressureType),
        {
          connected: async (data: PeripheralData) => {
            if (
              this.isLeftDevice(
                this.uiStettingsStorage.getSettings()?.pressure_id,
                deviceId,
              )
            ) {
              this.ignoreLeftConnect(deviceId, BluetoothTypes.PRESSURE);
              return;
            }
            // The model never changes, so one that is set up is not asked again.
            if (
              pressureType === PressureType.GEISINGER &&
              !this.uiStettingsStorage.getSettings()?.pressure_id
            ) {
              const problem = await this.pressureProblem(data);
              if (
                !this.sensorConnections.isConnected(
                  deviceId,
                  BluetoothTypes.PRESSURE,
                  data,
                )
              ) {
                return;
              }
              if (problem) {
                if (problem === 'model-unread') {
                  void this.disconnectById(deviceId, BluetoothTypes.PRESSURE);
                }
                errorCallback(problem);
                return;
              }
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
              if (
                settings.bluetooth_devices_show_connection_messages === true
              ) {
                const name = this.nameOf(
                  BluetoothTypes.PRESSURE,
                  pressureType,
                  this.getPressureDevice(),
                );
                this.uiToast.showInfoToast(
                  `${this.translate.instant('PRESSURE.CONNECTED_SUCCESSFULLY')} - ${name}`,
                  false,
                );
              }
            } catch (ex) {}
          },
          lost: async () => {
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
              if (
                settings.bluetooth_devices_show_connection_messages === true
              ) {
                this.uiToast.showNoteToast('PRESSURE.DISCONNECTED_UNPLANNED');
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
        },
      );
    } catch (ex) {
      this.connectFailed('AutoConnectPressureDevice', ex, errorCallback);
    }
  }

  private async pressureProblem(
    data: PeripheralData,
  ): Promise<PressureProblem | undefined> {
    try {
      return (await GeisingerPressure.hasSensor(data))
        ? undefined
        : 'no-pressure';
    } catch (error) {
      this.logger.error('The model was not read: ' + messageOf(error));
      return 'model-unread';
    }
  }

  /** Whether a connected sensor pair, see isSensorPair(), can be used as `kind` too. */
  public async canAlsoBe(
    kind: SensorKind,
    deviceId: string,
  ): Promise<boolean | 'model-unread'> {
    if (kind === BluetoothTypes.TEMPERATURE) {
      return true;
    }
    const data = this.sensorConnections.connectedData(deviceId);
    const problem = data ? await this.pressureProblem(data) : 'no-pressure';
    return problem === 'model-unread' ? problem : !problem;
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
      this.sensorConnections.connect(
        deviceId,
        BluetoothTypes.TEMPERATURE,
        isSensorPair(temperatureType),
        {
          connected: (data: PeripheralData) => {
            if (
              this.isLeftDevice(
                this.uiStettingsStorage.getSettings()?.temperature_id,
                deviceId,
              )
            ) {
              this.ignoreLeftConnect(deviceId, BluetoothTypes.TEMPERATURE);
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
              if (
                settings.bluetooth_devices_show_connection_messages === true
              ) {
                const name = this.nameOf(
                  BluetoothTypes.TEMPERATURE,
                  temperatureType,
                  this.getTemperatureDevice(),
                );
                this.uiToast.showInfoToast(
                  `${this.translate.instant('TEMPERATURE.CONNECTED_SUCCESSFULLY')} - ${name}`,
                  false,
                );
              }
            } catch (ex) {}
          },
          lost: () => {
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
              this.uiToast.showNoteToast('TEMPERATURE.DISCONNECTED_UNPLANNED');
            }
            this.disconnectTemperatureCallback();
            errorCallback();
          },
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
            const device = this.getRefractometerDevice();
            device.setTestType(settings.refractometer_test_type);
            device.setAutoTest(settings.refractometer_auto_test);
            device.setTestNumber(settings.refractometer_test_number);

            if (settings.bluetooth_devices_show_connection_messages === true) {
              const name = this.nameOf(
                BluetoothTypes.TDS,
                refractometerType,
                device,
              );
              this.uiToast.showInfoToast(
                `${this.translate.instant('REFRACTOMETER.CONNECTED_SUCCESSFULLY')} - ${name}`,
                false,
              );
            }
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
            this.uiToast.showNoteToast('REFRACTOMETER.DISCONNECTED_UNPLANNED');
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
      void this.uiToast.showErrorToast(_deviceKey + '.DISCONNECT_FAILED');
    }
  }

  /** The name to show and to say for a device that has just connected. */
  private nameOf(
    kind: KnownDeviceKind,
    type: string,
    device: { device_id: string; device_name: string },
  ): string {
    const settings = this.uiStettingsStorage.getSettings();
    return connectedTitle(settings.known_bluetooth_devices ?? [], {
      kind,
      type,
      id: device.device_id,
      name: device.device_name,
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
      if (this.pressureDevice instanceof GeisingerPressure) {
        this.pressureDevice.stopReading();
      }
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
