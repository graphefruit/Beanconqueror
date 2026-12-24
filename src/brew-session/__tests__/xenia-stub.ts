import { PreparationDeviceType } from '../../classes/preparationDevice';
import { PREPARATION_TYPES } from '../../enums/preparations/preparationTypes';
import type { BrewSessionDriver } from './brew-session-driver';
import { answerAt, jsonResponse, unreachable } from './fake-network';
import { Command, MachineStub } from './machine-stubs';

/** What the app asks a Xenia for. */
export const OVERVIEW = '/api/v2/overview';
export const SET_VALUES = '/api/v2/overview_single';
export const SCRIPTS = '/api/v2/scripts/list';
export const LOG = '/api/v2/log/messages';
const EXECUTE = '/api/v2/scripts/execute';
const STOP = '/api/v2/scripts/stop';
/** What it tells it to do. */
export const runScript = (id: number) => `POST ${EXECUTE} {"ID":${id}}`;
export const STOP_SCRIPT = `GET ${STOP}`;

async function chooseScript(
  driver: BrewSessionDriver,
  field: string,
  script: number,
): Promise<void> {
  const choice = [...document.querySelectorAll('ion-select')].find(
    ({ label }) => label === `PREPARATION_DEVICE.TYPE_XENIA.${field}`,
  );
  choice.value = script;
  choice.dispatchEvent(
    new CustomEvent('ionChange', { detail: { value: script } }),
  );
  await driver.wait(200);
}

/** Chooses in the form the script that "Start" runs; 0 for none. */
export const chooseStartScript = (driver: BrewSessionDriver, script: number) =>
  chooseScript(driver, 'PRESS_START_SCRIPT', script);

/** The one that runs at the weight; 0 for the stop. */
export const chooseScriptAtWeight = (
  driver: BrewSessionDriver,
  script: number,
) => chooseScript(driver, 'CHOOSE_SCRIPT_AT_WEIGHT', script);

const XENIA_URL = 'http://xenia.test';
/** MA_STATUS of a machine that is on, and of one that runs a script. */
const ON = 1;
const RUNS_SCRIPT = 3;

/** A Xenia, which runs its shots as scripts and never reports by itself. */
export class XeniaStub implements MachineStub {
  public readonly type = PREPARATION_TYPES.XENIA;
  public readonly connection: MachineStub['connection'];
  public readonly brewParams: MachineStub['brewParams'];
  public readonly received: Command[] = [];
  /** Each time the app read something of it. */
  public readonly asked: Command[] = [];
  /** It takes a script, but does not run it. */
  public ignoresScripts = false;
  /** Paths it answers with an error, and those it does not answer at all. */
  public readonly failing = new Set<string>();
  public readonly silent = new Set<string>();
  /** Milliseconds until an answer is there. */
  public answersAfter = 0;

  private readonly scripts: Readonly<Record<number, string>>;
  private readonly celsius: number;
  private readonly bar: (second: number) => number;
  private readonly log: object;
  private from: number | undefined;

  /** `start`, `firstDrip` and `atWeight` are the scripts chosen in the brew; 0 for none. */
  public constructor({
    start = 3,
    firstDrip = 0,
    atWeight = 0,
    grams = 0,
    brewByWeight = false,
    celsius = 93.4,
    bar = (second) => Math.min(9, second),
    scripts = { 3: 'Bloom', 4: 'Long pull', 5: 'Ramp down' },
    log = [],
    stored = {},
  }: {
    start?: number;
    firstDrip?: number;
    atWeight?: number;
    grams?: number;
    /** The lag of the machine counts in. */
    brewByWeight?: boolean;
    /** The temperature it is set to. */
    celsius?: number;
    /** What its script presses with in each second. */
    bar?: (second: number) => number;
    /** Those of its owner by id, beside the two it came with. */
    scripts?: Record<number, string>;
    /** What it has noted down of its shots. */
    log?: object;
    stored?: Record<string, unknown>;
  } = {}) {
    this.scripts = scripts;
    this.celsius = celsius;
    this.bar = bar;
    this.log = log;
    this.connection = {
      type: PreparationDeviceType.XENIA,
      url: XENIA_URL,
      customParams: stored,
    };
    this.brewParams = {
      scriptStartId: start,
      scriptAtFirstDripId: firstDrip,
      scriptAtWeightReachedId: atWeight,
      scriptAtWeightReachedNumber: grams,
      brew_by_weight_active: brewByWeight,
    };
  }

  public install(): void {
    answerAt(XENIA_URL, (path, request) => this.answer(path, request));
  }

  /** Its script is over. */
  public endShot(): void {
    this.from = undefined;
  }

  private async answer(path: string, request: RequestInit): Promise<Response> {
    if (this.answersAfter > 0) {
      await new Promise((resolve) => setTimeout(resolve, this.answersAfter));
    }
    const at = Date.now();
    if (path === EXECUTE || path === STOP) {
      const body = request.body ? ` ${request.body as string}` : '';
      this.received.push({ at, command: `${request.method} ${path}${body}` });
    } else {
      this.asked.push({ at, command: path });
    }
    if (this.silent.has(path)) {
      return unreachable();
    }
    if (this.failing.has(path)) {
      return jsonResponse({}, 500);
    }
    if (path === EXECUTE && !this.ignoresScripts) {
      this.from ??= at;
    } else if (path === STOP) {
      this.from = undefined;
    }
    return jsonResponse(this.values(path));
  }

  private values(path: string): object {
    switch (path) {
      case OVERVIEW:
        return {
          MA_STATUS: this.from === undefined ? ON : RUNS_SCRIPT,
          BG_SENS_TEMP_A: 92.7,
          PU_SENS_PRESS:
            this.from === undefined
              ? 0
              : this.bar((Date.now() - this.from) / 1000),
        };
      case SET_VALUES:
        return { BG_SET_TEMP: this.celsius };
      case SCRIPTS:
        return {
          index_list: Object.keys(this.scripts).map(Number),
          title_list: Object.values(this.scripts),
        };
      case LOG:
        return this.log;
      default:
        return {};
    }
  }
}
