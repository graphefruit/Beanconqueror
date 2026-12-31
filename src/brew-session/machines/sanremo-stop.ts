import { sleep } from '../../classes/devices/common/util';
import {
  SANREMO_STARTED_SLOT_MS,
  type SanremoShotReference,
} from '../../classes/preparationDevice/sanremo/sanremo-shot-reference';
import { SANREMO_FRESH_STATUS_MS } from '../../classes/preparationDevice/sanremo/sanremo-stop-rules';
import type {
  SanremoStopResult,
  SanremoYOUDevice,
} from '../../classes/preparationDevice/sanremo/sanremoYOUDevice';

/** How often the driver is asked again as long as the shot does not show, or nothing is reported. */
const ASK_AGAIN_MS = 100;

/**
 * Stops a shot, but only one the last status shows. It makes a new reference
 * for each shot that begins, and a new object of each status.
 */
export type SanremoStopDriver = Pick<
  SanremoYOUDevice,
  'stopActualShot' | 'getShotReference' | 'getActualShotData' | 'hasStatus'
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
 *
 * A second stop is as dangerous after one that was not confirmed: the machine
 * may have taken that, while the last status, from before a break in the
 * connection, still shows the shot. So it waits until the machine has shown
 * what became of the first.
 */
export class SanremoStop {
  private shot: ExpectedShot | undefined;
  /** Aborted when the brew goes on: a stop that still waits is wanted no more. */
  private waiting = new AbortController();
  /** Resolves once a stop that was not confirmed would show if the machine took it. */
  private unconfirmed: Promise<void> | undefined;
  private watched: Promise<unknown> | undefined;

  public constructor(private readonly driver: SanremoStopDriver) {}

  /**
   * Resolves once the driver has done with the stop that it watches; undefined while it
   * watches none. A shot that begins before that looks to it like the one it has stopped,
   * running again, and it stops that as well.
   *
   * That is not so for a stop which still waits here, until the shot shows or the machine
   * has reported anew. The driver knows nothing of it, and expectShot() takes it back: the
   * next shot is safe from it, though its start can reach a machine that brews.
   */
  public get underWatch(): Promise<unknown> | undefined {
    return this.watched;
  }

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

  /** Stops the shot, as soon as that is known to do no harm. */
  public async send(onResend: () => void): Promise<SanremoStopResult> {
    const { signal } = this.waiting;
    if (this.unconfirmed !== undefined) {
      await this.unconfirmed;
      if (signal.aborted) {
        return 'not_running';
      }
    }
    const result = await this.stopOnceShown(onResend, signal);
    if (result === 'failed' || result === 'connection_lost') {
      this.unconfirmed = this.untilItWouldShow();
    }
    return result;
  }

  /**
   * Stops a shot whose coffee has run dry. That is what one looks like as well that
   * the machine has ended by itself, and nobody is there who has asked for the stop.
   * So a status from before counts for nothing: it may show a shot that is over.
   */
  public async sendIfItBrewsOn(
    onResend: () => void,
  ): Promise<SanremoStopResult> {
    const { signal } = this.waiting;
    const shot = this.driver.getShotReference();
    await this.untilItWouldShow();
    return signal.aborted || this.driver.getShotReference() !== shot
      ? 'not_running'
      : this.send(onResend);
  }

  /** At once, or as soon as the shot of a start shows. */
  private async stopOnceShown(
    onResend: () => void,
    signal: AbortSignal,
  ): Promise<SanremoStopResult> {
    const { shot } = this;
    let result = await this.askDriver(onResend);
    while (shot && this.mayStillShow(shot, result)) {
      // Without a connection it goes over HTTP, but only once the start is through.
      await (result === 'not_running'
        ? sleep(ASK_AGAIN_MS)
        : shot.startIsThrough);
      if (signal.aborted || Date.now() >= shot.showsBy) {
        return 'not_running';
      }
      result = await this.askDriver(onResend);
    }
    return result;
  }

  private askDriver(onResend: () => void): Promise<SanremoStopResult> {
    const result = this.driver.stopActualShot(onResend);
    this.watched = result;
    void result.then(() => {
      if (this.watched === result) {
        this.watched = undefined;
      }
    });
    return result;
  }

  /**
   * Until the machine has reported again for a moment. What comes first may have
   * been held up on its way, and be older than this call. Where its connection
   * is away, the driver stops it another way, or waits for the next one itself.
   */
  private async untilItWouldShow(): Promise<void> {
    const before = this.driver.getActualShotData();
    while (
      this.driver.hasStatus() &&
      this.driver.getActualShotData() === before
    ) {
      await sleep(ASK_AGAIN_MS);
    }
    await sleep(SANREMO_FRESH_STATUS_MS);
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
