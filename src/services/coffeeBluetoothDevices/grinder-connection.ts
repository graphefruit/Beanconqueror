import {
  effect,
  inject,
  Injector,
  Service,
  signal,
  untracked,
} from '@angular/core';

import { Capacitor } from '@capacitor/core';

import {
  BluetoothTypes,
  deviceTypeOf,
  makeGrinderDevice,
} from '../../classes/devices';
import { LimitedPeripheralData } from '../../classes/devices/ble.types';
import { Logger } from '../../classes/devices/common/logger';
import { GrinderDevice } from '../../classes/devices/grinderBluetoothDevice';
import { withinTime } from '../../classes/withinTime';
import BLUETOOTH_TRACKING from '../../data/tracking/bluetoothTracking';
import { IConnectedMillDevice } from '../../interfaces/mill/iConnectedMillDevice';
import { isArchived } from '../../stores/core/archive-rules';
import {
  blockedSearch,
  DeviceState,
  problemOf,
  ScaleSearch,
} from '../../stores/devices/device-state';
import {
  FoundGrinder,
  isGrinderOf,
  linkedGrinder,
  storedGrinder,
} from '../../stores/mills/grinder-link-rules';
import { MillStore } from '../../stores/mills/mill.store';
import { messageOf } from '../ports/port-result';
import { UIAlert } from '../uiAlert';
import { UIAnalytics } from '../uiAnalytics';
import {
  ANDROID_SCAN_SETTLE_MS,
  CoffeeBluetoothDevicesService,
  ScaleConnection,
} from './coffee-bluetooth-devices.service';
import { searchProblem } from './search-problem';
import { endOf, pauseUnlessEnded } from './until-ended';

declare const ble: {
  connect(
    deviceId: string,
    connected: () => void,
    lost: (reason: unknown) => void,
  ): void;
  withPromises: { disconnect(deviceId: string): Promise<void> };
};

const SEARCH_MS = 6_000;
const DISCONNECT_MS = 5_000;
/** From the moment it was seen; `ble.connect` waits without end on iOS. */
const CONNECT_MS = 30_000;
/** A grinder that was lost is looked for this often, then it is left alone. */
const TRIES_AFTER_LOSS = 3;
const TRY_EVERY_MS = 10_000;

/**
 * What somebody needs the grinder for. A brew before its start has it connected
 * without being asked. While a brew is `running`, the grinder stays connected, but
 * nothing looks for it. An open `page` about its connection connects nothing, but
 * keeps it in the background.
 */
export type GrinderUse = 'before' | 'running' | 'page';

interface Target {
  readonly mill: string;
  readonly device: IConnectedMillDevice;
}

/** One search for a grinder, and the connection that it led to. */
interface Attempt {
  readonly target: Target;
  /** Aborted once nobody wants it any more; what comes after that changes nothing. */
  readonly ended: AbortController;
  isSearching: boolean;
  /**
   * The user has asked for it, so he is told what keeps it from being searched, until it
   * was found or not. What the app looks for by itself after that he has not asked for.
   */
  isAsked: boolean;
  result: Promise<ScaleConnection>;
}

function isSameDevice(one: Target, other: Target): boolean {
  return (
    one.mill === other.mill &&
    one.device.bluetoothId === other.device.bluetoothId
  );
}

/** By its id or its name, as an iPhone knows it by an id of its own. */
function isTheOne(target: Target, device: GrinderDevice): boolean {
  return isGrinderOf(
    { connectedMillDevice: target.device },
    { id: device.device_id, name: device.device_name },
  );
}

/**
 * The connection to the Bluetooth grinder of a mill, one at a time. It is made
 * when something needs the grinder and never at the start of the app, its
 * search stays behind every other one, and no message pops up: how it stands is in
 * `DeviceState`. Nothing is stored here, least of all the other id by which
 * another iPhone knows the grinder, or two phones would take it from each other.
 */
@Service()
export class GrinderConnection {
  private readonly bluetooth = inject(CoffeeBluetoothDevicesService);
  private readonly state = inject(DeviceState);
  private readonly analytics = inject(UIAnalytics);
  private readonly alert = inject(UIAlert);
  private readonly injector = inject(Injector);
  private readonly logger = new Logger('Grinder connection');

  /** The last one that came is the one that counts. */
  private readonly users = new Map<
    object,
    { readonly mill: string; readonly use: GrinderUse }
  >();
  private readonly target = signal<Target | undefined>(undefined);
  private attempt: Attempt | undefined;
  /** Ids of grinders the user has disconnected: only he connects them again. */
  private readonly resting = new Set<string>();
  /** Those the plugin connects or has connected. */
  private readonly linked = new Set<GrinderDevice>();
  /** One is left after the other, and none is looked for before that is over. */
  private leaving: Promise<unknown> = Promise.resolve();
  private isInBackground = false;

