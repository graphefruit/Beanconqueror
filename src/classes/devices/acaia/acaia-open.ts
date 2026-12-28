import { Capacitor } from '@capacitor/core';

import { isAcaiaOpenMode } from '../../../stores/settings/acaia-mode-rules';
import { Characteristic, PeripheralData } from '../ble.types';
import { Logger } from '../common/logger';
import { sleep, to128bitUUID } from '../common/util';
import { EventType } from './acaia';
import {
  FE40_NOTIFY_CHARACTERISTIC_UUID,
  FE40_WRITE_CHARACTERISTIC_UUID,
  PYXIS_RX_CHARACTERISTIC_UUID,
  PYXIS_TX_CHARACTERISTIC_UUID,
  SCALE_CHARACTERISTIC_UUID,
} from './constants';
import {
  AcaiaFrame,
  AcaiaTraits,
  acaiaTraits,
  AcaiaUnit,
  EVENT_MESSAGE,
  EventItem,
  FrameAssembler,
  heartbeatCommand,
  identifyCommand,
  isAlwaysOpenAcaia,
  notificationRequestCommand,
  parseEvent,
  parseStatus,
  STATUS_MESSAGE,
  statusRequestCommand,
  tareCommand,
  TimerAction,
  timerCommand,
  toGrams,
} from './protocol';

/** The calls of the Bluetooth plugin this scale uses. */
interface BlePlugin {
  requestMtu(
    id: string,
    mtu: number,
    success: () => void,
    failure: (error: unknown) => void,
  ): void;
  startNotification(
    id: string,
    service: string,
    characteristic: string,
    success: (value: ArrayBuffer) => void,
    failure: (error: unknown) => void,
  ): void;
  writeWithoutResponse(
    id: string,
    service: string,
    characteristic: string,
    value: ArrayBuffer,
    success: () => void,
    failure: (error: unknown) => void,
  ): void;
}

const ble = () => (window as unknown as { ble: BlePlugin }).ble;

interface Channel {
  service: string;
  notify: string;
  write: string;
}

/** Section 2.2, in the order of the table: notify and write characteristic of each service. */
const CHANNELS: readonly (readonly [string, string])[] = [
  [SCALE_CHARACTERISTIC_UUID, SCALE_CHARACTERISTIC_UUID],
  [PYXIS_RX_CHARACTERISTIC_UUID, PYXIS_TX_CHARACTERISTIC_UUID],
  [FE40_NOTIFY_CHARACTERISTIC_UUID, FE40_WRITE_CHARACTERISTIC_UUID],
];

const MTU = 247;
// An answer that never comes must not keep the connection from starting.
const MTU_ANSWER_MS = 2000;
// Without it the weight sometimes never arrived (#753); the reason is unknown.
const SUBSCRIBE_DELAY_MS = 150;
const HEARTBEAT_MS = 2000;
const NOTIFICATION_REQUEST_DELAY_MS = 150;
const SILENCE_MS = 1000;
// Section 4: without a valid frame for 5 s the connection is lost.
const LOST_AFTER_SILENT_CHECKS = 5;
// Section 6.7: Cinco and Pyxis send wrong decimals, only the unit of the status tells them. Their
// weight waits for it this long, or ounces would be read as grams.
const UNIT_WAIT_MS = 3000;
const UNIT_REQUEST_MS = 500;
// The new Pyxis showed no battery from what it sends unasked; the status answer carries it.
const STATUS_REQUEST_MS = 20000;
const TIMER_SPACING_MS = 250;
const TIMER_ECHO_MS = 1000;
const SAME_PRESS_MS = 500;
const WRITE_TIMEOUT_MS = 2000;
const WRITE_RETRY_DELAY_MS = 25;
const MAX_WRITE_RETRIES = 10;

/**
 * Android's BLE plugin rejects writes while the GATT stack is busy (status 201 on
 * Android 13+, or plain "Write failed" before Android 13), especially while another
 * Bluetooth device shares the radio.
 */
function isBusyWriteError(error: unknown): boolean {
  return (
    typeof error === 'string' &&
    (error === 'Write failed' || error.includes('status code 201'))
  );
}

