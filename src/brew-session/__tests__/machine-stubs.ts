import Api from '@meticulous-home/espresso-api';

import { PreparationDeviceType } from '../../classes/preparationDevice';
import { Settings } from '../../classes/settings/settings';
import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { PREPARATION_TYPES } from '../../enums/preparations/preparationTypes';
import { BrewByWeightWebhookConfig } from '../../interfaces/settings/iSettings';
import {
  answerAt,
  jsonResponse,
  noteOnWire,
  unreachable,
} from './fake-network';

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
    /** Where it is: in the network, or a Bluetooth device. */
    readonly url?: string;
    readonly bluetoothId?: string;
    readonly customParams: Readonly<Record<string, unknown>>;
  };
  /** The machine settings a new brew takes from the brew before. */
  readonly brewParams: Readonly<Record<string, unknown>>;
  readonly received: readonly Command[];
  /** Takes the place of the network; its spies end with the test. */
  install(): void;
  /** Takes back at the end of the test what is no spy. */
  uninstall?(): void;
}

/** On the wire: a connection over which a machine reports is opened and closed, see tapWire(). */
export const OPENS_SOCKET = 'opens a socket';
export const CLOSES_SOCKET = 'closes the socket';

/** What the app sends a Sanremo YOU to start a program and to stop it. */
export const startOf = (button: 'p1' | 'p2' | 'p3' | 'man') =>
  `GET /api/action/${button}/start`;
export const stopOf = (program: number) =>
  `{"key":220,"id":${program},"value":0}`;
