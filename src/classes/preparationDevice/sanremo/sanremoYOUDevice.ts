import { HttpClient } from '@angular/common/http';
import { signal } from '@angular/core';

import { CapacitorHttp, HttpResponse } from '@capacitor/core';

import { SanremoYOUMode } from '../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { ISanremoYOUParams } from '../../../interfaces/preparationDevices/sanremoYOU/iSanremoYOUParams';
import { ConfirmationDialogResult, UIAlert } from '../../../services/uiAlert';
import { UILog } from '../../../services/uiLog';
import {
  encodeSanremoProfile,
  SanremoProfile,
} from '../../../stores/sanremo/profile-codec';
import { validateSanremoProfile } from '../../../stores/sanremo/profile-rules';
import { sleep } from '../../devices';
import { Preparation } from '../../preparation/preparation';
import { PreparationDevice } from '../preparationDevice';
import {
  parseSanremoCounters,
  parseSanremoIdInfo,
  parseSanremoName,
  parseSanremoResult,
  parseSanremoScheduler,
  parseSanremoSteamPressure,
  parseSanremoTemperature,
  SANREMO_PATH,
  sanremoActionPath,
  SanremoApiError,
  SanremoCounters,
  SanremoIdInfo,
  SanremoScheduler,
  SanremoSchedulerSlot,
  sanremoSchedulerSwitchPath,
  sanremoSetSchedulerSlotPath,
  sanremoSetSteamPressurePath,
  sanremoSetTemperaturePath,
  sanremoTemperaturePath,
  SanremoTemperatureTarget,
} from './sanremo-api';
import { sanremoGet } from './sanremo-http';
import {
  sanremoResendRoute,
  SanremoShotReference,
  sanremoShotReference,
  sanremoStopFrame,
  SanremoStopRoute,
  sanremoStopRoute,
} from './sanremo-shot-reference';
import {
  hasSanremoVolumeRestarted,
  isFreshSanremoStatus,
  isSanremoShotShown,
  nextSanremoStopStep,
  noteSanremoStopStatus,
  SANREMO_FRESH_STATUS_MS,
  SANREMO_PENDING_STOP_MS,
  SanremoStopWatch,
} from './sanremo-stop-rules';
import { SanremoShotData } from './sanremoShotData';
import {
  encodeYoumodFinalWeight,
  parseYoumodWrite,
  YOUMOD_ARM_WINDOW_MS,
  YOUMOD_COMMAND_TIMEOUT_MS,
  YOUMOD_UPLOAD_SLOTS,
  YoumodCommand,
  youmodFinalWeightStep,
  youmodHoldStep,
  youmodKeyTeaPath,
  YoumodUploadOptions,
  YoumodWriteQueue,
} from './youmod-channel';
import {
  noteYoumodFrame,
  YOUMOD_NOT_SEEN,
  YOUMOD_REV_WIFI_STOP,
  youmodRevAtLeast,
  YoumodState,
} from './youmod-telemetry';

export type SanremoStopResult =
  | 'confirmed'
  /** Without the socket nothing confirms it; the machine took the request. */
  | 'sent_over_http'
  | 'failed'
  | 'not_connected'
  | 'connection_lost'
  | 'not_running'
  | 'aborted';

/** A machine on the local network opens the socket within milliseconds; a log showed one attempt hanging for 24 s. */
const SANREMO_CONNECT_TIMEOUT_MS = 3000;
const SANREMO_STOP_CHECK_MS = 100;
/** The module drops an app it has not heard from for about 4 s. */
const SANREMO_KEEP_ALIVE_MS = 3000;
/** After its quick tries a quiet connection asks again this often, so a machine switched on later is found. */
const SANREMO_QUIET_RETRY_MS = 10000;
/** How often the heartbeat checks whether one is due, so it starts within a second. */
const YOUMOD_HEARTBEAT_CHECK_MS = 1000;

/** Start and stop answers carry no documented result; only an explicit false is a refusal. */
function parseSanremoAction(data: unknown): void {
  if ((data as { result?: unknown } | null)?.result === false) {
    throw new SanremoApiError('REJECTED');
  }
}

export class SanremoYOUDevice extends PreparationDevice {
  public scriptList: Array<{ INDEX: number; TITLE: string }> = [];
  private socket: any = undefined;
  private sanremoShotData: SanremoShotData = new SanremoShotData();
  private _isConnected: boolean = false;
  private connectionURL: string = '';
  private websocketURL: string = '';
  public receivingDataFromWebsocketTimestamp = 0;
  public reconnectTries = 0;
  public keepAliveInterval = undefined;
  public reconnectionCounter = 0;
  /** Off where a screen shows the state itself: then it keeps trying quietly instead of a dialog. */
  public askToReconnect = true;
  private reconnectTimer: ReturnType<typeof setTimeout> | undefined;

