import type { MachineStopResult } from './brew-machine';

/**
 * The stop of one shot, for a machine that confirms none: it goes out once,
 * and again only after one that failed.
 */
export class ShotStop {
  private sent: Promise<MachineStopResult> | undefined;

  /** Sends it, or tells what becomes of the one that is sent. */
  public ask(
    send: () => Promise<MachineStopResult>,
  ): Promise<MachineStopResult> {
    this.sent ??= send().then((result) => {
      if (result === 'failed') {
        this.sent = undefined;
      }
      return result;
    });
    return this.sent;
  }
}
