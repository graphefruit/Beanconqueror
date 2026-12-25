import { computed, signal } from '@angular/core';

import {
  EMPTY,
  firstValueFrom,
  from,
  Subject,
  takeUntil,
  timeout,
  type Observable,
} from 'rxjs';

import type { Preparation } from '../classes/preparation/preparation';
import type { PreparationDevice } from '../classes/preparationDevice/preparationDevice';
import type { MachineMoment } from './brew-session';
import {
  accessTo,
  type MachineAccess,
  type SharedMachines,
  type WantedMachine,
} from './machines/machine-access';

/** How long a machine that has answered may take to tell what can be chosen at it. */
const LONGEST_READ_MS = 10_000;

/** Resolves undefined where it takes longer, or where nobody waits for it any more. */
const inTime = <T>(
  answer: Promise<T>,
  ms: number,
  end: Observable<void>,
): Promise<T | undefined> =>
  firstValueFrom(
    from(answer).pipe(
      timeout({ first: ms, with: () => EMPTY }),
      takeUntil(end),
    ),
    { defaultValue: undefined },
  );

/** Whoever holds the machine is told by its search. */
interface Holder {
  moment(moment: MachineMoment): void;
  reach(isThere: boolean): void;
}

/**
 * One search for a machine, and the machine that it has found. Another method can be chosen,
 * or the screen left, while it goes on: the machine was given back then, and an answer that
 * comes after that counts for nobody.
 */
export class MachineSearch {
  private readonly taken = signal<PreparationDevice | undefined>(undefined);
  private readonly reached = signal<boolean | undefined>(undefined);
  private readonly goesOn = signal(true);
  /** Undefined until the brew has the machine. */
  public readonly driver = this.taken.asReadonly();
  /** Undefined until settle(), see MachineConnection. */
  public readonly connected = this.reached.asReadonly();
  /** Until settle(), also where the brew has the machine already. */
  public readonly isLookedFor = this.goesOn.asReadonly();
  /** What it has told by settle(), and a Sanremo YOU after that; undefined while its driver does not know it. */
  public readonly names = computed(() =>
    this.reached() === undefined ? undefined : this.access.names?.(),
  );
  /** The brew has it, but it is switched off. */
  public readonly isOff = computed(
    () => this.taken() !== undefined && (this.access.isOff?.() ?? false),
  );
  private isOver = false;
  private readonly over = new Subject<void>();
  private readonly access: MachineAccess;

  constructor(
    private readonly wanted: WantedMachine,
    shared: SharedMachines,
    private readonly holder: Holder,
  ) {
    this.access = accessTo(wanted, shared, {
      lost: () => this.hear(false),
      back: () => this.hear(true),
    });
  }

  public get isGivenBack(): boolean {
    return this.isOver;
  }

  /** Resolves whether it answers. By then it can have been given back; one that was before is asked for nothing. */
  public find(): Promise<boolean> {
    return this.isOver ? Promise.resolve(false) : this.access.find();
  }

  /** As find(), but in vain as well where the machine takes too long for a brew that waits for it. */
  public async findInTime(): Promise<boolean> {
    const isThere = inTime(this.find(), this.access.longestSearch, this.over);
    return (await isThere) ?? false;
  }

  /**
   * It was looked for in vain, and nobody goes on with that. Only a driver that tells once the
   * machine is back may do so for a brew that has it already, as after a loss.
   */
  public giveUp(): void {
    const { stopTrying, tellsReach } = this.access;
    if (!this.isOver && !(this.taken() && tellsReach)) {
      stopTrying?.();
    }
  }

  /**
   * Asks the machine for what can be chosen at it: its scripts or profiles, which a start depends
   * on. Rejects where it does not tell them.
   */
  public async read(): Promise<void> {
    await this.access.read?.();
  }

  /** As read(), but a machine that takes too long for it is done without. */
  public readInTime(): Promise<void> {
    return inTime(this.read(), LONGEST_READ_MS, this.over);
  }

  /** See HeldMachine. */
  public useMethod(method: Preparation): void {
    this.access.driver.usePreparation(method);
  }