// Functions, not constants: acaia.ts is still loading when this module starts (import cycle).
function keyEvent(key: number): EventType | undefined {
  switch (key) {
    case 8:
      return EventType.TIMER_START;
    case 10:
      return EventType.TIMER_STOP;
    case 9:
      return EventType.TIMER_RESET;
  }
  return undefined;
}

function timerMessageEvent(action: number): EventType | undefined {
  switch (action as TimerAction) {
    case TimerAction.START:
      return EventType.TIMER_START;
    case TimerAction.STOP:
      return EventType.TIMER_STOP;
    case TimerAction.RESET:
      return EventType.TIMER_RESET;
  }
  return undefined;
}

function sameUuid(a: string, b: string): boolean {
  try {
    return to128bitUUID(a) === to128bitUUID(b);
  } catch {
    return false;
  }
}

/** The first channel of section 2.2 the scale offers, with the UUIDs as the plugin reported them. */
export function findChannel(
  characteristics: readonly Characteristic[] = [],
): Channel | null {
  for (const [notifyUuid, writeUuid] of CHANNELS) {
    const notify = characteristics.find((c) =>
      sameUuid(c.characteristic, notifyUuid),
    );
    const write = characteristics.find(
      (c) =>
        sameUuid(c.characteristic, writeUuid) &&
        sameUuid(c.service, notify?.service ?? ''),
    );
    if (notify && write) {
      return {
        service: notify.service.toLowerCase(),
        notify: notify.characteristic.toLowerCase(),
        write: write.characteristic.toLowerCase(),
      };
    }
  }
  return null;
}

/**
 * The name that identifies the model: on iOS the advertised local name can differ from the
 * name (a Pyxis once reported CINCO as its name), so the local name comes first.
 */
export function acaiaScaleName(
  device: Partial<Pick<PeripheralData, 'name' | 'advertising'>>,
): string {
  const advertising = device.advertising;
  const names = [
    advertising && !(advertising instanceof ArrayBuffer)
      ? advertising.kCBAdvDataLocalName
      : undefined,
    device.name,
  ].filter((name): name is string => typeof name === 'string');
  return (
    names.find((name) => acaiaTraits(name).model !== null) ?? names[0] ?? ''
  );
}

/**
 * The traits for the open protocol, or null when the scale keeps the legacy path: open are
 * always the scales of isAlwaysOpenAcaia and any scale that offers only the FE40 service (which
 * the legacy path cannot open), and every Acaia scale when the open protocol mode is selected.
 */
export function acaiaOpenTraits(
  device: Pick<PeripheralData, 'name' | 'advertising' | 'characteristics'>,
  mode?: string,
): AcaiaTraits | null {
  const name = acaiaScaleName(device);
  const channel = findChannel(device.characteristics);
  const onlyFe40 =
    channel !== null &&
    sameUuid(channel.notify, FE40_NOTIFY_CHARACTERISTIC_UUID);
  return isAcaiaOpenMode(mode) || isAlwaysOpenAcaia(name) || onlyFe40
    ? acaiaTraits(name)
    : null;
}

type ScaleCallback = (eventType: EventType, data?: number) => void;

/** An Acaia scale on the Acaia Open Protocol 1.0; section numbers refer to that document. */
export class AcaiaOpenScale {
  private readonly logger = new Logger('ACAIA open');
  private readonly deviceId: string;
  private readonly channel: Channel;
  private readonly traits: AcaiaTraits;
  private readonly assembler = new FrameAssembler();
  private readonly timeouts = new Set<ReturnType<typeof setTimeout>>();

  private callback: ScaleCallback = () => undefined;
  private connected = false;
  /** Grows with every connect and disconnect; queued writes and timeouts of an older one drop. */
  private session = 0;
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private queue: Promise<void> = Promise.resolve();
  private timerCounter = 0;
  private lastTimerWriteAt = -Infinity;
  private firstFrameAt: number | null = null;
  private lastFrameAt = -Infinity;
  private lastIdentifyAt = -Infinity;
  private silentChecks = 0;
  private lastTimerEvent = { type: EventType.WEIGHT, at: -Infinity };
  private statusUnit: AcaiaUnit | null = null;
  private battery: number | null = null;
  private readonly loggedShapes = new Set<string>();
  private timerRunning = false;
  private timerPaused = false;