  public lastRunnedProgramm: number = 0;
  /** sanremoShotData still holds the status from before a reconnect until this is set. */
  private statusSinceOpen = false;
  private readonly turnedOff = signal(false);
  /** Detected again on every connection: the tags pause during shots and uploads. */
  private readonly youmod = signal<YoumodState>(YOUMOD_NOT_SEEN);
  private readonly youmodQueue = new YoumodWriteQueue({
    write: (value, timeoutMs) =>
      this.api(youmodKeyTeaPath(value), parseYoumodWrite, timeoutMs),
    isBrewing: () => this.isBrewing(),
  });
  /** The program BeanConqueror started over HTTP; without the socket it stops it there too. */
  private startedMode: SanremoYOUMode | undefined;
  /** Asked again meanwhile, the stop is not sent twice, and no key 220 toggles the shot on again. */
  private httpStop:
    { at: number; result: Promise<SanremoStopResult> } | undefined;
  /** The last slot BeanConqueror started, 1–16, with the time of the command. */
  private startedSlot: { slot: number; at: number } | undefined;
  private shotReference: SanremoShotReference = { kind: 'unknown' };
  private shotSeenAt: number | undefined;
  private shotEndedAt: number | undefined;
  /**
   * While a brew holds the target weight (sanremoWeightStopArmed), YOUmod
   * gets 246; a released hold lives on until the machine took the 0.
   */
  private heartbeat:
    | {
        armed: () => boolean;
        released: boolean;
        timer: ReturnType<typeof setInterval>;
      }
    | undefined;
  /** Kept over a new hold, so a brew that holds again at once sends no second 246 right away. */
  private lastHeartbeatAt: number | undefined;
  /** The 246 or 0 on its way; a start waits for it. */
  private heartbeatWrite: Promise<void> | undefined;
  private heartbeatFailed = false;
  /** The last 246 since the machine took a 0. */
  private armedSince: { at: number } | undefined;
  /** BeanConqueror sent a stop for the shot shown last, so its cup weight goes back. */
  private appStoppedShot = false;
  /** The cup weight of the shot BeanConqueror ended, sent once that shot shows its end. */
  private finalWeight:
    | { grams: number; requestedAt: number; shotSeenAt: number | undefined }
    | undefined;
  private finalWeightShot: number | undefined;
  private stopRequest:
    | {
        requestedAt: number;
        timer: ReturnType<typeof setInterval>;
        /** Undefined while the stop waits for a reconnect. */
        watch?: SanremoStopWatch & { startedAt: number };
        onResend?: () => void;
        resolve: (result: SanremoStopResult) => void;
        result: Promise<SanremoStopResult>;
      }
    | undefined;

  constructor(
    protected httpClient: HttpClient,
    _preparation: Preparation,
  ) {
    super(httpClient, _preparation);

    this.connectionURL = this.getPreparation().connectedPreparationDevice.url;
    this.websocketURL = this.getPreparation().connectedPreparationDevice.url;
    if (this.websocketURL.indexOf('https:') >= 0) {
      this.websocketURL = this.websocketURL.replace('https', 'ws');
    } else {
      this.websocketURL = this.websocketURL.replace('http', 'ws');
    }
    this.websocketURL = this.websocketURL + ':81';
  }

  private logError(...args: any[]) {
    UILog.getInstance().error('SanremoYOUDevice:', ...args);
  }
  private raiseMessage(): Promise<ConfirmationDialogResult> {
    return UIAlert.getInstance().showConfirmWithYesNoTranslation(
      'PREPARATION_DEVICE.TYPE_SANREMO_YOU.CONNECTION_LOST_PLEASE_RECONNECT',
      'ERROR',
      'RECONNECT',
      'NO',
      true,
    );
  }
  private logInfo(...args: any[]) {
    UILog.getInstance().info('SanremoYOUDevice:', ...args);
  }

  public getConnectionURL(): string {
    return this.connectionURL;
  }

  public getActualShotData() {
    return this.sanremoShotData;
  }

  /** Reachable but switched off, from the connection check and then from every socket status. */
  public isTurnedOff(): boolean {
    return this.turnedOff();
  }

  public async deviceConnected(): Promise<boolean> {
    try {
      const options = {
        url: this.connectionURL + '/api/runtime',
        connectTimeout: 5000,
      };
      const response: HttpResponse = await CapacitorHttp.get(options);
      // The callers only tell a rejection apart, so an error answer has to reject too.
      if (response.status !== 200) {
        throw new Error(`Unexpected HTTP status ${response.status}`);
      }
      this.turnedOff.set(response.data?.status === 0);
      // The runtime carries the same keyTea as the socket, so a slot can start before it opens.
      this.youmod.update((state) => noteYoumodFrame(state, response.data));
      return true;
    } catch (error) {
      this.logError('Error in deviceConnected():', error);
      throw error;
    }
  }

  public async isMachineTurnedOn(): Promise<boolean> {
    try {
      const options = {
        url: this.connectionURL + '/api/runtime',
        connectTimeout: 5000,
      };
      const response: HttpResponse = await CapacitorHttp.get(options);
      const responseJSON = await response.data;

      return responseJSON.status === 1;
      // TODO Capacitor migration: The code before the migration didn't do
      // anything else, but there was unreachable code below it.
      // Please double check.
    } catch (error) {
      this.logError('Error in deviceConnected():', error);
      throw error;
    }
  }

  private getApiEndpointForMode(
    mode: SanremoYOUMode,
    action: 'start' | 'stop',
  ): string {
    switch (mode) {
      case SanremoYOUMode.MANUAL_CONTROLLING:
        return '/api/action/man/' + action;
      case SanremoYOUMode.PROFILE_P1_CONTROLLING:
        return '/api/action/p1/' + action;
      case SanremoYOUMode.PROFILE_P2_CONTROLLING:
        return '/api/action/p2/' + action;
      case SanremoYOUMode.PROFILE_P3_CONTROLLING:
        return '/api/action/p3/' + action;
      default:
        throw new Error(`Unexpected mode: ${mode}`);
    }
  }

  public getPressure() {
    return this.pressure;
  }

  public getResidualLagTimeByProgram(program: number): number {
    const connectedPreparationDevice =
      this.getPreparation().connectedPreparationDevice;
    let val: number | undefined;

    if (connectedPreparationDevice.customParams) {
      switch (program) {
        case 1:
          val = connectedPreparationDevice.customParams.residualLagTimeP1;
          break;
        case 2:
          val = connectedPreparationDevice.customParams.residualLagTimeP2;
          break;
        case 3:
          val = connectedPreparationDevice.customParams.residualLagTimeP3;
          break;
        case 4:
          val = connectedPreparationDevice.customParams.residualLagTimeM;
          break;
      }
    }

    if (val !== undefined && val !== null) {
      return val;
    }
    // Default fallback
    return 0.9;
  }