  /** It has answered, so the brew asks it from now on, if it does not do that already. */
  public take(): void {
    if (!this.taken()) {
      const { type } = this.wanted.method.connectedPreparationDevice;
      this.holder.moment({ kind: 'comes', type });
      this.taken.set(this.access.driver);
    }
  }

  /** The brew asks it from now on, though it has not answered yet. */
  public takeUnanswered(): void {
    this.taken.set(this.access.driver);
    this.reached.set(false);
  }

  /**
   * The search is over, with all that the form does around it: from now on `connected` says how
   * it went. The brew has the machine then if it `isThere`; after "Connect again" in any case.
   */
  public settle(isThere = this.taken() !== undefined): void {
    this.reached.set(isThere);
    this.goesOn.set(false);
  }

  /** The brew does not ask it any more, as it has failed in the middle of the search. */
  public drop(): void {
    this.taken.set(undefined);
  }

  public giveBack(): void {
    this.holder.moment({ kind: 'goes' });
    this.isOver = true;
    this.over.next();
    this.access.leave?.();
    this.taken.set(undefined);
  }

  /** Its driver has lost it, or has it again. As long as it is looked for, find() says the second. */
  private hear(isThere: boolean): void {
    if (this.isOver || (isThere && this.goesOn())) {
      return;
    }
    if (isThere) {
      this.settle();
    } else {
      this.reached.set(false);
    }
    this.holder.reach(isThere);
  }
}

/** The machine of an open brew, from the search for it on until it is given back; one at a time. */
export class HeldMachine {
  private readonly search = signal<MachineSearch | undefined>(undefined);
  private readonly moments = new Subject<MachineMoment>();
  private readonly reach = new Subject<boolean>();
  private isOver = false;
  /** See MachineAtHand. */
  public readonly moments$ = this.moments.asObservable();
  /** Whether a machine that was there can still be reached, each time that its driver notices a change. */
  public readonly reach$ = this.reach.asObservable();
  public readonly driver = computed(() => this.search()?.driver());
  /** Undefined while it is looked for, false where none is held. */
  public readonly connected = computed(() => {
    const search = this.search();
    return search ? search.connected() : false;
  });
  public readonly isLookedFor = computed(
    () => this.search()?.isLookedFor() ?? false,
  );
  /** What can be chosen at it, as far as its driver knows that now. */
  public readonly names = computed(() => this.search()?.names());
  public readonly isOff = computed(() => this.search()?.isOff() ?? false);

  constructor(private readonly shared: SharedMachines) {}

  /**
   * Holds the machine of another method in place of the one before. Nothing is asked of it yet.
   * After dispose() it holds none, which nobody would give back any more.
   */
  public look(wanted: WantedMachine): MachineSearch | undefined {
    if (this.isOver) {
      return undefined;
    }
    this.giveBack();
    const search = new MachineSearch(wanted, this.shared, {
      moment: (moment) => this.moments.next(moment),
      reach: (isThere) => this.reach.next(isThere),
    });
    this.search.set(search);
    return search;
  }

  /**
   * "Connect again": the brew has the new driver at once, as one that starts meanwhile asks it
   * for the shot and tells when that did not get through.
   */
  public lookAgain(wanted: WantedMachine): MachineSearch | undefined {
    const search = this.look(wanted);
    search?.takeUnanswered();
    return search;
  }

  /**
   * Its method as it is stored now: the driver reads the lag there. One that is still looked for
   * gets it as well, as the shots after that are stopped with it.
   */
  public useMethod(method: Preparation): void {
    this.search()?.useMethod(method);
  }

  /** A series of shots can listen to it, see MachineMoment. */
  public tellReady(): void {
    this.moments.next({ kind: 'ready' });
  }

  /** Also one that has never answered. */
  public giveBack(): void {
    this.search()?.giveBack();
    this.search.set(undefined);
  }

  /** Gives it back for good: whoever has held it has ended, whatever still goes on there. */
  public dispose(): void {
    this.giveBack();
    this.isOver = true;
    this.moments.complete();
    this.reach.complete();
  }
}
