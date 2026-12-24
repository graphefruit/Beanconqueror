import { computed } from '@angular/core';

import type { MachineConnection } from './brew-session';
import type { BrewMachine, MachineListener } from './machines/brew-machine';
import { machineFor, type BrewAtMachine } from './machines/machine-for';
import { chosenMachine } from './rules/machine-capabilities';
import {
  shotStart,
  startAtMachine,
  type StartAtMachine,
  type StartCause,
} from './rules/start-rules';

/** What a link asks the brew; never while it is made, as the form fills itself in later. */
export interface MachineLinkOptions extends Omit<BrewAtMachine, 'barista'> {
  /** See MachineAtHand. */
  readonly connection: () => MachineConnection | undefined;
  /** It records one shot after the other, and each of them begins at the machine. */
  readonly barista: () => boolean;
  /** What the brew makes of the reports; asked for each time it begins to listen. */
  readonly listener: (
    machine: BrewMachine,
    resumed: boolean,
  ) => MachineListener;
  readonly log: (line: string) => void;
}

/**
 * The machine of one brew: the part that uses it, the start that the brew sends it, and
 * how long the brew listens to it. Nothing else in a brew does any of that.
 *
 * Another machine can be connected while the brew is open. Whoever runs the brew leaves
 * the one before as its driver is about to go, see MachineAtHand.
 */
export class MachineLink {
  /** As the rules ask for it: who starts the shot, who ends it, and what it measures. */
  public readonly chosen = computed(() =>
    chosenMachine(this.options.connection(), this.options.choice()),
  );

  private used:
    | { readonly driver: object; readonly part: BrewMachine | undefined }
    | undefined;
  private endListening: (() => void) | undefined;
  private sendsStart = false;
  private disposed = false;

  constructor(private readonly options: MachineLinkOptions) {}

  /**
   * What uses the connected machine, made anew for each driver. Undefined without one, and
   * for one whose shots are only imported.
   */
  public part(): BrewMachine | undefined {
    const { choice, connection, barista } = this.options;
    // Another method takes away what is chosen before its machine goes.
    const driver = choice() && connection()?.driver;
    if (!driver) {
      return undefined;
    }
    if (this.used?.driver !== driver) {
      const brew = { ...this.options, barista: barista() };
      this.used = { driver, part: machineFor(connection, brew) };
    }
    return this.used.part;
  }

  /**
   * What this start of the brew means at its machine. begin() sends it there, once scale
   * and sensors have begun.
   */
  public prepareStart(cause: StartCause): StartAtMachine {
    const start = startAtMachine(cause, shotStart(this.chosen()));
    this.sendsStart = start === 'sent';
    return start;
  }

  /** The app has started the shot of the brew, so whatever the machine reports is that one. */
  public get startSent(): boolean {
    return this.sendsStart;
  }

  /** The brew has begun. In the barista mode it listens already, as the shot has begun it. */
  public begin(): void {
    const machine = this.part();
    if (!machine || this.disposed) {
      return;
    }
    const { barista, log } = this.options;
    log(`Brew begun, start sent to its machine: ${this.startSent}`);
    // First the listening: YOUmod has to hear before the shot that the app stops it.
    if (!barista()) {
      this.listen();
    }
    if (this.startSent) {
      machine.start().catch((error) => log(`The shot did not start: ${error}`));
    }
  }

  /**
   * Listens until leave(), and only once however often it is called. A brew that is
   * `resumed` reads on: neither the machine nor its times begin anew.
   */
  public listen(resumed = false): void {
    this.leave();
    const machine = this.disposed ? undefined : this.part();
    this.endListening = machine?.listen(
      this.options.listener(machine, resumed),
      resumed,
    );
  }

  /** The barista mode hears its machine between two shots as well, as the next begins there. */
  public listenBetweenShots(): void {
    if (this.options.barista()) {
      this.listen();
    }
  }

  /** From then on the brew takes nothing more of what the machine reports. */
  public leave(): void {
    this.endListening?.();
    this.endListening = undefined;
  }

  /**
   * Stands for this one listening, undefined while there is none: what has waited for
   * something goes on only as long as it is the same.
   */
  public get listening(): object | undefined {
    return this.endListening;
  }

  /** The first drip fell that many seconds into the brew: a machine can have a script for it. */
  public firstDrip(seconds: number): void {
    this.part()
      ?.firstDrip?.(seconds)
      .catch((error) =>
        this.options.log(`The machine did not take the first drip: ${error}`),
      );
  }

  /** The brew is left: it starts no machine and listens to none any more, whatever is under way. */
  public dispose(): void {
    this.disposed = true;
    this.leave();
  }
}