  constructor(
    deviceId: string,
    characteristics: Characteristic[],
    traits: AcaiaTraits,
  ) {
    const channel = findChannel(characteristics);
    if (!channel) {
      throw new Error(
        'Cannot find weight service and characteristics on the scale',
      );
    }
    this.deviceId = deviceId;
    this.channel = channel;
    this.traits = traits;
    this.logger.log(
      'Channel',
      channel,
      traits,
      characteristics.map((c) => [c.characteristic, c.properties]),
    );
  }

  public async connect(callback: ScaleCallback): Promise<void> {
    if (this.connected) {
      return;
    }
    this.callback = callback;
    this.connected = true;
    const session = ++this.session;
    this.timerCounter = 0;

    if (Capacitor.getPlatform() === 'android') {
      await this.requestMtu();
    }
    if (!this.isCurrent(session)) {
      return;
    }
    try {
      ble().startNotification(
        this.deviceId,
        this.channel.service,
        this.channel.notify,
        (value) => this.onNotification(value),
        (error) => this.onUnsubscribed(error),
      );
    } catch (error) {
      this.onUnsubscribed(error);
      return;
    }
    await sleep(SUBSCRIBE_DELAY_MS);
    if (!this.isCurrent(session)) {
      return;
    }
    // Section 5.1: only names that begin with PROCHBT.
    if (this.traits.heartbeat) {
      this.send(heartbeatCommand());
      this.heartbeat = setInterval(
        () => this.send(heartbeatCommand()),
        HEARTBEAT_MS,
      );
    }
    this.identify();
    this.later(() => this.requestStatus(), STATUS_REQUEST_MS);
  }

  /** The plugin reported the disconnect; the notification must not be stopped any more (#266). */
  public disconnectTriggered(): void {
    this.disconnect();
  }

  public disconnect(): void {
    this.connected = false;
    this.session++;
    this.timeouts.forEach((timeout) => clearTimeout(timeout));
    this.timeouts.clear();
    if (this.heartbeat) {
      clearInterval(this.heartbeat);
      this.heartbeat = null;
    }
    this.queue = Promise.resolve();
  }

  public isConnected(): boolean {
    return this.connected;
  }

  public tare(): boolean {
    if (!this.connected) {
      return false;
    }
    this.send(tareCommand());
    return true;
  }

  public startTimer(): boolean {
    return this.sendTimer(TimerAction.START);
  }

  public stopTimer(): boolean {
    return this.sendTimer(TimerAction.STOP);
  }

  public resetTimer(): boolean {
    return this.sendTimer(TimerAction.RESET);
  }

  /**
   * No notifications will come. iOS tells this also just before it reports a disconnect, which
   * then ends the wait; without one the link is still up and counts as lost.
   */
  private onUnsubscribed(error: unknown): void {
    this.logger.error('Failed to subscribe to notifications', error);
    this.disconnect();
    const timeout = setTimeout(() => {
      this.timeouts.delete(timeout);
      this.callback(EventType.CONNECTION_LOST);
    }, LOST_AFTER_SILENT_CHECKS * SILENCE_MS);
    this.timeouts.add(timeout);
  }

  private async requestMtu(): Promise<void> {
    await new Promise<void>((resolve) => {
      setTimeout(resolve, MTU_ANSWER_MS);
      const failed = (error: unknown) => {
        this.logger.error('Failed to set the MTU', error);
        resolve();
      };
      try {
        ble().requestMtu(this.deviceId, MTU, resolve, failed);
      } catch (error) {
        failed(error);
      }
    });
  }

  /**
   * Section 4, steps 3 to 5. Disconnecting and connecting again after a lost connection stays
   * with the Bluetooth service.
   */
  private identify(): void {
    this.lastIdentifyAt = Date.now();
    this.send(identifyCommand());
    this.later(() => {
      this.send(notificationRequestCommand());
      this.send(statusRequestCommand());
    }, NOTIFICATION_REQUEST_DELAY_MS);
    this.later(() => this.checkSilence(), SILENCE_MS);
  }

  private requestStatus(): void {
    this.send(statusRequestCommand());
    this.later(() => this.requestStatus(), STATUS_REQUEST_MS);
  }

