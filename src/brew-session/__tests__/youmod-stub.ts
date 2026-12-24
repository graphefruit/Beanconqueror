import { SanremoStub } from './machine-stubs';

/** Values the app writes as the dose of the tea button, which is how it talks to this firmware. */
export const ESCAPE = 244;
export const WEIGHT_STOP = 245;
export const HOLDS_TARGET = 246;
export const HOLDS_NO_TARGET = 0;
/** After the escape: a command and its value. */
const BREW_SLOT = 2;
const STOP = 3;
export const teaDoses = (...values: readonly number[]) =>
  values.map((value) => `GET /api/doses/keyTea/${value}`);

/** Tags it reports in place of the tea dose while it stands. */
const GROUP_TEMPERATURE = 10_924;
const POWER_REVISION = 32_000;
/** From this revision on the button stops a shot over the socket at once, and starts none. */
const STOPS_OVER_SOCKET = 156;
const SOCKET_STOP_MS = 200;
const START_MS = 500;
const STOP_MS = 900;

/** A Sanremo YOU with the firmware YOUmod, which brews profiles from 16 places. */
export class YoumodStub extends SanremoStub {
  private readonly revision: number;
  private readonly placeReports: number;
  private tags = 0;
  private command: number[] = [];

  public constructor({
    revision = 158,
    placeReports = 1,
    ...sanremo
  }: ConstructorParameters<typeof SanremoStub>[0] & {
    revision?: number;
    /** The program it reports for a shot from a place: a wrong one, or none (0). */
    placeReports?: 0 | 1;
  } = {}) {
    super(sanremo);
    this.revision = revision;
    this.placeReports = placeReports;
  }

  /** Someone starts one of its places at the machine. */
  public pressPlace(): void {
    this.start(this.placeReports, 0);
  }

  protected override teaDose(): number {
    if (this.running()) {
      return super.teaDose();
    }
    this.tags++;
    return this.tags % 2 === 1
      ? GROUP_TEMPERATURE
      : POWER_REVISION + this.revision;
  }

  protected override takeTeaDose(value: number): void {
    if (this.command.length === 0 && value !== ESCAPE) {
      if (value === WEIGHT_STOP) {
        this.end(STOP_MS);
      }
      return;
    }
    this.command.push(value);
    if (this.command.length < 3) {
      return;
    }
    const [, command] = this.command;
    this.command = [];
    if (command === BREW_SLOT) {
      this.start(this.placeReports, START_MS);
    } else if (command === STOP) {
      this.end(STOP_MS);
    }
  }

  protected override pressButton(program: number): void {
    if (this.revision < STOPS_OVER_SOCKET) {
      super.pressButton(program);
    } else {
      this.end(SOCKET_STOP_MS);
    }
  }
}