  public getSaveLogfilesFromMachine(): boolean {
    const connectedPreparationDevice =
      this.getPreparation().connectedPreparationDevice;
    if (
      connectedPreparationDevice.customParams &&
      connectedPreparationDevice.customParams.saveLogfilesFromMachine
    ) {
      return connectedPreparationDevice.customParams.saveLogfilesFromMachine;
    } else {
      // Fixed value.
      return false;
    }
  }

  public getTemperature() {
    return this.temperature;
  }
  public getDevicetemperature() {
    return this.deviceTemperature;
  }

  public async fetchRuntimeData(_callback: any = null): Promise<void> {
    try {
      const options = {
        url: this.connectionURL + '/api/runtime',
      };
      CapacitorHttp.get(options)
        .then((_response) => {
          const responseJSON = _response.data;
          const temp = responseJSON.tempBoilerCoffe;

          let press = 0;
          if (responseJSON.pumpPress === 0) {
          } else {
            press = Number((responseJSON.pumpPress / 10).toFixed(2));
          }

          this.temperature = temp;
          this.pressure = press;
          if (_callback) {
            _callback();
          }
        })
        .catch((_error) => {
          this.logError('Error in fetchRuntimeData():', _error);
        });
    } catch (error) {
      this.logError('Error in fetchRuntimeData():', error);
      // don't throw/reject here!
    }
  }

  /** Rejects when the machine cannot be reached or refuses, so the brew can say so. */
  public async startShot(_mode: SanremoYOUMode): Promise<void> {
    this.forgetStartedShot();
    await this.afterHeartbeat();
    await this.api(
      this.getApiEndpointForMode(_mode, 'start'),
      parseSanremoAction,
    );
    this.startedMode = _mode;
  }

  /** A socket or a retry of the first quick tries; a quiet retry may be brought forward. */
  public hasConnection(): boolean {
    return this.socket !== undefined || this.isReconnecting();
  }

  /** The device outlives a brew; the next one must not stop its shot as an old program. */
  public forgetStartedShot(): void {
    this.startedMode = undefined;
    this.httpStop = undefined;
  }

  public disconnectSocket() {
    clearTimeout(this.reconnectTimer);
    this.endStop('aborted');
    this.endHeartbeat();
    this.finalWeight = undefined;
    this.closeSocket();
  }

  /** Keeps a stop that waits for the reconnect; a sent stop can no longer be confirmed. */
  private closeSocket() {
    if (this.socket !== undefined) {
      try {
        this.logInfo('Disconnecting from socket');
        this.socket.onclose = (event) => {};
        this.socket.onerror = (event) => {};
        this.socket.onopen = (event) => {};
        this.socket.close();
        this.socket = undefined;
      } catch (ex) {}
    }
    this.receivingDataFromWebsocketTimestamp = 0;
    this._isConnected = false;
    this.statusSinceOpen = false;
    // Without telemetry no shot can be seen, so nothing goes to keyTea until the firmware reports again.
    this.youmod.set(YOUMOD_NOT_SEEN);
    this.clearKeepAliveInterval();
    if (this.stopRequest?.watch) {
      this.logError('Connection lost before the stop was confirmed');
      this.endStop('connection_lost');
    }
  }
  private clearKeepAliveInterval() {
    if (this.keepAliveInterval) {
      window.clearInterval(this.keepAliveInterval);
      this.keepAliveInterval = undefined;
    }
  }

  private disconnectSocketInternal() {
    this.closeSocket();
    if (this.reconnectTries <= 10) {
      this.reconnectTries = this.reconnectTries + 1;
      this.logInfo('Reconnect tries: ', this.reconnectTries);
      let timeout = 500;
      if (this.reconnectTries >= 6 && this.reconnectTries <= 8) {
        timeout = 1000;
      } else if (this.reconnectTries === 9) {
        timeout = 2000;
      } else if (this.reconnectTries === 10) {
        timeout = 4000;
      }
      this.reconnectTimer = setTimeout(() => this.reconnectToSocket(), timeout);
    } else if (!this.askToReconnect) {
      this.reconnectTimer = setTimeout(
        () => this.reconnectToSocket(),
        SANREMO_QUIET_RETRY_MS,
      );
    } else {
      this.reconnectTries = this.reconnectTries + 1;

      // HACK: We don't handle the rejection case for this promise for now,
      //       as that would require changing the return type of this function
      //       to Promise<void> and require refactoring all callers to handle
      //       promise rejections properly.
      void this.raiseMessage().then((choice) => {
        if (choice === 'YES') {
          this.reconnectToSocket();
        }
      });
    }
  }

