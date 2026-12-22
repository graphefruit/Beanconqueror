import Api from '@meticulous-home/espresso-api';

import { PreparationDeviceType } from '../../classes/preparationDevice';
import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { PREPARATION_TYPES } from '../../enums/preparations/preparationTypes';

/** A command with the time it reached the machine. */
export interface Command {
  readonly at: number;
  readonly command: string;
}

/**
 * A machine on the other end of the network. The app talks to it through its
 * real driver; only the transport is replaced, so what arrives here is what a
 * machine would get.
 */
export interface MachineStub {
  /** The method that is connected to the machine, as it is stored. */
  readonly type: PREPARATION_TYPES;
  readonly connection: {
    readonly type: PreparationDeviceType;
    readonly url: string;
    readonly customParams: Readonly<Record<string, unknown>>;
  };
  /** The machine settings a new brew takes from the brew before. */
  readonly brewParams: Readonly<Record<string, unknown>>;
  readonly received: readonly Command[];
  /** Takes the place of the network; its spies end with the test. */
  install(): void;
}

/** What the app sends a Sanremo YOU to start its first program, and to stop a program. */
export const START_P1 = 'GET /api/action/p1/start';
export const stopOf = (program: number) =>
  `{"key":220,"id":${program},"value":0}`;
export const STOP_P1 = stopOf(1);
/** What the app says about its shot. */
export const SHOT_STARTED = 'PREPARATION_DEVICE.TYPE_SANREMO_YOU.SHOT_STARTED';
export const SHOT_ENDED = 'PREPARATION_DEVICE.TYPE_SANREMO_YOU.SHOT_ENDED';

const SANREMO_URL = 'http://sanremo.test';
/** The module reports a changed value about three times a second. */
const SANREMO_FRAME_MS = 300;
/** A start and a stop show in the reports this long after the command. */
const SANREMO_START_MS = 500;
const SANREMO_STOP_MS = 900;

type Socket = Partial<WebSocket> & { readyState: number };

interface SanremoShot {
  readonly program: number;
  readonly from: number;
  until: number;
}

/**
 * A Sanremo YOU with the standard firmware. Key 220 works as its button does:
 * it stops a shot, but starts one where none runs.
 */
export class SanremoStub implements MachineStub {
  public readonly type = PREPARATION_TYPES.SANREMO_YOU;
  public readonly connection: MachineStub['connection'];
  public readonly brewParams: MachineStub['brewParams'];
  public readonly received: Command[] = [];
  /** Brews on after a stop, as a machine that did not take it. */
  public ignoresStops = false;
  /** Nobody answers its address over HTTP. */
  public unreachable = false;
  /** How well it hears the network, in dBm; older versions do not tell. */
  public wifiSignal: number | undefined;

  private takesSockets = true;
  private shot: SanremoShot | undefined;
  private volume = 0;
  private socket: Socket | undefined;

  public constructor({
    mode = SanremoYOUMode.PROFILE_P1_CONTROLLING,
    stopAtWeight = 0,
    stored = {},
  }: {
    mode?: SanremoYOUMode;
    stopAtWeight?: number;
    /** What the machine page and the barista mode keep: weights and lags. */
    stored?: Record<string, unknown>;
  } = {}) {
    this.connection = {
      type: PreparationDeviceType.SANREMO_YOU,
      url: SANREMO_URL,
      customParams: stored,
    };
    this.brewParams = { selectedMode: mode, stopAtWeight };
  }

  public install(): void {
    const network = window.fetch.bind(window);
    spyOn(window, 'fetch').and.callFake((url, init) =>
      typeof url === 'string' && url.startsWith(SANREMO_URL)
        ? this.answer(url)
        : network(url, init),
    );
    const open = () => this.openSocket();
    // Called with `new`, which an arrow function does not take.
    spyOn(window, 'WebSocket').and.callFake(function () {
      return open();
    });
  }

  /** Someone presses the button of the program at the machine. */
  public pressProgram(program: 1 | 2 | 3 | 4): void {
    this.start(program, 0);
  }

  /** The machine ends the shot by itself, as at its volume. */
  public endShot(): void {
    this.end(0);
  }

  /** The socket breaks, and no other opens until it takes them again. */
  public dropSocket(): void {
    this.takesSockets = false;
    if (this.socket) {
      this.breakSocket(this.socket);
    }
  }

