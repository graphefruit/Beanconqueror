/**
 * The Acaia scale driver, built on the Acaia Open Protocol v1.0 module in `open-protocol/`:
 * every byte written comes from the module's command builders, every byte read goes
 * through its decoder. The driver owns the connection sequence, the timers and the writes.
 */
import { Capacitor } from '@capacitor/core';

import { Characteristic } from '../ble.types';
import { Logger } from '../common/logger';
import {
  CONNECTION_TIMEOUT_MS,
  FrameReader,
  HEARTBEAT_INTERVAL_MS,
  heartbeatCommand,
  IDENTIFY_RETRY_INTERVAL_MS,
  identifyCommand,
  isConnectionLost,
  ModelRules,
  NOTIFICATION_REQUEST_DELAY_MS,
  notificationRequestCommand,
  REQUESTED_MTU,
  rulesForName,
  ScaleDecoder,
  ScaleModel,
  ScaleReading,
  StatusReading,
  statusRequestCommand,
  tareCommand,
  TimerAction,
  timerCommand,
  timerCommandDelay,
  TimerCounter,
  TimerState,
  WeightReading,
  weightUnit,
  weightValue,
} from './open-protocol';
import { ButtonPress, readButtons, ScaleButton } from './scale-buttons';
import { blePlugin, findScaleLink, ScaleLink } from './scale-link';
import { Scheduler, TimerHandle } from './scheduler';

export enum EventType {
  WEIGHT,
  TIMER_START,
  TIMER_STOP,
  TIMER_RESET,
  TARE,
  SETTINGS,
}

/** The data of a SETTINGS event, from a status message. */
export interface AcaiaSettings {
  readonly battery: number;
  readonly units: 'grams' | 'ounces' | null;
}

export type AcaiaEventCallback = (type: EventType, data?: unknown) => unknown;

/**
 * The rules for a scale whose name is missing or that the module does not know: those
 * `rulesForName` gives a Pearl or Lunar name, but with the heartbeat, which the protocol
 * does not rule on for such a name. Such a scale gets the heartbeat first, before
 * identify, as a PROCHBT name does (see startSequence).
 */
export const FALLBACK_RULES: ModelRules = {
  model: ScaleModel.PEARL_OR_LUNAR,
  needsHeartbeat: true,
  hasTimer: true,
  timerItemLength: 3,
  statusUnitOffset: 2,
  decimalsFromStatus: false,
  sendsTimerMessages: false,
  resetBeforeStart: false,
};

/**
 * A timer message matching a timer command written this recently is its echo. Each
 * command written has at most one echo.
 */
const TIMER_ECHO_WINDOW_MS = 1000;
/**
 * Resets written for one queued start, at most, while the scale still reports its timer
 * stopped (section 5.5). A scale that keeps reporting stopped would otherwise get resets
 * forever, and neither the start nor any command behind it would ever be written.
 */
const MAX_RESETS_BEFORE_START = 1;
/** Weights in ounces (told by their decimals, section 6.2) reach the app in grams. */
const GRAMS_PER_OUNCE = 28.349523125;
/**
 * Cinco and Pyxis take the decimals of a weight from the unit of the last status
 * (section 6.7): their weights wait for the first status of a connection that holds the
 * unit, so a weight in ounces is not read as grams after a reconnect. The status request
 * is repeated meanwhile (STATUS_REQUEST_RETRY_MS), so a lost request or answer costs one
 * retry. A scale that sends no such status still reports, this long after its first
 * valid frame, and is from then on asked for one less often (STATUS_REQUEST_SLOW_RETRY_MS);
 * a status it sends later still sets the unit.
 */
const STATUS_WAIT_MS = 3000;
/**
 * Cinco and Pyxis: the status request is written again this often until a status with
 * the unit comes, for at most STATUS_WAIT_MS after the first valid frame.
 */