  public reconnectToSocket() {
    this.logInfo('Reconnecting from socket');
    this.socket = undefined;
    this._isConnected = false;
    this.connectToSocket(true);
  }
  /** retryWhenStuck: nobody awaits a reconnect, so it may give up a hanging socket. */
  public connectToSocket(retryWhenStuck = false): Promise<boolean> {
    this.logInfo('Connect to socket');
    // A retry still waiting would open a second socket next to this one.
    clearTimeout(this.reconnectTimer);
    let hasPromiseBeenCalled: boolean = false;
    const promise: Promise<boolean> = new Promise(async (resolve, reject) => {
      if (this.socket !== undefined) {
        this.logInfo('Socket seems like already connected');
        //Maybe we're in connection state but the websocket is not finished yet.
        for (let i = 0; i < 10; i++) {
          if (i != 0) {
            await sleep(250);
          }
          /**
           * We're realy connected
           */
          this.logInfo(
            'Check socket connection state ' + this.socket.readyState,
          );
          if (this.socket.readyState === 1) {
            resolve(true);
            //We can set promise been called to always true
            hasPromiseBeenCalled = true;
            //We can skip now.
            return;
          }
        }
        //Seems like the readyState never gone to "1"
        resolve(false);
        return;
      }

      try {
        const socket = new WebSocket(this.websocketURL);
        this.socket = socket;
        setTimeout(() => {
          if (
            retryWhenStuck &&
            this.socket === socket &&
            socket.readyState === 0
          ) {
            this.logInfo(
              `Socket not open after ${SANREMO_CONNECT_TIMEOUT_MS} ms, retrying`,
            );
            if (hasPromiseBeenCalled === false) {
              resolve(false);
              hasPromiseBeenCalled = true;
            }
            this.disconnectSocketInternal();
          }
        }, SANREMO_CONNECT_TIMEOUT_MS);

        // Connection opened
        this.socket.onopen = (event) => {
          this.reconnectionCounter = this.reconnectionCounter + 1;
          this.reconnectTries = 0;
          this.logInfo('Socket opened');

          // Every close cleared the detection; one from the runtime since then is kept, as the tags pause during a shot.
          this._isConnected = true;

          this.clearKeepAliveInterval();
          this.keepAliveInterval = setInterval(() => {
            if (this.isConnected()) {
              if (
                this.receivingDataFromWebsocketTimestamp > 0 &&
                Date.now() - this.receivingDataFromWebsocketTimestamp >= 4000
              ) {
                this.logError(
                  'No data from machine, seems like another instance has been connecting, disconnect',
                );
                this.disconnectSocketInternal();
              } else {
                this.logInfo('Sending keep alive to machine');
                this.socket.send(JSON.stringify({}));
              }
            } else {
              this.clearKeepAliveInterval();
            }
          }, SANREMO_KEEP_ALIVE_MS);

          if (hasPromiseBeenCalled === false) {
            resolve(true);
            hasPromiseBeenCalled = true;
          }
        };

        // Listen for messages
        this.socket.onmessage = (event) => {
          this.logInfo('Message from server:', event.data);
          const responseJSON = JSON.parse(event.data);

          if ('status' in responseJSON) {
            // Kept over a reconnect, so a shot running on does not count as new.
            const previousPhase = this.sanremoShotData.statusPhase;
            this.youmod.update((state) => noteYoumodFrame(state, responseJSON));
            //Valid sanremo shot data
            let currentShotData = new SanremoShotData();
            currentShotData = responseJSON;

            if (currentShotData.counterVol === 0) {
            } else {
              currentShotData.counterVol = Number(
                (currentShotData.counterVol / 10).toFixed(2),
              );
            }
            if (currentShotData.realtimeFlow === 0) {
            } else {
              currentShotData.realtimeFlow = Number(
                (currentShotData.realtimeFlow / 10).toFixed(2),
              );
            }

            if (currentShotData.pumpPress === 0) {
            } else {
              currentShotData.pumpPress = Number(
                (currentShotData.pumpPress / 10).toFixed(2),
              );
            }
            if (currentShotData.groupStatus === 0) {
              //Currently if the sanremo you is attached to the water line, it would report pressure like 1 bar because of the line pressure, which is correctly
              //To avoid this kind of issue, we overwrite the pressure when the groupstatus gets to 0 we reset the press on our side :)
              currentShotData.pumpPress = 0;
              currentShotData.realtimeFlow = 0;
            }

            if ('wifiSignal' in responseJSON) {
            } else {
              currentShotData.wifiSignal = 0;
            }

            this.sanremoShotData = currentShotData;
            this.turnedOff.set(currentShotData.status === 0);
            this.sanremoShotData.localTimeString =
              new Date().toLocaleTimeString();
            this.sanremoShotData.reconnectionCounter = this.reconnectionCounter;
            //window['sanremoShotData'] = this.sanremoShotData;

            if (
              this.sanremoShotData.groupStatus !== 0 &&
              this.sanremoShotData.groupStatus <= 4
            ) {
              this.lastRunnedProgramm = this.sanremoShotData.groupStatus;
            }
            this.noteShotStart(previousPhase, currentShotData);
            if (previousPhase && !currentShotData.statusPhase) {
              // Ended by itself: a later shot the machine starts is not this program.
              this.startedMode = undefined;
            }
            this.statusSinceOpen = true;
            this.watchStopStatus(
              this.sanremoShotData.groupStatus,
              this.sanremoShotData.counterVol,
              this.sanremoShotData.statusPhase,
            );
            this.flushFinalWeight();
          } else if (responseJSON.key === 220) {
            this.noteStopAnswer(responseJSON.success === true);
          }
          this.receivingDataFromWebsocketTimestamp = Date.now();
        };

        // Handle errors
        this.socket.onerror = (event) => {
          this.logInfo('WebSocket error: ', JSON.stringify(event));

          if (hasPromiseBeenCalled === false) {
            resolve(false);
            hasPromiseBeenCalled = true;
          }

          this.disconnectSocketInternal();
        };

        // Handle connection close
        this.socket.onclose = (event) => {
          this.logInfo('WebSocket closed:', JSON.stringify(event));
          if (hasPromiseBeenCalled === false) {
            resolve(false);
            hasPromiseBeenCalled = true;
          }
          this.disconnectSocketInternal();
        };
      } catch (ex) {
        this.logInfo('Error in connectToSocket():', ex.message);
        if (hasPromiseBeenCalled === false) {
          resolve(false);
          hasPromiseBeenCalled = true;
        }
        this.disconnectSocketInternal();
      }
    });
    return promise;
  }