  private waitsForUnit(): boolean {
    return (
      this.traits.decimalsFromStatus &&
      this.statusUnit === null &&
      Date.now() - (this.firstFrameAt ?? Date.now()) < UNIT_WAIT_MS
    );
  }

  private requestUnit(): void {
    if (this.waitsForUnit()) {
      this.send(statusRequestCommand());
      this.later(() => this.requestUnit(), UNIT_REQUEST_MS);
    }
  }

  private checkSilence(): void {
    const silent = Date.now() - Math.max(this.lastFrameAt, this.lastIdentifyAt);
    if (silent >= SILENCE_MS) {
      // Checks are counted, not time: while the app sleeps the clock goes on without them.
      this.silentChecks++;
      if (this.silentChecks >= LOST_AFTER_SILENT_CHECKS) {
        this.logger.info('No message for 5 seconds, the connection is lost');
        this.disconnect();
        this.callback(EventType.CONNECTION_LOST);
        return;
      }
      this.logger.info('No message for a second, identifying again');
      this.identify();
    } else {
      this.later(() => this.checkSilence(), SILENCE_MS - silent);
    }
  }

  private sendTimer(action: TimerAction): boolean {
    // Section 5.5: Umbra, ACAIAS and unknown models have no timer. Onyx and Pyxis2 ignore a start
    // while stopped; the brew resumes with a bare start, so their display timer stays stopped,
    // because a reset first would clear the time the scale shows.
    if (!this.connected || !this.traits.hasTimer) {
      return false;
    }
    this.timerRunning = action === TimerAction.START;
    this.timerPaused = action === TimerAction.STOP;
    this.enqueue(() => {
      const counter = this.timerCounter;
      this.timerCounter = (counter + 1) & 0xff;
      return timerCommand(counter, action);
    }, true);
    return true;
  }

  private send(command: Uint8Array): void {
    this.enqueue(() => command, false);
  }

  /** One queue keeps the order; a timer command waits 250 ms after the previous one (5.5). */
  private enqueue(command: () => Uint8Array, isTimer: boolean): void {
    const session = this.session;
    this.queue = this.queue.then(async () => {
      if (!this.isCurrent(session)) {
        return;
      }
      if (isTimer) {
        const wait = this.lastTimerWriteAt + TIMER_SPACING_MS - Date.now();
        if (wait > 0) {
          await sleep(wait);
        }
        if (!this.isCurrent(session)) {
          return;
        }
        // Already here: the scale may answer before the write is confirmed.
        this.lastTimerWriteAt = Date.now();
      }
      if (this.isCurrent(session)) {
        await this.write(command(), session);
        if (isTimer) {
          // A write Android rejects as busy is tried again; the one that went out counts.
          this.lastTimerWriteAt = Date.now();
        }
      }
    });
  }

  private async write(command: Uint8Array, session: number): Promise<void> {
    for (let attempt = 0; attempt <= MAX_WRITE_RETRIES; attempt++) {
      if (!this.isCurrent(session)) {
        return;
      }
      const error = await this.writeOnce(command);
      if (error === null || !this.isCurrent(session)) {
        return;
      }
      if (attempt < MAX_WRITE_RETRIES && isBusyWriteError(error)) {
        if (attempt === 0) {
          this.logger.info('BLE write busy, retrying', error);
        }
        await this.delay(WRITE_RETRY_DELAY_MS);
        continue;
      }
      this.logger.error('Failed to write to the scale', error);
      return;
    }
  }