const STATUS_REQUEST_RETRY_MS = 500;
/**
 * Cinco and Pyxis: once STATUS_WAIT_MS have passed without a status that holds the unit,
 * the status request is written this often until one comes or the connection ends, so a
 * scale that missed every earlier request, or does not send a status on its own, still
 * gets its unit read before long.
 */
const STATUS_REQUEST_SLOW_RETRY_MS = 5000;
/** A stall check this late after the previous one ran after the app was in the background. */
const LATE_CHECK_MS = 3000;
/**
 * After a skipped late check, the link gets at least this long for a frame before it
 * counts as stalled: enough for the notifications queued in the background to arrive,
 * short enough that a scale that went away meanwhile is reported soon after the resume.
 * Until that frame comes, a check that runs late (though not late enough to be skipped)
 * adds its delay to this time: while the checks were held up, so were the notifications.
 */
const LATE_CHECK_GRACE_MS = 1000;
/** Time between the scale reporting a timer start and the app learning of it. */
const TRANSIT_DELAY_MS = 200;
/**
 * How often to check for a stall. Short, so a scale that went silent mid-shot is reported
 * at most this long after the 5 s, and brew-by-weight gets its weights back sooner.
 */
const STALL_CHECK_INTERVAL_MS = 250;
/**
 * How long to wait for the answer to the MTU request. One ATT exchange, normally answered
 * within a few connection intervals; without a bound, a stack that never answers would
 * keep the sequence, and with it the stall check, from ever starting.
 */
const MTU_TIMEOUT_MS = 2000;

const ACTION_OF_STATE: Readonly<Record<TimerState, TimerAction>> = {
  running: TimerAction.START,
  stopped: TimerAction.STOP,
  ready: TimerAction.RESET,
};

type Command =
  | { readonly kind: 'tare' }
  | { readonly kind: 'timer'; readonly action: TimerAction };

/** What one connection keeps; a new connection starts from scratch. */
interface Session {
  decoder: ScaleDecoder;
  keyReader: FrameReader;
  readonly counter: TimerCounter;
  /** t0: right after startNotification was called. */
  startedAt: number;
  firstFrameAt: number | null;
  /**
   * The last valid frame, or where a skipped late check moved it (LATE_CHECK_GRACE_MS),
   * plus the time later checks were held up until the next valid frame.
   */
  lastFrameAt: number | null;
  /** A late check was skipped and no valid frame has come since (LATE_CHECK_GRACE_MS). */
  awaitsFrameAfterLateCheck: boolean;
  firstNotificationRequestAt: number | null;
  identifyRetry: TimerHandle | null;
  statusRequestScheduled: boolean;
  statusRequestRetry: TimerHandle | null;
  /** A status holding the unit came (Cinco and Pyxis: see STATUS_WAIT_MS). */
  statusReceived: boolean;
  lastCheckAt: number;
  /**
   * Commands asked for before the first valid frame arrived and the first notification
   * request was written, in order.
   */
  beforeFirstFrame: Command[];
  timerQueue: TimerAction[];
  /** Resets written for the start at the head of the timer queue. */
  resetsBeforeStart: number;
  timerPumpScheduled: boolean;
  lastTimerWriteAt: number | null;
  recentTimerWrites: { readonly action: TimerAction; readonly at: number }[];
}

export class AcaiaScale {
  private readonly deviceId: string;
  private readonly link: ScaleLink;
  private readonly rules: ModelRules;
  private readonly logger = new Logger('ACAIA');
  private readonly scheduler = new Scheduler();
  private session: Session;
  private callback: AcaiaEventCallback = () => undefined;
  private onStall: ((receivedData: boolean) => void) | null = null;
  private onFirstData: (() => void) | null = null;
  private onBattery: ((percent: number) => void) | null = null;
  private connected = false;

  private timerStartTime = 0;
  private pausedTime = 0;
  private timerRunning = false;