  public constructor() {
    this.leaveWhenMillGoes();
    effect(() => {
      const device = this.state.grinder();
      if (device?.isStuck()) {
        untracked(() => this.renew(device));
      }
    });
  }

  /**
   * `user` needs the grinder of `mill` from now on, until release() or the next
   * call; '' where the brew needs none. Another grinder is left then.
   */
  public hold(user: object, mill: string, use: GrinderUse): void {
    const before = this.users.get(user);
    if (before?.mill === mill && before.use === use) {
      return;
    }
    this.users.delete(user);
    this.users.set(user, { mill, use });
    if (use === 'running') {
      this.stopSearching();
    }
    if (use === 'page') {
      return;
    }
    const target = this.target();
    if (
      target &&
      target.mill !== mill &&
      (mill || before?.mill === target.mill)
    ) {
      void this.letGo();
    }
    if (use === 'before') {
      this.connectUnasked(mill);
    }
  }

  /** A brew that closes lets go of the grinder, also where the user had connected it. */
  public release(user: object): void {
    const { use } = this.users.get(user) ?? {};
    this.users.delete(user);
    if (!use || use === 'page') {
      return;
    }
    const brew = [...this.users.values()].filter((one) => one.use !== 'page');
    const { mill, use: next } = brew[brew.length - 1] ?? {};
    if (!mill || mill !== this.target()?.mill) {
      void this.letGo();
    }
    if (mill && next === 'before') {
      this.connectUnasked(mill);
    }
  }

  /** The user asks for the grinder of `mill`; how it goes is in `grinderSearch`. */
  public connect(mill: string): Promise<ScaleConnection> {
    const target = this.targetOf(mill);
    if (!target) {
      return Promise.resolve('not-found');
    }
    this.resting.delete(target.device.bluetoothId);
    return this.look(target, { isAsked: true });
  }

  /**
   * Connects a grinder that the user has picked from a search for `mill`, without
   * another search. It need not be stored at the mill yet.
   */
  public async connectFound(
    mill: string,
    found: FoundGrinder,
  ): Promise<ScaleConnection> {
    const device = makeGrinderDevice(found.type, {
      id: found.bluetoothId,
      name: found.bluetoothName,
      advertising: {},
      rssi: 0,
      characteristics: [],
    });
    if (!device) {
      return 'not-found';
    }
    this.resting.delete(found.bluetoothId);
    const result = await this.look(
      { mill, device: linkedGrinder(found, undefined) },
      { seen: device, isAsked: true },
    );
    if (result === 'connected') {
      this.track(BLUETOOTH_TRACKING.ACTIONS.GRINDER_CONNECTED, found.type);
    }
    return result;
  }

  /**
   * The user disconnects it. It stays with its mill and rests until he connects
   * it again. Resolves false, and tells him, where that failed: it is still
   * connected then.
   */
  public async disconnect(): Promise<boolean> {
    const target = this.target();
    if (target) {
      this.resting.add(target.device.bluetoothId);
    }
    if (await this.letGo()) {
      return true;
    }
    if (target) {
      this.resting.delete(target.device.bluetoothId);
      if (!this.target()) {
        this.target.set(target);
      }
    }
    await this.alert.showMessage(
      'BLUETOOTH_DISCONNECT_FAILED',
      undefined,
      undefined,
      true,
    );
    return false;
  }

  /** Leaves the grinder of `mill`, if it is the one connected or looked for. */
  public leaveMill(mill: string): void {
    if (this.target()?.mill === mill) {
      void this.letGo();
    }
  }

  /** The app goes into the background. */
  public pause(): void {
    this.isInBackground = true;
    const target = this.target();
    const needed = target && this.isNeeded(target) ? target : undefined;
    if (needed && this.state.grinder()) {
      const { device } = this.targetOf(needed.mill) ?? needed;
      if (device.stayConnected) {
        return;
      }
    }
    void this.letGo();
    // resume() goes on with it.
    this.target.set(needed);
  }

  /** The app is back. */
  public resume(): void {
    this.isInBackground = false;
    const target = this.target();
    if (target && this.isNeeded(target)) {
      void this.look(target, { isAsked: this.attempt?.isAsked });
    }
  }

  private connectUnasked(mill: string): void {
    const target = this.targetOf(mill);
    if (target && !this.resting.has(target.device.bluetoothId)) {
      void this.look(target);
    }
  }

  /** Undefined where the mill is archived or has no such device. */
  private targetOf(mill: string): Target | undefined {
    const stored = this.mills()
      .entries()
      .find((one) => one.config.uuid === mill);
    const device = stored && storedGrinder(stored);
    return device && !isArchived(stored) ? { mill, device } : undefined;
  }