  private writeOnce(command: Uint8Array): Promise<unknown> {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (error: unknown) => {
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          this.timeouts.delete(timeout);
          resolve(error);
        }
      };
      const timeout = setTimeout(() => {
        this.timeouts.delete(timeout);
        finish('write timed out');
      }, WRITE_TIMEOUT_MS);
      this.timeouts.add(timeout);
      try {
        ble().writeWithoutResponse(
          this.deviceId,
          this.channel.service,
          this.channel.write,
          command.buffer as ArrayBuffer,
          () => finish(null),
          (error) => finish(error),
        );
      } catch (error) {
        finish(error);
      }
    });
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const timeout = setTimeout(() => {
        this.timeouts.delete(timeout);
        resolve();
      }, ms);
      this.timeouts.add(timeout);
    });
  }

  private later(action: () => void, ms: number): void {
    const session = this.session;
    const timeout = setTimeout(() => {
      this.timeouts.delete(timeout);
      if (this.isCurrent(session)) {
        action();
      }
    }, ms);
    this.timeouts.add(timeout);
  }

  private isCurrent(session: number): boolean {
    return this.connected && session === this.session;
  }

  private onNotification(value: ArrayBuffer): void {
    if (!this.connected) {
      return;
    }
    try {
      const bytes = new Uint8Array(value);
      this.logOnce(bytes);
      for (const result of this.assembler.push(bytes)) {
        if ('frame' in result) {
          this.lastFrameAt = Date.now();
          this.silentChecks = 0;
          if (this.firstFrameAt === null) {
            this.firstFrameAt = this.lastFrameAt;
            this.later(() => this.requestUnit(), UNIT_REQUEST_MS);
          }
          this.onFrame(result.frame);
        } else {
          this.logger.debug('Rejected a frame', result.error, [...bytes]);
        }
      }
    } catch (error) {
      this.logger.error('Failed to read a notification', error);
    }
  }

  private onFrame({ type, payload }: AcaiaFrame): void {
    if (type === EVENT_MESSAGE) {
      parseEvent(payload, this.traits, this.statusUnit ?? 'g').forEach((item) =>
        this.onItem(item),
      );
    } else if (type === STATUS_MESSAGE) {
      const status = parseStatus(payload, this.traits.unitOffset);
      if (status.battery !== null) {
        this.setBattery(status.battery);
      }
      this.statusUnit = status.unit ?? this.statusUnit;
    } else if (this.traits.model === 'pyxis_2') {
      this.onTimerMessage(payload[1]);
    }
  }

  /**
   * The bytes of the first message of each type, length and first item, also of types the
   * assembler skips: they tell from a user's log why a scale shows no battery.
   */
  private logOnce(value: Uint8Array): void {
    const shape = `${value[2]}/${value.length}/${value[4]}`;
    if (
      value[0] === 0xef &&
      value[1] === 0xdd &&
      !this.loggedShapes.has(shape)
    ) {
      this.loggedShapes.add(shape);
      this.logger.info('First message', [...value]);
    }
  }

  /** Timer items give no event: the buttons arrive as key items. */
  private onItem(item: EventItem): void {
    if (item.kind === 'weight') {
      if (!this.waitsForUnit()) {
        this.callback(EventType.WEIGHT, toGrams(item));
      }
    } else if (item.kind === 'battery') {
      this.setBattery(item.percent);
    } else if (item.kind === 'key') {
      this.onKey(item.key);
    }
  }

  private onKey(key: number): void {
    if (key === 0) {
      this.callback(EventType.TARE, 0);
      return;
    }
    if (!this.traits.hasTimer) {
      return;
    }
    // Lunar 2021 sends stop and reset as an unknown key (#336).
    let event = keyEvent(key);
    if (event === undefined && this.timerRunning) {
      event = EventType.TIMER_STOP;
    } else if (event === undefined && this.timerPaused) {
      event = EventType.TIMER_RESET;
    }
    if (event !== undefined) {
      this.emitTimer(event);
    }
  }

  /**
   * Section 6.8 leaves open whether Pyxis2 echoes a timer command of the app; an echo would
   * start and stop the brew in a loop, so messages right after an own command are ignored.
   */
  private onTimerMessage(action: number): void {
    if (Date.now() - this.lastTimerWriteAt < TIMER_ECHO_MS) {
      return;
    }
    const event = timerMessageEvent(action);
    if (event !== undefined) {
      this.emitTimer(event);
    }
  }

  /** A key item and a timer message can report the same press. */
  private emitTimer(type: EventType): void {
    const now = Date.now();
    if (
      type === this.lastTimerEvent.type &&
      now - this.lastTimerEvent.at < SAME_PRESS_MS
    ) {
      return;
    }
    this.lastTimerEvent = { type, at: now };
    this.timerRunning = type === EventType.TIMER_START;
    this.timerPaused = type === EventType.TIMER_STOP;
    this.callback(type);
  }

  private setBattery(percent: number): void {
    const level = Math.min(percent, 100);
    if (level !== this.battery) {
      this.logger.info('Battery', level);
      this.battery = level;
      this.callback(EventType.BATTERY, level);
    }
  }
}