  /**
   * @throws Error when none of the services of the protocol was discovered, so a scale the
   *   driver can't use is reported right away.
   */
  constructor(
    deviceId: string,
    characteristics: Characteristic[],
    name?: string,
  ) {
    this.deviceId = deviceId;
    const link = findScaleLink(characteristics);
    if (link === null) {
      throw new Error(
        'Cannot find an Acaia service and its characteristics on the scale',
      );
    }
    this.link = link;
    const rules = rulesForName(name);
    if (rules === null) {
      this.logger.log('Unknown or missing scale name, using fallback rules');
    }
    this.rules = rules ?? FALLBACK_RULES;
    this.logger.log(`Model ${this.rules.model}`);
    this.session = this.newSession();
  }

  /**
   * Called when no valid frame came for 5 s, with whether this connection had sent a
   * valid frame at all.
   */
  public setStallHandler(
    handler: ((receivedData: boolean) => void) | null,
  ): void {
    this.onStall = handler;
  }

  /** Called on the first valid frame of each connection. */
  public setFirstDataHandler(handler: (() => void) | null): void {
    this.onFirstData = handler;
  }

  /** Called with the battery level in percent whenever the scale reports it. */
  public setBatteryHandler(handler: ((percent: number) => void) | null): void {
    this.onBattery = handler;
  }

  public isConnected(): boolean {
    return this.connected;
  }

  public getElapsedTime(): number {
    if (this.timerRunning) {
      return Date.now() - this.timerStartTime + TRANSIT_DELAY_MS;
    }
    return this.pausedTime;
  }

  public async connect(callback: AcaiaEventCallback): Promise<void> {
    if (this.connected) {
      this.logger.log('Already connected');
      return;
    }
    this.callback = callback;
    this.connected = true;
    if (Capacitor.getPlatform() === 'android') {
      const session = this.session;
      await this.requestMtu();
      if (this.session !== session) {
        // Disconnected while the MTU request ran: stop() started a new session.
        return;
      }
    }
    blePlugin().startNotification(
      this.deviceId,
      this.link.service,
      this.link.notify,
      (data: ArrayBuffer) => this.handleNotification(data),
      (error: unknown) =>
        // No frames will come: the stall check reports the connection as lost.
        this.logger.error(
          `Failed to start notifications: ${JSON.stringify(error)}`,
        ),
    );
    this.startSequence();
  }

  /** The link was dropped (scale off, out of range, ...). */
  public disconnectTriggered(): void {
    this.logger.log('Scale disconnect triggered');
    this.stop();
  }

  public disconnect(): Promise<void> {
    this.logger.log('Scale disconnected');
    this.stop();
    return Promise.resolve();
  }

  public tare(): boolean {
    if (!this.connected) {
      return false;
    }
    this.send({ kind: 'tare' });
    return true;
  }

  public startTimer(): boolean {
    if (!this.canUseTimer()) {
      return false;
    }
    this.timerStartTime = Date.now();
    this.timerRunning = true;
    this.queueTimer(TimerAction.START);
    return true;
  }

  public stopTimer(): boolean {
    if (!this.canUseTimer()) {
      return false;
    }
    this.pausedTime = Date.now() - this.timerStartTime;
    this.timerRunning = false;
    this.queueTimer(TimerAction.STOP);
    return true;
  }

  public resetTimer(): boolean {
    if (!this.canUseTimer()) {
      return false;
    }
    this.pausedTime = 0;
    this.timerRunning = false;
    this.queueTimer(TimerAction.RESET);
    return true;
  }

  private newSession(): Session {
    const now = Date.now();
    return {
      decoder: new ScaleDecoder(this.rules),
      keyReader: new FrameReader(),
      counter: new TimerCounter(),
      startedAt: now,
      firstFrameAt: null,
      lastFrameAt: null,
      awaitsFrameAfterLateCheck: false,
      firstNotificationRequestAt: null,
      identifyRetry: null,
      statusRequestScheduled: false,
      statusRequestRetry: null,
      statusReceived: false,
      lastCheckAt: now,
      beforeFirstFrame: [],
      timerQueue: [],
      resetsBeforeStart: 0,
      timerPumpScheduled: false,
      lastTimerWriteAt: null,
      recentTimerWrites: [],
    };
  }