  /**
   * Sends the stop and watches the reported groupStatus until the machine
   * confirms it, resending at most once (see sanremo-stop-rules.ts). During a
   * reconnect the stop waits briefly for the connection.
   */
  public stopActualShot(onResend?: () => void): Promise<SanremoStopResult> {
    if (this.stopRequest) {
      return this.stopRequest.result;
    }
    if (
      this.httpStop &&
      Date.now() - this.httpStop.at < SANREMO_PENDING_STOP_MS
    ) {
      return this.httpStop.result;
    }
    const open = this.socket?.readyState === 1;
    const known = open && this.statusSinceOpen;
    if (
      !known &&
      this.startedMode !== undefined &&
      this.stopRoute() === 'key220'
    ) {
      return this.stopOverHttp(this.startedMode);
    }
    if (!open && !this.isReconnecting()) {
      this.logError('Stop not sent, socket is not open');
      return Promise.resolve('not_connected');
    }
    const route = this.stopRoute();
    //ID -> The actual running profile, groupStatus 0 would shut off the machine
    if (
      known &&
      !isSanremoShotShown(
        route,
        this.sanremoShotData.groupStatus,
        this.sanremoShotData.statusPhase,
      )
    ) {
      this.logInfo(
        `Stop not sent, groupStatus is ${this.sanremoShotData.groupStatus}`,
      );
      return Promise.resolve('not_running');
    }
    let resolve: (result: SanremoStopResult) => void;
    const result = new Promise<SanremoStopResult>((_resolve) => {
      resolve = _resolve;
    });
    this.appStoppedShot = true;
    this.stopRequest = {
      requestedAt: Date.now(),
      timer: setInterval(() => this.checkStop(), SANREMO_STOP_CHECK_MS),
      onResend,
      resolve,
      result,
    };
    if (known) {
      this.beginStopWatch(
        this.sanremoShotData.groupStatus,
        this.sanremoShotData.statusPhase,
      );
    } else {
      this.logInfo(
        `Stop requested while reconnecting, waiting up to ${SANREMO_PENDING_STOP_MS} ms for the first status`,
      );
    }
    return result;
  }

  /** Slots have no HTTP stop; a refusal or an unreachable machine counts as failed. */
  private stopOverHttp(mode: SanremoYOUMode): Promise<SanremoStopResult> {
    const pending = {
      at: Date.now(),
      result: this.api(
        this.getApiEndpointForMode(mode, 'stop'),
        parseSanremoAction,
      ).then(
        (): SanremoStopResult => {
          this.logInfo(`Stop sent over HTTP at ${new Date().toISOString()}`);
          if (this.httpStop === pending) {
            this.startedMode = undefined;
          }
          return 'sent_over_http';
        },
        (): SanremoStopResult => {
          // The next tap tries again: the shot may still run.
          if (this.httpStop === pending) {
            this.httpStop = undefined;
          }
          return 'failed';
        },
      ),
    };
    this.httpStop = pending;
    return pending.result;
  }

  private isReconnecting(): boolean {
    return (
      this.socket?.readyState === 0 ||
      (this.socket === undefined &&
        this.reconnectTries > 0 &&
        this.reconnectTries <= 10)
    );
  }

  private beginStopWatch(groupStatus: number, statusPhase: number) {
    const route = this.stopRoute();
    if (!this.sendStop(groupStatus, route)) {
      this.endStop('not_connected');
      return;
    }
    this.stopRequest.watch = {
      route,
      resent: false,
      sawEnd: false,
      groupStatus,
      statusPhase,
      startedAt: Date.now(),
    };
  }

  /** See sanremoStopRoute: cmd 3 never toggles a shot on again. */
  private stopRoute(): SanremoStopRoute {
    return sanremoStopRoute({
      youmodDetected: this.youmod().detected,
      wifiStop: youmodRevAtLeast(this.youmod(), YOUMOD_REV_WIFI_STOP),
      reference: this.currentReference(),
    });
  }

  /** Before the shot shows, a slot started just now already counts. */
  private currentReference(): SanremoShotReference {
    const slotPending =
      this.startedSlot !== undefined &&
      !(this.shotSeenAt >= this.startedSlot.at);
    return slotPending || this.shotReference.kind === 'unknown'
      ? sanremoShotReference({
          startedSlot: this.startedSlot,
          groupStatus: this.sanremoShotData.groupStatus,
          shotSeenAt: Date.now(),
        })
      : this.shotReference;
  }

  private sendStop(groupStatus: number, route: SanremoStopRoute): boolean {
    if (route === 'youmodWeightStop') {
      // A 245 that did not get through is no failed stop yet: the watch still waits for the end.
      this.youmodQueue.weightStop().then(
        () => this.logInfo(`Stop (245) sent at ${new Date().toISOString()}`),
        (error: unknown) =>
          this.logError(
            'Stop (245) could not be sent',
            error instanceof Error ? error.message : typeof error,
          ),
      );
      return true;
    }
    if (route === 'youmodStop') {
      const request = this.stopRequest;
      // Waits behind an upload; the queue refuses nothing else during a shot.
      this.youmodQueue.command({ kind: 'stop' }).then(
        () => this.logInfo(`Stop (cmd 3) sent at ${new Date().toISOString()}`),
        (error: unknown) => {
          this.logError(
            'Stop (cmd 3) could not be sent',
            error instanceof Error ? error.message : typeof error,
          );
          if (this.stopRequest === request) {
            this.endStop('failed');
          }
        },
      );
      return true;
    }
    // Key 220 for the shown program, or the YOUmod stop, which needs no keyTea write to finish first.
    try {
      this.socket.send(JSON.stringify(sanremoStopFrame(groupStatus)));
      this.logInfo(`Stop (${route}) sent at ${new Date().toISOString()}`);
      return true;
    } catch (ex) {
      this.logError('Stop could not be sent', ex?.message);
      return false;
    }
  }

  private noteStopAnswer(success: boolean) {
    const watch = this.stopRequest?.watch;
    if (!watch) {
      return;
    }
    this.logInfo(
      `Stop ${success ? 'acknowledged' : 'rejected'} after ${Date.now() - watch.startedAt} ms`,
    );
  }