  /** Late, as the store reads all mills when it is made, which the start does not wait for. */
  private mills(): MillStore {
    return this.injector.get(MillStore);
  }

  private isNeeded({ mill }: Target): boolean {
    const users = [...this.users.values()];
    return (
      users.some((one) => one.mill === mill) &&
      !users.some((one) => one.use === 'running')
    );
  }

  /** One that is looked for already is not looked for twice. */
  private look(
    target: Target,
    {
      tries = 1,
      seen,
      isAsked = false,
    }: { tries?: number; seen?: GrinderDevice; isAsked?: boolean } = {},
  ): Promise<ScaleConnection> {
    const running = this.attempt;
    if (running?.isSearching && !running.ended.signal.aborted) {
      if (isSameDevice(running.target, target)) {
        running.isAsked ||= isAsked;
        return running.result;
      }
      running.ended.abort();
    }
    this.target.set(target);
    const attempt: Attempt = {
      target,
      ended: new AbortController(),
      isSearching: true,
      isAsked,
      result: Promise.resolve('stale'),
    };
    this.attempt = attempt;
    this.showSearch(attempt, {
      id: target.device.bluetoothId,
      state: 'searching',
    });
    attempt.result = this.search(attempt, tries, seen)
      .catch((error: unknown): ScaleSearch => {
        this.logger.error('The search failed: ' + messageOf(error));
        return { id: target.device.bluetoothId, state: 'not-found' };
      })
      .then((search) => {
        attempt.isSearching = false;
        if (attempt.ended.signal.aborted) {
          return 'stale';
        }
        this.showSearch(attempt, search);
        attempt.isAsked &&= search !== undefined && !!problemOf(search);
        return search?.state === 'connected' ? 'connected' : 'not-found';
      });
    return attempt.result;
  }

  private showSearch(
    { ended }: Attempt,
    search: ScaleSearch | undefined,
  ): void {
    if (!ended.signal.aborted) {
      this.state.setGrinderSearch(search);
    }
  }

  /** How it ended, as `grinderSearch` shows it; undefined for not at all. */
  private async search(
    attempt: Attempt,
    tries: number,
    seen: GrinderDevice | undefined,
  ): Promise<ScaleSearch | undefined> {
    const { target } = attempt;
    const ended = attempt.ended.signal;
    const id = target.device.bluetoothId;
    await this.leaving;
    const current = this.state.grinder();
    if (ended.aborted || (current && isTheOne(target, current))) {
      return { id, state: 'connected' };
    }
    if (current && !(await this.leave(current))) {
      return { id, state: 'not-found' };
    }
    const problem = ended.aborted
      ? undefined
      : await searchProblem(this.bluetooth);
    if (problem) {
      return attempt.isAsked ? blockedSearch(id, problem) : undefined;
    }
    const isConnected = await this.findAndLink(target, tries, seen, ended);
    return { id, state: isConnected ? 'connected' : 'not-found' };
  }

  private async findAndLink(
    target: Target,
    tries: number,
    seen: GrinderDevice | undefined,
    ended: AbortSignal,
  ): Promise<boolean> {
    for (let left = tries; left > 0 && !ended.aborted; left--) {
      const begun = Date.now();
      const device =
        seen ??
        (await this.bluetooth.searchBehindOthers(
          (advertised) => this.grinderOf(target, advertised),
          SEARCH_MS,
          ended,
        ));
      if (
        device &&
        !ended.aborted &&
        (await this.link(device, target, ended))
      ) {
        return true;
      }
      if (left > 1) {
        await pauseUnlessEnded(begun + TRY_EVERY_MS - Date.now(), ended);
      }
    }
    return false;
  }

  /** The driver for what was seen, if it is the grinder looked for. */
  private grinderOf(
    target: Target,
    advertised: LimitedPeripheralData,
  ): GrinderDevice | undefined {
    const { type, bluetoothId } = target.device;
    if (
      advertised.id.toLowerCase() !== bluetoothId.toLowerCase() &&
      deviceTypeOf(BluetoothTypes.GRINDER, advertised) !== type
    ) {
      return undefined;
    }
    const device = makeGrinderDevice(type, {
      ...advertised,
      characteristics: [],
    });
    return device && isTheOne(target, device) ? device : undefined;
  }