  /** Settles on the answer, a failure, or after MTU_TIMEOUT_MS; never rejects. */
  private requestMtu(): Promise<void> {
    return new Promise((resolve) => {
      const timeout = setTimeout(() => {
        this.logger.error(`No MTU answer within ${MTU_TIMEOUT_MS} ms`);
        resolve();
      }, MTU_TIMEOUT_MS);
      const settle = () => {
        clearTimeout(timeout);
        resolve();
      };
      const failed = (error: unknown) => {
        this.logger.error(`Failed to set the MTU: ${JSON.stringify(error)}`);
        settle();
      };
      try {
        blePlugin().requestMtu(this.deviceId, REQUESTED_MTU, settle, failed);
      } catch (error) {
        failed(error);
      }
    });
  }

  /**
   * Sections 2.3 and 4: heartbeat, identify, and the checks.
   *
   * A scale whose rules ask for the heartbeat (a PROCHBT name, or the fallback rules)
   * gets it first, before identify, as the protocol's sequence has it. Every other scale
   * gets it too, although section 5.1 names only PROCHBT, as the old driver did: a Lunar
   * or Pearl on older firmware that advertises another name may still stop sending
   * without it, and the 5 s stall rule would turn that into a reconnect every few
   * seconds. Such a scale gets it only once identify and the first notification request
   * are written (see requestNotifications), as with the old driver, so its sequence still
   * opens with identify, as the protocol has it for its name.
   */
  private startSequence(): void {
    const session = this.session;
    session.startedAt = Date.now();
    session.lastCheckAt = session.startedAt;
    if (this.rules.needsHeartbeat) {
      this.startHeartbeat();
    }
    this.identify();
    // Section 4, step 5: identify again on every tick, until the first frame cancels it.
    session.identifyRetry = this.scheduler.every(
      IDENTIFY_RETRY_INTERVAL_MS,
      () => this.identify(),
    );
    this.scheduler.every(STALL_CHECK_INTERVAL_MS, () => this.checkStall());
  }

  /** The heartbeat now and every HEARTBEAT_INTERVAL_MS until the connection ends. */
  private startHeartbeat(): void {
    this.write(heartbeatCommand());
    this.scheduler.every(HEARTBEAT_INTERVAL_MS, () =>
      this.write(heartbeatCommand()),
    );
  }

  private identify(): void {
    this.write(identifyCommand());
    this.scheduler.after(NOTIFICATION_REQUEST_DELAY_MS, () =>
      this.requestNotifications(),
    );
  }

  private requestNotifications(): void {
    this.write(notificationRequestCommand());
    if (this.session.firstNotificationRequestAt === null) {
      this.session.firstNotificationRequestAt = Date.now();
      if (!this.rules.needsHeartbeat) {
        this.startHeartbeat();
      }
      this.scheduleStatusRequest();
      this.releaseQueuedCommands();
    }
  }

  /**
   * Cinco and Pyxis: a status request 150 ms after the first valid frame or after the
   * first notification request, whichever is later, then every STATUS_REQUEST_RETRY_MS
   * until the weights are read without a status (STATUS_WAIT_MS), and every
   * STATUS_REQUEST_SLOW_RETRY_MS after that. It stops at the first status of the
   * connection that holds the unit, or when the connection ends.
   */
  private scheduleStatusRequest(): void {
    const session = this.session;
    if (
      !this.rules.decimalsFromStatus ||
      session.statusRequestScheduled ||
      session.firstFrameAt === null ||
      session.firstNotificationRequestAt === null
    ) {
      return;
    }
    session.statusRequestScheduled = true;
    const at =
      Math.max(session.firstFrameAt, session.firstNotificationRequestAt) +
      NOTIFICATION_REQUEST_DELAY_MS;
    this.scheduler.after(at - Date.now(), () => {
      if (session.statusReceived) {
        return;
      }
      this.write(statusRequestCommand());
      session.statusRequestRetry = this.scheduler.every(
        STATUS_REQUEST_RETRY_MS,
        () => this.retryStatusRequest(),
      );
    });
  }