  private watchStopStatus(
    groupStatus: number,
    counterVol: number,
    statusPhase: number,
  ) {
    const request = this.stopRequest;
    if (!request) {
      return;
    }
    if (!request.watch) {
      const waited = Date.now() - request.requestedAt;
      if (!isSanremoShotShown(this.stopRoute(), groupStatus, statusPhase)) {
        this.logInfo(
          `Reconnected after ${waited} ms, groupStatus is ${groupStatus}, stop not sent`,
        );
        this.endStop('not_running');
      } else {
        this.logInfo(`Reconnected after ${waited} ms, sending the stop`);
        this.beginStopWatch(groupStatus, statusPhase);
      }
      return;
    }
    const watch = request.watch;
    noteSanremoStopStatus(watch, groupStatus, counterVol, statusPhase);
    watch.statusAfterMs = Date.now() - watch.startedAt;
    if (
      !isSanremoShotShown(watch.route, groupStatus, statusPhase) &&
      !watch.sawEnd
    ) {
      watch.sawEnd = true;
      this.logInfo(
        `Machine reports ${groupStatus} after ${Date.now() - watch.startedAt} ms`,
      );
    }
    this.checkStop();
  }

  private checkStop() {
    const request = this.stopRequest;
    const watch = request?.watch;
    if (!watch) {
      if (
        request &&
        Date.now() - request.requestedAt >= SANREMO_PENDING_STOP_MS
      ) {
        this.logError(
          `Stop not sent, no status from the machine within ${SANREMO_PENDING_STOP_MS} ms`,
        );
        this.endStop('not_connected');
      }
      return;
    }
    const elapsed = Date.now() - watch.startedAt;
    const step = nextSanremoStopStep(watch, elapsed);
    if (step === 'wait') {
      return;
    }
    const reason = watch.sawEnd
      ? `shot restarted after it ended, ${elapsed} ms after the stop`
      : hasSanremoVolumeRestarted(watch)
        ? `shot restarted at volume ${watch.counterVol} after ${watch.maxRunningVol}, ${elapsed} ms after the stop`
        : isFreshSanremoStatus(watch)
          ? `still running ${watch.statusAfterMs} ms after the stop`
          : `no status from ${SANREMO_FRESH_STATUS_MS} ms after the stop, a second stop could start a new shot`;
    if (step === 'resend') {
      const route = sanremoResendRoute(watch.route);
      this.logInfo(
        `Stop not effective (${reason}, groupStatus ${watch.groupStatus}), resending (${route})`,
      );
      if (!this.sendStop(watch.groupStatus, route)) {
        this.endStop('failed');
        return;
      }
      Object.assign(watch, {
        route,
        resent: true,
        sawEnd: false,
        statusAfterMs: undefined,
        maxRunningVol: undefined,
        startedAt: Date.now(),
      });
      request.onResend?.();
      return;
    }
    if (step === 'confirmed') {
      this.logInfo(`Stop confirmed after ${elapsed} ms, no restart`);
    } else {
      this.logError(
        `Stop not confirmed (${reason}, groupStatus ${watch.groupStatus}), no further stop sent`,
      );
    }
    this.endStop(step);
  }

  private endStop(result: SanremoStopResult) {
    const request = this.stopRequest;
    if (!request) {
      return;
    }
    clearInterval(request.timer);
    this.stopRequest = undefined;
    if (result === 'not_running' || result === 'not_connected') {
      this.appStoppedShot = false;
    }
    // Its shot is over; a later one the machine starts itself is not stopped as this program.
    this.startedMode = undefined;
    request.resolve(result);
  }

  public async turnOnMachine() {
    try {
      const options = {
        url:
          this.getPreparation().connectedPreparationDevice.url +
          '/api/action/on',
      };

      const response: HttpResponse = await CapacitorHttp.get(options);
      const responseJSON = await response.data;
      return responseJSON.result;
    } catch (error) {
      this.logError('Error in turnOnMachine():', error);
      return false;
    }
  }

  public async turnOffMachine() {
    try {
      const options = {
        url:
          this.getPreparation().connectedPreparationDevice.url +
          '/api/action/standby',
      };

      const response: HttpResponse = await CapacitorHttp.get(options);
      const responseJSON = await response.data;
      return responseJSON.result;
    } catch (error) {
      this.logError('Error in turnOnMachine():', error);
      return false;
    }
  }

  public isConnected(): boolean {
    if (this.socket) {
      if (this.socket.readyState === 0 || this.socket.readyState === 1) {
        return true;
      } else {
        return false;
      }
    } else {
      if (this.reconnectTries <= 10) {
        //We're trying to reconnect again, so fake to be connected that long, else the reconnectTries will go up to 10.
        return true;
      }
      return false;
    }
  }

  public async getDoses(): Promise<{
    key1: number;
    key2: number;
    key3: number;
    keyTea: number;
  }> {
    try {
      const options = {
        url:
          this.getPreparation().connectedPreparationDevice.url + '/api/doses',
      };
      const response: HttpResponse = await CapacitorHttp.get(options);
      return response.data;
    } catch (error) {
      this.logError('Error in getDoses():', error);
      return null;
    }
  }

  public getIdInfo(): Promise<SanremoIdInfo> {
    return this.api(SANREMO_PATH.id, parseSanremoIdInfo);
  }

  public getApiTemperature(target: SanremoTemperatureTarget): Promise<number> {
    return this.api(sanremoTemperaturePath(target), (data) =>
      parseSanremoTemperature(data, target),
    );
  }

  public async setApiTemperature(
    target: SanremoTemperatureTarget,
    celsius: number,
  ): Promise<void> {
    await this.api(
      sanremoSetTemperaturePath(target, celsius),
      parseSanremoResult,
    );
  }

