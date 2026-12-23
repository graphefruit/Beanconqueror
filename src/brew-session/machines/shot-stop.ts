import type { MachineStopResult } from './brew-machine';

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

  /**
   * It was asked for, whatever became of it. The app may start nothing of this
   * shot any more, as no second stop would follow.
   */
  public get asked(): boolean {
    return this.wanted;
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
}