  private retryStatusRequest(): void {
    const session = this.session;
    if (this.statusWaitOver()) {
      this.scheduler.cancel(session.statusRequestRetry);
      session.statusRequestRetry = this.scheduler.every(
        STATUS_REQUEST_SLOW_RETRY_MS,
        () => this.write(statusRequestCommand()),
      );
      return;
    }
    this.write(statusRequestCommand());
  }

  /** Section 4: no valid frame for 5 s is a lost connection. */
  private checkStall(): void {
    const session = this.session;
    const now = Date.now();
    const sinceLastCheck = now - session.lastCheckAt;
    session.lastCheckAt = now;
    if (sinceLastCheck > LATE_CHECK_MS) {
      // The app was in the background: let the notifications queued meanwhile arrive,
      // and give the link LATE_CHECK_GRACE_MS from now, as a healthy link may take a
      // moment to send again after the app resumes. A window that is still longer stays.
      this.logger.log('Late connection check skipped');
      session.lastFrameAt = Math.max(
        session.lastFrameAt ?? session.startedAt,
        now - CONNECTION_TIMEOUT_MS + LATE_CHECK_GRACE_MS,
      );
      session.awaitsFrameAfterLateCheck = true;
      return;
    }
    if (session.awaitsFrameAfterLateCheck) {
      // Still no frame since the resume: the time this check was held up, the queued
      // notifications were too, so it does not count against the link.
      const heldUp = Math.max(0, sinceLastCheck - STALL_CHECK_INTERVAL_MS);
      session.lastFrameAt = (session.lastFrameAt ?? session.startedAt) + heldUp;
    }
    if (isConnectionLost(session.lastFrameAt, session.startedAt, now)) {
      this.logger.info(
        `No valid frame for ${CONNECTION_TIMEOUT_MS} ms, reporting a stalled connection`,
      );
      const receivedData = session.firstFrameAt !== null;
      this.stop();
      this.onStall?.(receivedData);
    }
  }

  /** Ends the connection: clears every timer and every queued command. */
  private stop(): void {
    this.connected = false;
    this.scheduler.clear();
    // A later connect() starts a new session: new decoder, counter and queues.
    this.session = this.newSession();
  }

  private handleNotification(data: ArrayBuffer): void {
    if (!this.connected) {
      return;
    }
    const bytes = new Uint8Array(data);
    const session = this.session;
    const buttons = readButtons(
      session.keyReader,
      bytes,
      this.rules.timerItemLength,
    );
    session.keyReader = buttons.reader;
    const result = session.decoder.feed(bytes);
    session.decoder = result.decoder;
    if (result.errors.length > 0) {
      this.logger.log(`Rejected frames: ${result.errors.join(', ')}`);
    }
    if (result.validFrames > 0) {
      session.lastFrameAt = Date.now();
      session.awaitsFrameAfterLateCheck = false;
      if (session.firstFrameAt === null) {
        this.onFirstFrame();
      }
    }
    // Within one notification, the buttons first, then the readings.
    buttons.presses.forEach((press) => this.onButton(press));
    result.readings.forEach((reading) => this.onReading(reading));
  }

  private onFirstFrame(): void {
    const session = this.session;
    session.firstFrameAt = Date.now();
    this.scheduler.cancel(session.identifyRetry);
    session.identifyRetry = null;
    this.scheduleStatusRequest();
    this.releaseQueuedCommands();
    this.onFirstData?.();
  }

  /**
   * Commands go to the scale once it sent a valid frame and was asked for its
   * notifications, so none is written before the notification request.
   */
  private acceptsCommands(): boolean {
    return (
      this.session.firstFrameAt !== null &&
      this.session.firstNotificationRequestAt !== null
    );
  }

