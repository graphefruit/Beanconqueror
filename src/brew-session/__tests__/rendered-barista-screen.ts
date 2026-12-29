import { advance } from '../../test-utils/fake-clock';
import { buttonsIn, tap } from '../../test-utils/tap';
import { typeInto } from '../../test-utils/type-into';
import type {
  BaristaScreen,
  Diagnosis,
  LastShot,
  Program,
} from './barista-screen';
import type { BrewSessionDriver } from './brew-session-driver';
import { findElement } from './find-element';

/** In the order of the numbers the machine reports, which start with 1. */
const PROGRAMS: readonly Program[] = ['P1', 'P2', 'P3', 'M'];
/** What the page calls them; before the first shot it has none of these names. */
const PROGRAM_OF_NAME = new Map<string, Program | undefined>([
  ['SANREMO_BREW.PROGRAM_P1', 'P1'],
  ['SANREMO_BREW.PROGRAM_P2', 'P2'],
  ['SANREMO_BREW.PROGRAM_P3', 'P3'],
  ['SANREMO_BREW.PROGRAM_MANUAL', 'M'],
  ['SANREMO_BREW.PROGRAM_UNKNOWN', undefined],
]);
const LOOK_FOR_SCALE = 'CONNECT_SCALE';
/** Longer than a long press takes, and than the app waits for the click of the lifted finger. */
const LONG_PRESS_MS = 600;

/** The number in a text such as "35.9g"; undefined in one such as "- ml". */
function numberIn(text: string): number | undefined {
  const [number] = /-?\d+(\.\d+)?/.exec(text) ?? [];
  return number === undefined ? undefined : Number(number);
}

/** Reads and uses the page of the barista mode as it is rendered. */
export class RenderedBaristaScreen implements BaristaScreen {
  public constructor(
    private readonly page: HTMLElement,
    private readonly driver: BrewSessionDriver,
  ) {}

  public connections(): ReturnType<BaristaScreen['connections']> {
    const connected = (device: string) =>
      this.find(
        `[aria-label^="${device}: "]`,
        `sign for "${device}"`,
      ).getAttribute('aria-label') === `${device}: CONNECTED`;
    return {
      machine: connected('PREPARATION_DEVICE_CONNECTION'),
      scale: connected('PAGE_SETTINGS_TAB_BLUETOOTH_SCALE'),
    };
  }

  public async connectMachineAgain(): Promise<void> {
    this.find(
      'ion-card[color=danger] ion-button',
      'button to connect the machine again',
    ).click();
    await advance();
  }

  public offersScale(): boolean {
    return buttonsIn(this.page).some(
      ({ button, name }) =>
        name === LOOK_FOR_SCALE && !button.closest('[hidden]'),
    );
  }

  public async lookForScale(): Promise<void> {
    tap(this.page, LOOK_FOR_SCALE);
    await advance();
  }

  public async openDeviceMenu(): Promise<void> {
    this.find(
      'ion-header app-header-button ion-button',
      'button for the devices',
    ).click();
    await advance();
  }

  public async weighOneOfTwoCups(): Promise<void> {
    this.find('ion-checkbox', 'box for one of two cups').click();
    await advance();
  }

  public weights(): ReturnType<BaristaScreen['weights']> {
    return ofEach((program) =>
      numberIn(String(this.tile(program).querySelector('ion-input').value)),
    );
  }

  public async typeWeight(program: Program, grams: number): Promise<void> {
    await typeInto(
      this.tile(program),
      'A11Y.STOP_AT_WEIGHT_FOR',
      String(grams),
    );
    await advance();
  }

  public volumes(): ReturnType<BaristaScreen['volumes']> {
    return ofEach((program) =>
      numberIn(
        this.tile(program).querySelector('.sanremo-ml-unit').textContent,
      ),
    );
  }

  public runningProgram(): Program | undefined {
    return PROGRAMS.find((program) =>
      this.tile(program).classList.contains('active'),
    );
  }

  public lastShot(): LastShot | undefined {
    const panel = this.find(
      '.brew-information-panel-barista',
      'panel of the last shot',
    );
    const name = panel.querySelector('h2 ion-chip').textContent.trim();
    if (!PROGRAM_OF_NAME.has(name)) {
      return undefined;
    }
    const value = (name: string) =>
      numberIn(
        [...panel.querySelectorAll('ion-card-header')]
          .find(
            (tile) =>
              tile.querySelector('.visually-hidden').textContent === name,
          )
          .querySelector('div').textContent,
      );
    return {
      program: PROGRAM_OF_NAME.get(name),
      grams: value('BREW_FLOW_WEIGHT'),
      gramsPerSecond: value('A11Y.FLOW_RATE_TILE'),
      seconds: value('BREW_DATA_TIME'),
      millilitres: value('BREW_DATA_BREW_BEVERAGE_QUANTITY'),
    };
  }

  public async toggleGraph(): Promise<void> {
    tap(this.page, 'A11Y.BARISTA_GRAPH');
    await advance();
  }

  public liveWeight(): string | undefined {
    const tiles = this.find('.brew-information-panel', 'values of the graph');
    return tiles.closest('[hidden]')
      ? undefined
      : tiles.querySelector('ion-card-header > div').textContent;
  }

  public async toggleDiagnosis(): Promise<void> {
    const machine = this.find(
      '[role=button][aria-label^=PREPARATION_DEVICE_CONNECTION]',
      'button of the machine',
    );
    machine.dispatchEvent(new Event('touchstart'));
    await this.driver.wait(LONG_PRESS_MS);
    machine.dispatchEvent(new Event('touchend'));
    await this.driver.wait(LONG_PRESS_MS);
  }

  public diagnosis(): Diagnosis | undefined {
    const card = [
      ...this.page.querySelectorAll<HTMLElement>('ion-content > ion-card'),
    ].find(({ textContent }) => textContent.includes('LAST_COMMUNICATION'));
    if (card.style.display === 'none') {
      return undefined;
    }
    const values = new Map(
      [...card.querySelectorAll('ion-col')].map(({ textContent }) => {
        const [, name, value] = /^\s*(.*?):\u00a0([^]*?)\s*$/.exec(textContent);
        return [name, value];
      }),
    );
    return {
      lastContact: values.get('LAST_COMMUNICATION'),
      temperature: values.get('BREW_TEMPERATURE_REALTIME'),
      pressure: values.get('BREW_PRESSURE_FLOW'),
      wifi: values.get('WIFI_SIGNAL_STRENGTH'),
      lags: ofEach((program) => values.get(program)),
    };
  }

  /** What belongs to one program: its weight and its volume. */
  private tile(program: Program): HTMLElement {
    return this.find(
      `#statusPhase${PROGRAMS.indexOf(program) + 1}`,
      `tile of ${program}`,
    );
  }

  private find(selector: string, what: string): HTMLElement {
    return findElement(this.page, selector, what);
  }
}

function ofEach<T>(read: (program: Program) => T): Record<Program, T> {
  return Object.fromEntries(
    PROGRAMS.map((program) => [program, read(program)]),
  ) as Record<Program, T>;
}