  public takeSockets(): void {
    this.takesSockets = true;
  }

  public get connected(): boolean {
    return this.socket?.readyState === 1;
  }

  private answer(url: string): Promise<Response> {
    if (this.unreachable) {
      return Promise.reject(new TypeError('Failed to fetch'));
    }
    const path = url.slice(SANREMO_URL.length);
    const [, button, action] = /^\/api\/action\/(\w+)\/(\w+)$/.exec(path) ?? [];
    if (action) {
      this.note(`GET ${path}`);
      const program = ['p1', 'p2', 'p3', 'man'].indexOf(button) + 1;
      if (action === 'start') {
        this.start(program, SANREMO_START_MS);
      } else {
        this.end(SANREMO_STOP_MS);
      }
    }
    // Not a real Response, whose body is read over several tasks.
    return Promise.resolve({
      ok: true,
      status: 200,
      url,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: () => Promise.resolve({ status: 1, result: true }),
    } as Response);
  }

  private openSocket(): WebSocket {
    const socket: Socket = {
      readyState: 0,
      send: (data) => this.take(data as string),
      close: () => {
        // Another connection may have taken its place.
        if (this.socket === socket) {
          this.socket = undefined;
        }
      },
    };
    this.socket = socket;
    setTimeout(() => {
      if (this.socket !== socket) {
        return;
      }
      if (this.takesSockets) {
        socket.readyState = 1;
        socket.onopen?.call(socket as WebSocket, new Event('open'));
        this.report(socket);
      } else {
        this.breakSocket(socket);
      }
    }, 20);
    return socket as WebSocket;
  }

  private breakSocket(socket: Socket): void {
    socket.readyState = 3;
    socket.onclose?.call(socket as WebSocket, new CloseEvent('close'));
  }

  /** What the app sends over the socket; an empty object only keeps it open. */
  private take(data: string): void {
    const { key, id } = JSON.parse(data) as { key?: number; id?: number };
    if (key === undefined) {
      return;
    }
    this.note(data);
    if (this.running()) {
      if (!this.ignoresStops) {
        this.end(SANREMO_STOP_MS);
      }
    } else {
      this.start(id, SANREMO_START_MS);
    }
  }

  private note(command: string): void {
    this.received.push({ at: Date.now(), command });
  }

  private start(program: number, after: number): void {
    this.shot = { program, from: Date.now() + after, until: Infinity };
    this.volume = 0;
  }

  private end(after: number): void {
    if (this.shot) {
      this.shot.until = Math.min(this.shot.until, Date.now() + after);
    }
  }

  private running(): SanremoShot | undefined {
    const now = Date.now();
    return this.shot && this.shot.from <= now && now < this.shot.until
      ? this.shot
      : undefined;
  }

  /**
   * One status, and the next one a moment later while the connection lasts.
   * Pressure, flow and volume come times ten.
   */
  private report(socket: Partial<WebSocket>): void {
    if (this.socket !== socket) {
      return;
    }
    const shot = this.running();
    const seconds = shot ? (Date.now() - shot.from) / 1000 : 0;
    const flow = shot ? Math.min(25, Math.round(seconds * 5)) : 0;
    this.volume += (flow * SANREMO_FRAME_MS) / 1000;
    socket.onmessage?.call(
      socket as WebSocket,
      new MessageEvent('message', {
        data: JSON.stringify({
          wifiSignal: this.wifiSignal,
          status: 1,
          groupStatus: shot?.program ?? 0,
          statusPhase: shot ? 1 : 0,
          counterVol: Math.round(this.volume),
          realtimeFlow: flow,
          pumpPress: shot ? Math.min(90, Math.round(seconds * 30)) : 0,
          tempBoilerCoffe: 93,
          doses: { key1: 40, key2: 60, key3: 80 },
        }),
      }),
    );
    setTimeout(() => this.report(socket), SANREMO_FRAME_MS);
  }
}

const METICULOUS_STATUS_MS = 100;

/** What the app listens to on a connection to the Meticulous. */
type MeticulousListeners = Map<string, (data?: unknown) => void>;

