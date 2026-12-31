import { Subscription, type Observable } from 'rxjs';

import type { LateMachineOptions, MachineListener } from './brew-machine';

/**
 * A brew that listens to a machine, from listen() until it calls the function
 * listen() returned. What runs for it ends with it, and what the machine
 * answers later is dropped.
 */
export class MachineListening {
  private readonly life = new Subscription();

  private constructor(public readonly listener: MachineListener) {}

  /** Begins one. The one before ends, so that no machine is polled twice. */
  public static inPlaceOf(
    before: MachineListening | undefined,
    listener: MachineListener,
  ): MachineListening {
    before?.end();
    return new MachineListening(listener);
  }

  public get ended(): boolean {
    return this.life.closed;
  }

  /** Who listens now: nobody once it is over, also when a report has just ended it. */
  public get current(): MachineListener | undefined {
    return this.ended ? undefined : this.listener;
  }

  /** A field and no method, as listen() hands it out. */
  public readonly end = (): void => this.life.unsubscribe();

  /** Takes what a stream brings until the end, such as the beats of a timer. */
  public follow<T>(stream$: Observable<T>, take: (value: T) => void): void {
    this.life.add(stream$.subscribe(take));
  }

  /** Gives back with the end what was lent for it. */
  public onEnd(giveBack: () => void): void {
    this.life.add(giveBack);
  }

  /** Takes an answer, unless it comes after the end. */
  public untilEnd<T>(take: (answer: T) => void): (answer: T) => void {
    return (answer) => {
      if (!this.ended) {
        take(answer);
      }
    };
  }
}

/**
 * Who hears what becomes of a start or a stop, also after the end: the brew that
 * has listened last, or who made the part as long as none has.
 */
export function hearerOf(
  last: MachineListening | undefined,
  maker: LateMachineOptions<unknown>,
): Pick<MachineListener, 'notice'> {
  return last?.listener ?? maker;
}