  private releaseQueuedCommands(): void {
    const session = this.session;
    if (!this.acceptsCommands()) {
      return;
    }
    const queued = session.beforeFirstFrame;
    session.beforeFirstFrame = [];
    queued.forEach((command) => this.send(command));
  }

  private send(command: Command): void {
    const session = this.session;
    if (!this.acceptsCommands()) {
      session.beforeFirstFrame = [...session.beforeFirstFrame, command];
      return;
    }
    if (command.kind === 'tare') {
      this.write(tareCommand());
    } else {
      this.enqueueTimer(command.action);
      this.pumpTimerQueue();
    }
  }

  /**
   * A stop or reset makes a start still waiting in the queue pointless: that start is
   * dropped, so a scale that holds up a start cannot hold up the stop behind it.
   */
  private enqueueTimer(action: TimerAction): void {
    const session = this.session;
    const kept =
      action === TimerAction.START
        ? session.timerQueue
        : session.timerQueue.filter((queued) => queued !== TimerAction.START);
    if (kept[0] !== session.timerQueue[0]) {
      // The start at the head was dropped: the next start counts its resets anew.
      session.resetsBeforeStart = 0;
    }
    session.timerQueue = [...kept, action];
  }

  private canUseTimer(): boolean {
    if (!this.connected) {
      return false;
    }
    if (!this.rules.hasTimer) {
      this.logger.log('This model has no timer, the timer command is not sent');
      return false;
    }
    return true;
  }

  private queueTimer(action: TimerAction): void {
    this.send({ kind: 'timer', action });
  }

  /**
   * Section 5.5: at least 250 ms between timer commands, and reset before start, at most
   * MAX_RESETS_BEFORE_START times for one start.
   */
  private pumpTimerQueue(): void {
    const session = this.session;
    while (!session.timerPumpScheduled && session.timerQueue.length > 0) {
      const delay = timerCommandDelay(session.lastTimerWriteAt, Date.now());
      if (delay > 0) {
        session.timerPumpScheduled = true;
        this.scheduler.after(delay, () => {
          session.timerPumpScheduled = false;
          this.pumpTimerQueue();
        });
        return;
      }
      const action = session.timerQueue[0];
      if (
        action === TimerAction.START &&
        session.resetsBeforeStart < MAX_RESETS_BEFORE_START &&
        session.decoder.needsResetBeforeStart()
      ) {
        session.resetsBeforeStart++;
        this.writeTimer(TimerAction.RESET);
      } else {
        session.timerQueue = session.timerQueue.slice(1);
        if (action === TimerAction.START) {
          session.resetsBeforeStart = 0;
        }
        this.writeTimer(action);
      }
    }
  }

  private writeTimer(action: TimerAction): void {
    const session = this.session;
    const now = Date.now();
    this.write(timerCommand(action, session.counter.take()));
    session.decoder = session.decoder.noteTimerCommand(action);
    session.lastTimerWriteAt = now;
    session.recentTimerWrites = [
      ...session.recentTimerWrites.filter(
        (write) => now - write.at < TIMER_ECHO_WINDOW_MS,
      ),
      { action, at: now },
    ];
  }

  private write(bytes: Uint8Array): void {
    if (!this.connected) {
      return;
    }
    blePlugin().writeWithoutResponse(
      this.deviceId,
      this.link.service,
      this.link.write,
      bytes.slice().buffer,
      () => undefined,
      (error: unknown) =>
        this.logger.error(`Failed to write: ${JSON.stringify(error)}`),
    );
  }