  public getSteamPressure(): Promise<number> {
    return this.api(SANREMO_PATH.steamPressure, parseSanremoSteamPressure);
  }

  public async setSteamPressure(bar: number): Promise<void> {
    await this.api(sanremoSetSteamPressurePath(bar), parseSanremoResult);
  }

  public getScheduler(): Promise<SanremoScheduler> {
    return this.api(SANREMO_PATH.scheduler, parseSanremoScheduler);
  }

  public setSchedulerEnabled(on: boolean): Promise<void> {
    return this.api(sanremoSchedulerSwitchPath(on), parseSanremoResult);
  }

  public async setSchedulerSlot(
    slot: number,
    value: SanremoSchedulerSlot,
  ): Promise<void> {
    if (this.isBrewing()) {
      throw new SanremoApiError('BREWING');
    }
    await this.api(
      sanremoSetSchedulerSlotPath(slot, value),
      parseSanremoResult,
    );
  }

  public getMachineName(): Promise<string> {
    return this.api(SANREMO_PATH.name, parseSanremoName);
  }

  public getCounters(): Promise<SanremoCounters> {
    return this.api(SANREMO_PATH.counters, parseSanremoCounters);
  }

  public paddle(action: 'start' | 'stop'): Promise<void> {
    return this.api(sanremoActionPath('pad', action), parseSanremoResult);
  }

  /**
   * Starts a slot of the custom firmware (cmd 2); place 1–16 is slot 0–15.
   * The shot that shows within 6 s belongs to this slot (sanremoShotReference).
   */
  public async startSlot(place: number): Promise<void> {
    this.requireYoumod();
    if (!Number.isInteger(place) || place < 1 || place > YOUMOD_UPLOAD_SLOTS) {
      throw new SanremoApiError('OUT_OF_RANGE', `place ${place}`);
    }
    const started = { slot: place, at: Date.now() };
    this.startedSlot = started;
    try {
      await this.youmodQueue.command({ kind: 'brewSlot', slot: place - 1 });
    } catch (error) {
      if (this.startedSlot === started) {
        this.startedSlot = undefined;
      }
      throw error;
    }
  }

  /** The profile of the latest shot: target, lag, stop and the brew follow it. */
  public getShotReference(): SanremoShotReference {
    return this.shotReference;
  }

  /** A shot shows with the first running phase after one without, and ends with the first without. */
  private noteShotStart(previousPhase: number, frame: SanremoShotData) {
    if (previousPhase && !frame.statusPhase) {
      this.shotEndedAt = Date.now();
    }
    if (previousPhase || !frame.statusPhase) {
      return;
    }
    this.shotSeenAt = Date.now();
    this.appStoppedShot = false;
    this.shotReference = sanremoShotReference({
      startedSlot: this.startedSlot,
      groupStatus: frame.groupStatus,
      shotSeenAt: this.shotSeenAt,
    });
  }

  /** The custom firmware has reported itself on this connection. */
  public isYoumodDetected(): boolean {
    return this.youmod().detected;
  }

  /** What YOUmod last reported: group temperature and energy mode. */
  public getYoumodState(): YoumodState {
    return this.youmod();
  }

  /** The socket has sent a status since it opened. */
  public hasStatus(): boolean {
    return this.statusSinceOpen;
  }

  /**
   * Tells YOUmod (Power rev 156+) with 246 that the app holds the target
   * weight: at once, then every 8 s while idle and `armed` says so; a 0 when
   * it lets go, once idle, until the machine took it or forgot the 246. Ends
   * with the disconnect; a failed write is only logged.
   */
  public holdWeightStop(armed: () => boolean): () => void {
    this.endHeartbeat();
    // A new hold queues its 246 behind a 0 still on its way.
    this.heartbeatWrite = undefined;
    const heartbeat = {
      armed,
      released: false,
      timer: setInterval(() => this.beat(), YOUMOD_HEARTBEAT_CHECK_MS),
    };
    this.heartbeat = heartbeat;
    this.beat();
    return () => {
      if (this.heartbeat === heartbeat) {
        heartbeat.armed = () => false;
        heartbeat.released = true;
        this.beat();
      }
    };
  }

  private beat() {
    const hold = this.heartbeat;
    const held = hold.armed();
    if (!held) {
      // The next hold starts with a heartbeat at once; a reconnect keeps the 8 s.
      this.lastHeartbeatAt = undefined;
    }
    if (
      this.armedSince &&
      Date.now() - this.armedSince.at >= YOUMOD_ARM_WINDOW_MS
    ) {
      this.armedSince = undefined;
    }
    if (hold.released && !this.armedSince) {
      this.endHeartbeat();
      return;
    }
    const step = youmodHoldStep({
      held,
      armable: youmodRevAtLeast(this.youmod(), YOUMOD_REV_WIFI_STOP),
      brewing: this.isBrewing(),
      uploading: this.youmodQueue.isUploading(),
      sending: this.heartbeatWrite !== undefined,
      armedOnMachine: this.armedSince !== undefined,
      sinceLastMs:
        this.lastHeartbeatAt === undefined
          ? undefined
          : Date.now() - this.lastHeartbeatAt,
      lastFailed: this.heartbeatFailed,
    });
    if (step !== 'none') {
      this.sendHeartbeat(step === 'heartbeat');
    }
  }

  private sendHeartbeat(arming: boolean) {
    if (arming) {
      this.lastHeartbeatAt = Date.now();
      this.armedSince = { at: this.lastHeartbeatAt };
    }
    const disarming = this.armedSince;
    const write = this.youmodQueue
      .heartbeat(arming)
      .then(
        () => {
          this.heartbeatFailed = false;
          if (!arming && this.armedSince === disarming) {
            this.armedSince = undefined;
          }
        },
        (error: unknown) => {
          this.heartbeatFailed = arming;
          this.logError(
            arming
              ? 'Heartbeat (246) could not be sent'
              : 'Disarm (0) could not be sent',
            error instanceof Error ? error.message : typeof error,
          );
        },
      )
      .finally(() => {
        if (this.heartbeatWrite === write) {
          this.heartbeatWrite = undefined;
        }
      });
    this.heartbeatWrite = write;
  }