/** A made up shot: seconds, bar, g/s; the coffee stops for four seconds in between. */
const METICULOUS_SHOT: readonly (readonly [
  until: number,
  bar: number,
  flow: number,
])[] = [
  [8, 3, 0],
  [18, 9, 2],
  [22, 2, 0],
  [30, 9, 2],
];

/** A Meticulous, which weighs with its own load cell and ends its shots itself. */
export class MeticulousStub implements MachineStub {
  public readonly type = PREPARATION_TYPES.METICULOUS;
  public readonly connection: MachineStub['connection'] = {
    type: PreparationDeviceType.METICULOUS,
    url: 'http://meticulous.test',
    customParams: {},
  };
  public readonly brewParams: MachineStub['brewParams'];
  public readonly received: Command[] = [];

  private readonly profiles: readonly { id: string; name: string }[];
  /** The profile the machine would brew with now. */
  private loaded: { id: string; name: string };
  /** Those of the connection that is open. */
  private listeners: MeticulousListeners | undefined;
  private from: number | undefined;
  private grams = 0;

  public constructor({
    profiles,
    chosen = '',
  }: {
    /** Names by id; the first one is loaded when the app connects. */
    profiles: Record<string, string>;
    /** The profile the brew starts; without one the app waits for the machine. */
    chosen?: string;
  }) {
    this.profiles = Object.entries(profiles).map(([id, name]) => ({
      id,
      name,
    }));
    this.loaded = this.profiles[0];
    this.brewParams = { chosenProfileId: chosen };
  }

  public install(): void {
    type Socket = ReturnType<Api['getSocket']>;
    let socket: object | undefined;
    spyOn(Api.prototype, 'getSocket').and.callFake(() => socket as Socket);
    spyOn(Api.prototype, 'connectToSocket').and.callFake(() => {
      const listeners: MeticulousListeners = new Map();
      this.listeners = listeners;
      socket = {
        disconnected: false,
        on: (event: string, listener: (data?: unknown) => void) =>
          listeners.set(event, listener),
      };
      setTimeout(() => {
        if (this.listeners === listeners) {
          listeners.get('connect')?.();
          this.report(listeners);
        }
      }, 20);
    });
    spyOn(Api.prototype, 'disconnectSocket').and.callFake(() => {
      socket = undefined;
      this.listeners = undefined;
    });
    spyOn(Api.prototype, 'listProfiles').and.resolveTo({
      data: this.profiles,
    } as unknown as Awaited<ReturnType<Api['listProfiles']>>);
    spyOn(Api.prototype, 'loadProfileByID').and.callFake((id) => {
      this.received.push({ at: Date.now(), command: `load ${id}` });
      this.choose(id);
      return Promise.resolve({
        data: this.loaded,
      } as Awaited<ReturnType<Api['loadProfileByID']>>);
    });
    spyOn(Api.prototype, 'executeAction').and.callFake((action) => {
      this.received.push({ at: Date.now(), command: action });
      this.brew();
      return Promise.resolve({} as Awaited<ReturnType<Api['executeAction']>>);
    });
  }

  /** Someone chooses a profile at the machine. */
  public choose(id: string): void {
    this.loaded = this.profiles.find((profile) => profile.id === id);
  }

  /** The shot starts, by the app or at the machine. */
  public brew(): void {
    this.from = Date.now() + 1000;
    this.grams = 0;
  }

  /** One status, and the next one a moment later while the connection lasts. */
  private report(listeners: MeticulousListeners): void {
    if (this.listeners !== listeners) {
      return;
    }
    const seconds =
      this.from === undefined ? -1 : (Date.now() - this.from) / 1000;
    const phase =
      seconds < 0
        ? undefined
        : METICULOUS_SHOT.find(([until]) => seconds < until);
    const [, bar, flow] = phase ?? [0, 0, 0];
    this.grams += (flow * METICULOUS_STATUS_MS) / 1000;
    listeners.get('status')?.({
      name: phase ? 'brewing' : 'idle',
      time: phase ? Math.round(seconds * 1000) : 0,
      extracting: phase !== undefined,
      loaded_profile: this.loaded.name,
      id: this.loaded.id,
      sensors: {
        p: bar,
        f: flow,
        w: Math.round(this.grams * 10) / 10,
        g: flow,
        t: 92,
      },
    });
    setTimeout(() => this.report(listeners), METICULOUS_STATUS_MS);
  }
}