  private onReading(reading: ScaleReading): void {
    switch (reading.kind) {
      case 'weight':
        if (this.knowsWeightUnit()) {
          this.callback(EventType.WEIGHT, grams(reading));
        }
        break;
      case 'battery':
        this.onBattery?.(reading.percent);
        break;
      case 'status':
        if (reading.status.unit !== null) {
          // A status too short to hold the unit tells Cinco and Pyxis nothing about
          // their weights: they still wait, and the scale is still asked.
          this.session.statusReceived = true;
          this.scheduler.cancel(this.session.statusRequestRetry);
          this.session.statusRequestRetry = null;
        }
        this.onStatus(reading.status);
        break;
      case 'timer-state':
        this.onTimerState(reading.state);
        break;
      default:
        // Timer items: the app runs its own timer.
        break;
    }
  }

  /** Whether a weight can be read now: see STATUS_WAIT_MS. */
  private knowsWeightUnit(): boolean {
    return (
      !this.rules.decimalsFromStatus ||
      this.session.statusReceived ||
      this.statusWaitOver()
    );
  }

  /** Whether STATUS_WAIT_MS have passed since the first valid frame. */
  private statusWaitOver(): boolean {
    const firstFrameAt = this.session.firstFrameAt;
    return firstFrameAt !== null && Date.now() - firstFrameAt >= STATUS_WAIT_MS;
  }

  private onStatus(status: StatusReading): void {
    this.onBattery?.(status.batteryPercent);
    const settings: AcaiaSettings = {
      battery: status.batteryPercent,
      units:
        status.unit === null ? null : status.unit === 'g' ? 'grams' : 'ounces',
    };
    this.callback(EventType.SETTINGS, settings);
  }

  /** Section 6.8 (Pyxis2): a change of the timer made on the scale. */
  private onTimerState(state: TimerState): void {
    const session = this.session;
    const action = ACTION_OF_STATE[state];
    const now = Date.now();
    const echo = session.recentTimerWrites.findIndex(
      (write) =>
        write.action === action && now - write.at < TIMER_ECHO_WINDOW_MS,
    );
    if (echo >= 0) {
      // That command has had its echo: a second such message is a change on the scale.
      session.recentTimerWrites = session.recentTimerWrites.filter(
        (_write, index) => index !== echo,
      );
      return;
    }
    if (state === 'running') {
      this.timerStarted();
    } else if (state === 'stopped') {
      this.timerStopped(this.getElapsedTime());
    } else {
      this.timerReset();
    }
  }

  private onButton(press: ButtonPress): void {
    if (press.button === ScaleButton.TARE) {
      this.callback(EventType.TARE, 0);
      return;
    }
    if (!this.rules.hasTimer) {
      // Umbra and the other scales without a timer: their keys do not run one.
      return;
    }
    if (this.rules.sendsTimerMessages) {
      // Pyxis2 reports its timer in timer messages only.
      return;
    }
    switch (press.button) {
      case ScaleButton.START:
        this.timerStarted();
        break;
      case ScaleButton.STOP:
        this.timerStopped(press.timeMs);
        break;
      case ScaleButton.RESET:
        this.timerReset();
        break;
      default:
        this.onOtherButton();
    }
  }

  /** Another key: stop a running timer, reset a paused one, as the old driver did. */
  private onOtherButton(): void {
    if (this.timerRunning) {
      this.timerStopped(0);
    } else if (this.pausedTime > 0) {
      this.timerReset();
    }
  }

  private timerStarted(): void {
    this.timerStartTime = Date.now() - this.pausedTime + TRANSIT_DELAY_MS;
    this.timerRunning = true;
    this.callback(EventType.TIMER_START, this.timerStartTime);
  }

  private timerStopped(pausedTime: number): void {
    this.pausedTime = pausedTime;
    this.timerRunning = false;
    this.callback(EventType.TIMER_STOP, this.pausedTime);
  }

  private timerReset(): void {
    this.pausedTime = 0;
    this.timerRunning = false;
    this.callback(EventType.TIMER_RESET, 0);
  }
}

/** The weight in grams, whatever unit the scale shows. */
function grams(reading: WeightReading): number {
  const value = weightValue(reading);
  return weightUnit(reading) === 'oz' ? value * GRAMS_PER_OUNCE : value;
}