  /** The machine arms only for a shot that starts after the 246; a hanging one holds the start 2 s at most. */
  private async afterHeartbeat(): Promise<void> {
    let timer: ReturnType<typeof setTimeout>;
    await Promise.race([
      this.heartbeatWrite,
      new Promise<void>(
        (resolve) => (timer = setTimeout(resolve, YOUMOD_COMMAND_TIMEOUT_MS)),
      ),
    ]);
    clearTimeout(timer);
  }

  private endHeartbeat() {
    if (this.heartbeat) {
      clearInterval(this.heartbeat.timer);
      this.heartbeat = undefined;
    }
  }

  /**
   * The cup weight of a shot BeanConqueror ended goes to YOUmod (Power rev
   * 158+) once the machine shows the end, at most once per shot; problems
   * are only logged.
   */
  public sendYoumodFinalWeight(grams: number): void {
    const sentForShot =
      this.shotSeenAt !== undefined && this.finalWeightShot === this.shotSeenAt;
    if (!this.youmod().detected || !this.appStoppedShot || sentForShot) {
      return;
    }
    try {
      encodeYoumodFinalWeight(grams);
    } catch {
      this.logInfo(`Final weight not sent: ${grams} g is out of range`);
      return;
    }
    this.finalWeightShot = this.shotSeenAt;
    this.finalWeight = {
      grams,
      requestedAt: Date.now(),
      shotSeenAt: this.shotSeenAt,
    };
    this.flushFinalWeight();
  }

  private flushFinalWeight() {
    const pending = this.finalWeight;
    if (!pending) {
      return;
    }
    const endedAt =
      this.shotEndedAt !== undefined &&
      this.shotEndedAt >= (pending.shotSeenAt ?? 0)
        ? this.shotEndedAt
        : pending.requestedAt;
    const step = youmodFinalWeightStep({
      powerRev: this.youmod().powerRev,
      brewing: this.isBrewing(),
      newShot: this.shotSeenAt !== pending.shotSeenAt,
      sinceEndMs: Date.now() - endedAt,
    });
    if (step === 'wait') {
      return;
    }
    this.finalWeight = undefined;
    if (step !== 'send' || !this.appStoppedShot) {
      // A stop that waited for a reconnect may have found the shot already ended.
      this.logInfo(
        `Final weight not sent: ${this.appStoppedShot ? step : 'notStopped'}`,
      );
      return;
    }
    this.youmodQueue.finalWeight(pending.grams).then(
      () => this.logInfo(`Final weight ${pending.grams} g sent`),
      (error: unknown) =>
        this.logError(
          'Final weight could not be sent',
          error instanceof Error ? error.message : typeof error,
        ),
    );
  }

  /** On the standard firmware keyTea is the hot water dose, so nothing is written before detection. */
  public async sendYoumodCommand(command: YoumodCommand): Promise<void> {
    this.requireYoumod();
    await this.youmodQueue.command(command);
  }

  /** Sent, not confirmed: the machine gives no answer to an upload. */
  public async uploadYoumodProfile(
    profile: SanremoProfile,
    slot: number,
    options?: YoumodUploadOptions,
  ): Promise<void> {
    this.requireYoumod();
    const problems = validateSanremoProfile(profile);
    if (problems.length > 0) {
      throw new SanremoApiError(
        'INVALID_PROFILE',
        problems.map((problem) => problem.code).join(', '),
      );
    }
    await this.youmodQueue.upload(encodeSanremoProfile(profile), slot, options);
  }

  private requireYoumod() {
    if (!this.youmod().detected) {
      throw new SanremoApiError('NOT_CUSTOM');
    }
  }

  /** A slot shot may report no program, only its running phase. */
  private isBrewing(): boolean {
    return (
      this.sanremoShotData.groupStatus !== 0 ||
      isSanremoShotShown(
        'youmodStop',
        this.sanremoShotData.groupStatus,
        this.sanremoShotData.statusPhase,
      )
    );
  }

  /** Logs the path and the error only; answers may hold the serial number or Wi-Fi data. */
  private api<T>(
    path: string,
    parse: (data: unknown) => T,
    timeoutMs?: number,
  ): Promise<T> {
    return sanremoGet(this.connectionURL, path, parse, timeoutMs).catch(
      (error: unknown) => {
        this.logError(
          `${path} failed:`,
          error instanceof Error ? error.message : typeof error,
        );
        throw error;
      },
    );
  }
}

export class SanremoYOUParams implements ISanremoYOUParams {
  public stopAtWeight: number = 0;
  public residualLagTime: number = 0.9;

  public residualLagTimeP1: number = 0.9;
  public residualLagTimeP2: number = 0.9;
  public residualLagTimeP3: number = 0.9;
  public residualLagTimeM: number = 0.9;
  public selectedMode: SanremoYOUMode = SanremoYOUMode.LISTENING;
  public slot?: number;

  public stopAtWeightP1: number = 0;
  public stopAtWeightP2: number = 0;
  public stopAtWeightP3: number = 0;
  public stopAtWeightM: number = 0;

  constructor() {
    this.residualLagTime = 0.9;
    this.residualLagTimeP1 = 0.9;
    this.residualLagTimeP2 = 0.9;
    this.residualLagTimeP3 = 0.9;
    this.residualLagTimeM = 0.9;

    this.selectedMode = SanremoYOUMode.LISTENING;
  }
}