export const START_P1 = startOf('p1');
export const STOP_P1 = stopOf(1);
/** The same over HTTP, for a program the app started while it has no socket. */
export const STOP_P1_OVER_HTTP = 'GET /api/action/p1/stop';
/** What the app says about its shot. */
export const SHOT_STARTED = 'PREPARATION_DEVICE.TYPE_SANREMO_YOU.SHOT_STARTED';
export const SHOT_ENDED = 'PREPARATION_DEVICE.TYPE_SANREMO_YOU.SHOT_ENDED';
/** What it says once in a brew that loses its machine. */
export const INTERRUPTED = 'PREPARATION_DEVICE.CONNECTION_INTERRUPTED';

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
 * it stops a shot, but starts one where none runs, also in the moment in which
 * the machine has taken a stop and does not show it yet.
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
  /** Milliseconds until it answers over HTTP. */
  public answersAfter = 0;
  /** It is switched off, while its module in the network goes on. */
  public isOff = false;
  /** Takes a socket, but reports nothing over it. */
  public silent = false;
  /** The temperature of its boiler. */
  public celsius = 93;
  /** How often a socket was opened. */
  public connections = 0;
  /** How well it hears the network, in dBm; older versions do not tell. */
  public wifiSignal: number | undefined;

  private readonly bar: (second: number) => number;
  private takesSockets = true;
  /** What it has reported while the network holds it back; undefined while that gets through. */
  private heldBack: string[] | undefined;
  /** Millilitres of hot water of its tea button. */
  private hotWater = 40;
  private shot: SanremoShot | undefined;
  private volume = 0;
  private socket: Socket | undefined;

  public constructor({
    mode = SanremoYOUMode.PROFILE_P1_CONTROLLING,
    place,
    stopAtWeight = 0,
    bar = (second) => Math.min(9, Math.round(second * 30) / 10),
    stored = {},
  }: {
    mode?: SanremoYOUMode;
    /** Of the profile to brew, with SLOT_CONTROLLING. */
    place?: number;
    stopAtWeight?: number;
    /** What its shot presses with in each second. */
    bar?: (second: number) => number;
    /** What the machine page and the barista mode keep: weights and lags. */
    stored?: Record<string, unknown>;
  } = {}) {
    this.connection = {
      type: PreparationDeviceType.SANREMO_YOU,
      url: SANREMO_URL,
      customParams: stored,
    };
    this.brewParams = { selectedMode: mode, stopAtWeight, slot: place };
    this.bar = bar;
  }

  public install(): void {
    answerAt(SANREMO_URL, (path) => this.answer(path));
    const open = () => this.openSocket();
    // Called with `new`, which an arrow function does not take.
    spyOn(window, 'WebSocket').and.callFake(function () {
      return open();
    });
  }

  /** Someone presses the button of the program at the machine; 5 rinses, 6 is the paddle. */
  public pressProgram(program: 1 | 2 | 3 | 4 | 5 | 6): void {
    this.start(program, 0);
  }

  /** The machine ends the shot by itself, as at its volume. */
  public endShot(): void {
    if (this.shot) {
      this.shot.until = Date.now();
    }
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

  /** The network holds back what it reports, as a weak Wi-Fi does; what it is told gets through. */
  public holdReports(): void {
    this.heldBack = [];
  }

  /** What was held back arrives, one report after the other, the oldest first. */
  public releaseReports(): void {
    const oldest = this.heldBack?.shift();
    if (oldest === undefined || !this.socket) {
      this.heldBack = undefined;
      return;
    }
    this.tell(this.socket, oldest);
    setTimeout(() => this.releaseReports(), 40);
  }

  public get connected(): boolean {
    return this.socket?.readyState === 1;
  }

  /** It brews at this moment, whatever it reports. */
  public get brews(): boolean {
    return this.running() !== undefined;
  }

  private async answer(path: string): Promise<Response> {
    if (this.answersAfter > 0) {
      await new Promise((resolve) => setTimeout(resolve, this.answersAfter));
    }
    if (this.unreachable) {
      return unreachable();
    }
    const [, teaDose] = /^\/api\/doses\/keyTea\/(\d+)$/.exec(path) ?? [];
    if (teaDose) {
      this.note(`GET ${path}`);
      this.takeTeaDose(Number(teaDose));
    }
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
    return jsonResponse({
      status: this.isOff ? 0 : 1,
      result: true,
      doses: this.doses(),
    });
  }

  protected teaDose(): number {
    return this.hotWater;
  }

  protected takeTeaDose(value: number): void {
    this.hotWater = value;
  }

  private doses(): object {
    return { key1: 40, key2: 60, key3: 80, keyTea: this.teaDose() };
  }

  private openSocket(): WebSocket {
    this.connections++;
    noteOnWire(OPENS_SOCKET);
    if (this.heldBack) {
      // It is lost with the connection it was sent on.
      this.heldBack = [];
    }
    const socket: Socket = {
      readyState: 0,
      send: (data) => this.take(data as string),
      close: () => {
        noteOnWire(CLOSES_SOCKET);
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
    this.pressButton(id);
  }

  protected pressButton(program: number): void {
    // One that has taken its stop stands already, though it shows that only later.
    if (this.running()?.until === Infinity) {
      this.end(SANREMO_STOP_MS);
    } else {
      this.start(program, SANREMO_START_MS);
    }
  }

  private note(command: string): void {
    this.received.push({ at: Date.now(), command });
  }

  protected start(program: number, after: number): void {
    this.shot = { program, from: Date.now() + after, until: Infinity };
    this.volume = 0;
  }

  /** Takes a stop, which shows `after` milliseconds later. */
  protected end(after: number): void {
    if (this.shot && !this.ignoresStops) {
      this.shot.until = Math.min(this.shot.until, Date.now() + after);
    }
  }

  protected running(): SanremoShot | undefined {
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
    const status = JSON.stringify({
      wifiSignal: this.wifiSignal,
      status: this.isOff ? 0 : 1,
      groupStatus: shot?.program ?? 0,
      statusPhase: shot ? 1 : 0,
      counterVol: Math.round(this.volume),
      realtimeFlow: flow,
      pumpPress: shot ? Math.round(this.bar(seconds) * 10) : 0,
      tempBoilerCoffe: this.celsius,
      doses: this.doses(),
    });
    if (this.heldBack) {
      this.heldBack.push(status);
    } else if (!this.silent) {
      this.tell(socket, status);
    }
    setTimeout(() => this.report(socket), SANREMO_FRAME_MS);
  }

  private tell(socket: Partial<WebSocket>, data: string): void {
    socket.onmessage?.call(
      socket as WebSocket,
      new MessageEvent('message', { data }),
    );
  }
}

const METICULOUS_STATUS_MS = 100;
/** On the wire, see tapWire(). */
export const LISTS_PROFILES = 'lists the profiles';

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

/** What that shot leaves in the graph of a brew, see inNumbers(). */
export const METICULOUS_SHOT_IN_NUMBERS: Record<string, [number, number]> = {
  readAt: [300, 899990000],
  weightTime: [300, 877540.4],
  weight: [300, 903006],
  weightBefore: [300, 896228],
  smoothed: [300, 886339.2],
  raw: [300, 903006],
  flow: [300, 70181.667],
  flowPerSecond: [290, 61870],
  pressureTime: [300, 877540.4],
  pressure: [300, 330770],
};

/** A Meticulous with one profile; without a chosen one the app waits for the machine. */
export const aMeticulous = ({ chosen = true } = {}) =>
  new MeticulousStub({
    profiles: { a: 'Profile' },
    chosen: chosen ? 'a' : undefined,
  });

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

  /** Requests it answers with an error. */
  public readonly failing = new Set<'load' | 'start'>();
  /** Milliseconds until a profile is loaded. */
  public loadsFor = 0;
  /** Milliseconds until an attempt to connect is over, also one in vain. */
  public connectsAfter: number;
  /** How often the app opened a connection. */
  public connections = 0;

  private readonly profiles: readonly { id: string; name: string }[];
  private readonly flowTold: 0 | null | undefined;
  private unreachable: boolean;
  /** The profile the machine would brew with now. */
  private loaded: { id: string; name: string };
  /** Those of the connection that is open. */
  private listeners: MeticulousListeners | undefined;
  private socket: { disconnected: boolean } | undefined;
  private attempt: ReturnType<typeof setTimeout> | undefined;
  private nextStatus: ReturnType<typeof setTimeout> | undefined;
  private from: number | undefined;
  private grams = 0;

  public constructor({
    profiles,
    chosen = '',
    connectsAfter = 20,
    unreachable = false,
    flowTold,
  }: {
    /** Names by id; the first one is loaded when the app connects. */
    profiles: Record<string, string>;
    /** The profile the brew starts; without one the app waits for the machine. */
    chosen?: string;
    connectsAfter?: number;
    /** Nobody is at its address. */
    unreachable?: boolean;
    /** What it tells in place of the flow, where it does not measure that. */
    flowTold?: 0 | null;
  }) {
    this.connectsAfter = connectsAfter;
    this.unreachable = unreachable;
    this.flowTold = flowTold;
    this.profiles = Object.entries(profiles).map(([id, name]) => ({
      id,
      name,
    }));
    this.loaded = this.profiles[0];
    this.brewParams = { chosenProfileId: chosen };
  }

  public install(): void {
    spyOn(Api.prototype, 'getSocket').and.callFake(
      () => this.socket as unknown as ReturnType<Api['getSocket']>,
    );
    spyOn(Api.prototype, 'connectToSocket').and.callFake(() => {
      this.connections++;
      noteOnWire(OPENS_SOCKET);
      const listeners: MeticulousListeners = new Map();
      this.listeners = listeners;
      const socket = {
        disconnected: false,
        on: (event: string, listener: (data?: unknown) => void) =>
          listeners.set(event, listener),
      };
      this.socket = socket;
      this.attempt = setTimeout(() => {
        if (this.unreachable) {
          this.stayAway();
        } else {
          listeners.get('connect')?.();
          this.report(listeners);
        }
      }, this.connectsAfter);
    });
    spyOn(Api.prototype, 'disconnectSocket').and.callFake(() => {
      if (this.socket) {
        noteOnWire(CLOSES_SOCKET);
      }
      clearTimeout(this.attempt);
      clearTimeout(this.nextStatus);
      this.socket = undefined;
      this.listeners = undefined;
    });
    spyOn(Api.prototype, 'listProfiles').and.callFake(() => this.list());
    spyOn(Api.prototype, 'loadProfileByID').and.callFake(async (id) => {
      await this.receive(`load ${id}`);
      if (this.loadsFor > 0) {
        await new Promise((resolve) => setTimeout(resolve, this.loadsFor));
      }
      if (this.failing.has('load')) {
        throw new Error('Request failed with status code 404');
      }
      this.choose(id);
      return { data: this.loaded } as Awaited<
        ReturnType<Api['loadProfileByID']>
      >;
    });
    spyOn(Api.prototype, 'executeAction').and.callFake(async (action) => {
      await this.receive(action);
      if (this.failing.has('start')) {
        throw new Error('Request failed with status code 409');
      }
      this.brew();
      return {} as Awaited<ReturnType<Api['executeAction']>>;
    });
  }

  /** The app has not closed its connection. */
  public get connected(): boolean {
    return this.listeners !== undefined;
  }

  /** The connection breaks. Its client looks for the machine again by itself. */
  public loseConnection(): void {
    clearTimeout(this.nextStatus);
    if (this.socket) {
      this.socket.disconnected = true;
    }
    this.listeners?.get('disconnect')?.('transport close');
  }

  /** The client has found it again. */
  public connectAgain(): void {
    if (this.socket && this.listeners) {
      this.socket.disconnected = false;
      this.listeners.get('connect')?.();
      this.report(this.listeners);
    }
  }

  /** The client looked for it once more and did not find it. */
  public stayAway(): void {
    this.listeners?.get('connect_error')?.(new Error('xhr poll error'));
  }

  /** It is switched off, and the client has looked for it in vain. */
  public goAway(): void {
    this.unreachable = true;
    this.loseConnection();
    this.stayAway();
  }

  /** It is switched on again, but does not tell the app. */
  public comeBack(): void {
    this.unreachable = false;
  }

  /** Someone chooses a profile at the machine. */
  public choose(id: string): void {
    this.loaded = this.profiles.find((profile) => profile.id === id);
  }

  /** Something stands on its scale. */
  public put(grams: number): void {
    this.grams = grams;
  }

  /** The shot starts, by the app or at the machine. */
  public brew(): void {
    this.from = Date.now() + 1000;
    this.grams = 0;
  }

  private list(): ReturnType<Api['listProfiles']> {
    noteOnWire(LISTS_PROFILES);
    return Promise.resolve({ data: this.profiles } as unknown as Awaited<
      ReturnType<Api['listProfiles']>
    >);
  }

  private receive(command: string): Promise<void> {
    if (this.unreachable) {
      return Promise.reject(new Error('Network Error'));
    }
    this.received.push({ at: Date.now(), command });
    return Promise.resolve();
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
        g: this.flowTold === undefined ? flow : this.flowTold,
        t: 92,
      },
    });
    this.nextStatus = setTimeout(
      () => this.report(listeners),
      METICULOUS_STATUS_MS,
    );
  }
}

/**
 * A plug that a webhook switches off once the weight is enough, for a machine
 * the app cannot stop itself.
 */
export class PlugStub {
  /** How often the app called it. */
  public calls = 0;
  /** The webhook as it is stored. */
  public readonly webhook: BrewByWeightWebhookConfig;

  /** `different` is what differs from a webhook that is only switched on. */
  public constructor(
    targetWeight: number,
    different: Partial<BrewByWeightWebhookConfig> = {},
  ) {
    this.webhook = {
      ...new Settings().brew_by_weight_webhook,
      active: true,
      url: 'http://plug.test/off',
      defaultTargetWeight: targetWeight,
      ...different,
    };
  }

  public install(): void {
    answerAt(this.webhook.url, () => {
      this.calls++;
      return Promise.resolve(jsonResponse({}));
    });
  }
}
