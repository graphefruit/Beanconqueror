import { sleep } from '../../classes/devices/common/util';
import {
  SANREMO_STARTED_SLOT_MS,
  type SanremoShotReference,
} from '../../classes/preparationDevice/sanremo/sanremo-shot-reference';
import type {
  SanremoStopResult,
  SanremoYOUDevice,
} from '../../classes/preparationDevice/sanremo/sanremoYOUDevice';

/** How often the driver is asked again as long as the shot does not show. */
const ASK_AGAIN_MS = 100;

/** Stops a shot, but only one the machine shows. For each that begins it makes a new reference. */
export type SanremoStopDriver = Pick<
  SanremoYOUDevice,
  'stopActualShot' | 'getShotReference'
>;

/** A shot of the app, from its start on. */
class ExpectedShot {
  /** By then it shows, if it comes at all; Infinity while its start is under way. */
  public showsBy = Infinity;
  public readonly startIsThrough: Promise<void>;

  public constructor(
    start: Promise<void>,
    /** The one the driver has seen last by then. */
    public readonly shotBefore: SanremoShotReference,
  ) {
    const showsWithin = (ms: number) => {
      this.showsBy = Date.now() + ms;
    };
    this.startIsThrough = start.then(
      // For so long the driver, too, takes a shot for the one of a start.
      () => showsWithin(SANREMO_STARTED_SLOT_MS),
      () => showsWithin(0),
    );
  }
}

/**
 * The stop of a Sanremo YOU, also of a shot that does not show yet. The driver
 * sends nothing to a machine that stands, as the same command would start it.
 * After a start, though, the machine stands on for a moment, and the start
 * itself can wait in the driver for seconds. A stop that is asked for by then
 * waits for the shot, or the machine would begin to brew after the brew.
 */
export class SanremoStop {
  private shot: ExpectedShot | undefined;
  /** Aborted when the brew goes on: a stop that still waits is wanted no more. */
  private waiting = new AbortController();

  public constructor(private readonly driver: SanremoStopDriver) {}

  /** The app starts a shot. */
  public expectShot(start: Promise<void>): void {
    this.takeBack();
    this.shot = new ExpectedShot(start, this.driver.getShotReference());
  }

  /** The brew goes on, with its shot or with another one. */
  public takeBack(): void {
    this.waiting.abort();
    this.waiting = new AbortController();
  }

  /** Stops the shot, at once or as soon as it shows. */
  public async send(onResend: () => void): Promise<SanremoStopResult> {
    const { shot } = this;
    const { signal } = this.waiting;
    let result = await this.driver.stopActualShot(onResend);
    while (shot && this.mayStillShow(shot, result)) {
      // Without a connection it goes over HTTP, but only once the start is through.
      await (result === 'not_running'
        ? sleep(ASK_AGAIN_MS)
        : shot.startIsThrough);
      if (signal.aborted || Date.now() >= shot.showsBy) {
        return 'not_running';
      }
      result = await this.driver.stopActualShot(onResend);
    }
    return result;
  }

  /** Whether nothing was sent, and only because the shot does not show yet. */
  private mayStillShow(
    { shotBefore, showsBy }: ExpectedShot,
    result: SanremoStopResult,
  ): boolean {
    return result === 'not_running'
      ? this.driver.getShotReference() === shotBefore
      : showsBy === Infinity &&
          (result === 'not_connected' || result === 'aborted');
  }
}