  /** Whether it is connected and has told its values; if not, it is left again. */
  private async link(
    device: GrinderDevice,
    target: Target,
    ended: AbortSignal,
  ): Promise<boolean> {
    const isStarted = await withinTime(
      Promise.race([
        this.connectNatively(device, ended).then(
          () => !ended.aborted && device.start(),
        ),
        endOf(ended).then(() => false),
      ]),
      CONNECT_MS,
      'No answer',
    ).catch((error: unknown) => {
      this.logger.error('The grinder did not connect: ' + messageOf(error));
      return false;
    });
    if (isStarted && !ended.aborted && this.linked.has(device)) {
      this.logger.log('The grinder is connected');
      this.state.setGrinder(device);
      this.track(BLUETOOTH_TRACKING.ACTIONS.GRINDER_USED, target.device.type);
      return true;
    }
    await this.leave(device);
    return false;
  }

  private async connectNatively(
    device: GrinderDevice,
    ended: AbortSignal,
  ): Promise<void> {
    if (Capacitor.getPlatform() === 'android') {
      await pauseUnlessEnded(ANDROID_SCAN_SETTLE_MS, ended);
    }
    if (ended.aborted) {
      throw new Error('Given up');
    }
    this.linked.add(device);
    await new Promise<void>((resolve, reject) =>
      ble.connect(
        device.device_id,
        () => {
          if (this.linked.has(device)) {
            resolve();
          } else {
            this.leaveLate(device);
          }
        },
        () => {
          reject(new Error('The connection ended'));
          this.lose(device);
        },
      ),
    );
  }

  /** It answers only after it was given up. Connected anew meanwhile, it stays. */
  private leaveLate({ device_id: id }: GrinderDevice): void {
    if (![...this.linked].some((one) => one.device_id === id)) {
      ble.withPromises
        .disconnect(id)
        .catch((error: unknown) => this.logLeaving(error));
    }
  }

  private lose(device: GrinderDevice): void {
    this.linked.delete(device);
    // Its listening has to be over before the same grinder is connected again.
    this.leaving = this.leaving.then(() => device.stop());
    if (this.state.grinder() !== device) {
      return;
    }
    this.logger.log('The grinder was lost');
    this.state.setGrinder(null);
    this.lookAgain();
  }

  /** After a loss, where somebody still needs it; else it just is away. */
  private lookAgain(): void {
    const { target, ended } = this.attempt ?? {};
    if (
      target &&
      !ended.signal.aborted &&
      !this.isInBackground &&
      this.isNeeded(target)
    ) {
      void this.look(target, { tries: TRIES_AFTER_LOSS });
    }
  }

  /** It does not answer any more; only a new connection helps. */
  private renew(device: GrinderDevice): void {
    void this.leave(device).then((isLeft) => {
      if (isLeft) {
        this.lookAgain();
      }
    });
  }

  private stopSearching(): void {
    if (this.attempt?.isSearching) {
      this.attempt.ended.abort();
      this.state.setGrinderSearch(undefined);
    }
  }

  /** Ends the search or the connection. False where the grinder stays connected. */
  private letGo(): Promise<boolean> {
    this.attempt?.ended.abort();
    this.state.setGrinderSearch(undefined);
    this.target.set(undefined);
    const device = this.state.grinder();
    return device ? this.leave(device) : Promise.resolve(true);
  }

  private leave(device: GrinderDevice): Promise<boolean> {
    const left = this.leaving.then(() => this.disconnectNatively(device));
    this.leaving = left;
    return left;
  }

  private async disconnectNatively(device: GrinderDevice): Promise<boolean> {
    await device.stop();
    if (this.linked.has(device)) {
      try {
        await withinTime(
          ble.withPromises.disconnect(device.device_id),
          DISCONNECT_MS,
          'No answer',
        );
      } catch (error) {
        this.logLeaving(error);
        // Still connected, it has to be heard again.
        void device.start();
        return false;
      }
      this.linked.delete(device);
    }
    if (this.state.grinder() === device) {
      this.state.setGrinder(null);
    }
    return true;
  }

  private logLeaving(error: unknown): void {
    this.logger.error('Disconnecting failed: ' + messageOf(error));
  }

  /** An archived or deleted mill, or one without this device, needs no connection. */
  private leaveWhenMillGoes(): void {
    /** One the user has just picked is stored at its mill only later. */
    let stored: Target | undefined;
    effect(() => {
      const target = this.target();
      if (!target) {
        return;
      }
      const mill = untracked(() => this.mills())
        .entries()
        .find((one) => one.config.uuid === target.mill);
      const { bluetoothId: id, bluetoothName: name } = target.device;
      const isThere = mill !== undefined && !isArchived(mill);
      if (isThere && isGrinderOf(mill, { id, name })) {
        stored = target;
      } else if (!isThere || stored === target) {
        untracked(() => void this.letGo());
      }
    });
  }

  private track(action: string, type: string): void {
    this.analytics.trackEvent(BLUETOOTH_TRACKING.TITLE, action, type);
  }
}
