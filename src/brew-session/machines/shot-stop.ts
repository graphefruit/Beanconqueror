import type { MachineStopResult } from './brew-machine';

/** Later the next brew can have begun at the machine, and a stop of this one must not end its shot. */
const ONCE_MORE_WITHIN_MS = 10_000;

/** Whether a stop did not get through, or nobody knows: the machine may brew on. */
export function mayBrewOn(result: MachineStopResult): boolean {
  return (
    result === 'failed' ||
    result === 'notConnected' ||
    result === 'connectionLost'
  );
}

/**
 * The stop of one shot: it goes out once, and again only when the machine may
 * brew on after it.
 */
export class ShotStop {
  private sent: Promise<MachineStopResult> | undefined;
  private wanted = false;
  private over = false;

  /** It was asked for, whatever became of it. */
  public get asked(): boolean {
    return this.wanted;
  }

  /** It is on its way or has got through: nobody knows of a machine that brews on after it. */
  public get isSent(): boolean {
    return this.sent !== undefined;
  }

  /** Sends it, or tells what becomes of the one that is sent. */
  public ask(
    send: () => Promise<MachineStopResult>,
  ): Promise<MachineStopResult> {
    this.wanted = true;
    this.sent ??= send().then((result) => {
      if (mayBrewOn(result)) {
        this.sent = undefined;
      }
      return result;
    });
    return this.sent;
  }

  /**
   * As ask(). But one that is still under way may fail only after this call, and
   * then it goes out once more. Somebody may stop the machine by hand at the same
   * moment, so this is not for one that the same command starts.
   */
  public insist(
    send: () => Promise<MachineStopResult>,
  ): Promise<MachineStopResult> {
    if (this.sent === undefined) {
      return this.ask(send);
    }
    const until = Date.now() + ONCE_MORE_WITHIN_MS;
    return this.sent.then((result) =>
      mayBrewOn(result) && !this.over && Date.now() < until
        ? this.ask(send)
        : result,
    );
  }

  /** That of the next shot, or of this one once the brew goes on. Nothing of this one goes out any more. */
  public next(): ShotStop {
    this.over = true;
    return new ShotStop();
  }
}
