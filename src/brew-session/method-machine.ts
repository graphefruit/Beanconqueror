import { computed, signal, untracked } from '@angular/core';

import type { Preparation } from '../classes/preparation/preparation';
import type { PreparationDevice } from '../classes/preparationDevice/preparationDevice';
import { PreparationDeviceType } from '../enums/preparationDevice/preparationDeviceType';
import type { IPreparation } from '../interfaces/preparation/iPreparation';
import type { AskForAccess } from '../services/local-network-access.service';
import type { DeepReadonly } from '../stores/core/read-only';
import { sanremoLag } from '../stores/preparations/machine-rules';
import type { MachineConnection, MachineOfMethod } from './brew-session';
import { HeldMachine, type MachineSearch } from './held-machine';
import type { SharedMachines, WantedMachine } from './machines/machine-access';

type StoredMethod = DeepReadonly<IPreparation>;

/** What the machine of a method asks the app. */
export interface MethodMachineOptions {
  /** As it is stored now; undefined while none is chosen. Read from signals. */
  readonly method: () => StoredMethod | undefined;
  /** Its shots follow each other, so a program is stopped with the lag that it has learned. */
  readonly isSeries: boolean;
  /** The method with a driver for its machine; null where that has no address yet. */
  readonly driverOf: (method: Preparation) => PreparationDevice | null;
  /** The method as the drivers know it. */
  readonly toLegacy: (method: StoredMethod) => Preparation;
  readonly shared: SharedMachines;
  /**
   * Whether the app may talk to it. That can take a question to the user, which nobody needs any
   * more once it is not `wanted`.
   *
   * @param ask `always` where the user has just asked for the connection
   */
  readonly mayConnect: (
    wanted: WantedMachine,
    ask: AskForAccess,
    isWanted: () => boolean,
  ) => Promise<boolean>;
  readonly log: (message: string, error: unknown) => void;
}

/** The same method with the same kind of machine. Another address counts from the next search on. */
function hasSameMachine(
  one: StoredMethod | undefined,
  other: StoredMethod | undefined,
): boolean {
  return (
    one?.config.uuid === other?.config.uuid &&
    one?.connectedPreparationDevice.type ===
      other?.connectedPreparationDevice.type
  );
}

/**
 * The method as it is stored now, but with its machine where that was looked for: a driver asks
 * there, and a shot has to be stopped where it was started.
 */
function atAddressOf(before: StoredMethod, now: StoredMethod): StoredMethod {
  const { customParams } = now.connectedPreparationDevice;
  return {
    ...now,
    connectedPreparationDevice: {
      ...before.connectedPreparationDevice,
      customParams,
    },
  };
}

/**
 * The machine of the method that a screen shows. It is looked for once the method is chosen,
 * without a word to the user, held until another one is or the screen ends, and let go then.
 */
export class MethodMachine implements MachineOfMethod {
  private readonly held: HeldMachine;
  /**
   * The method whose machine is looked for or held, as it was stored when the last search began:
   * for a moment that of before.
   */
  private readonly followed = signal<StoredMethod | undefined>(undefined);
  private readonly isFollowed = computed(() =>
    hasSameMachine(this.followed(), this.options.method()),
  );

  public readonly moments$: MachineOfMethod['moments$'];
  public readonly connection = computed<MachineConnection | undefined>(() => {
    const method = this.options.method();
    const { type, customParams } = method?.connectedPreparationDevice ?? {};
    if (!type || type === PreparationDeviceType.NONE) {
      return undefined;
    }
    const held = this.isFollowed() ? this.held : undefined;
    return {
      type,
      connected: held?.connected(),
      driver: held?.driver(),
      lag: (program) =>
        sanremoLag(customParams ?? {}, program, this.options.isSeries),
    };
  });

  public readonly names = computed(() =>
    this.isFollowed() ? this.held.names() : undefined,
  );
  public readonly isOff = computed(
    () => this.isFollowed() && this.held.isOff(),
  );
  public readonly isLookedFor = computed(() => {
    const connection = this.connection();
    return (
      connection !== undefined &&
      (connection.connected === undefined || this.held.isLookedFor())
    );
  });

  constructor(private readonly options: MethodMachineOptions) {
    this.held = new HeldMachine(options.shared);
    this.moments$ = this.held.moments$;
  }

  /** To be called each time that the method is another one or was stored anew. */
  public follow(): void {
    const method = this.options.method();
    untracked(() => {
      const before = this.followed();
      if (!hasSameMachine(before, method)) {
        // Before the next one is named, or `connection` would show it with this driver for a moment.
        this.held.giveBack();
        void this.look(method, 'look');
      } else if (method) {
        this.held.useMethod(this.options.toLegacy(atAddressOf(before, method)));
      }
    });
  }

  public connectAgain(): void {
    untracked(() => {
      if (!this.isLookedFor()) {
        void this.look(this.options.method(), 'lookAgain');
      }
    });
  }

  /** The screen ends: nothing is asked or held any more. */
  public dispose(): void {
    this.held.dispose();
  }

  private async look(
    stored: StoredMethod | undefined,
    how: 'look' | 'lookAgain',
  ): Promise<void> {
    this.followed.set(stored);
    const method = stored && this.options.toLegacy(stored);
    const driver = method && this.options.driverOf(method);
    const wanted = driver && { method, driver };
    const search = wanted && this.held[how](wanted);
    if (!search) {
      this.held.giveBack();
      return;
    }
    try {
      const isAllowed = await this.options.mayConnect(
        wanted,
        how === 'look' ? 'unasked' : 'always',
        () => !search.isGivenBack,
      );
      await this.run(search, isAllowed);
    } catch (error) {
      this.options.log('The machine could not be connected', error);
      search.drop();
      search.settle();
    }
  }

  /** What a brew needs of the machine is there before it counts as connected. */
  private async run(search: MachineSearch, isAllowed: boolean): Promise<void> {
    const isThere = isAllowed && (await search.findInTime());
    if (search.isGivenBack) {
      return;
    }
    if (isThere) {
      search.take();
      await search
        .readInTime()
        .catch((error) =>
          this.options.log('The machine does not tell what it has', error),
        );
      if (search.isGivenBack) {
        return;
      }
    } else {
      search.giveUp();
    }
    search.settle(isThere);
    if (isThere) {
      this.held.tellReady();
    }
  }
}
