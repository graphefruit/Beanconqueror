import {
  createEnvironmentInjector,
  EnvironmentInjector,
  runInInjectionContext,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import type { IConnectedPreparationDevice } from '../../interfaces/preparationDevices/iConnectedPreparationDevice';
import { PreparationCommands } from '../../stores/preparations/preparation-commands';
import { advance } from '../../test-utils/fake-clock';
import type { BrewMode } from '../brew-modes';
import { MachineConnections } from '../machine-connections.service';
import {
  BrewSurroundings,
  METHOD,
  OTHER_METHOD,
  storedData,
} from './brew-surroundings';
import { tapWire } from './fake-network';
import type { MachineStub } from './machine-stubs';

type AtHand = ReturnType<MachineConnections['of']>;

/** Longer than each search for a machine takes. */
const AFTERWARDS_MS = 40_000;

/**
 * A screen with the machine of a method, as a new one has it: it chooses methods and ends, and
 * asks and shows nothing. The app around it is the one that the brews of the specs have.
 */
export class ScreenWithMachine {
  public readonly around = new BrewSurroundings();
  public readonly method = signal<string | undefined>(METHOD);
  /** Each moment that was told, with how the machine stood in that turn. */
  public readonly told: string[] = [];
  /** No more moments come. */
  public hasEnded = false;
  public machine: AtHand;

  private readonly wire = tapWire();
  private seen = 0;
  private screen: EnvironmentInjector;
  private stubs: readonly MachineStub[];

  /** Opens it at the first of the methods with these machines; undefined for a method without one. */
  public async open(
    first: MachineStub | undefined,
    other?: MachineStub,
    mode?: Pick<BrewMode, 'shots'>,
  ): Promise<void> {
    this.stubs = [first, other].filter((stub) => stub !== undefined);
    await this.around.setUp(
      storedData({
        mode: 'form',
        style: PREPARATION_STYLE_TYPE.ESPRESSO,
        machine: first,
        otherMethod: { machine: other },
      }),
    );
    this.stubs.forEach((stub) => stub.install());
    this.screen = createEnvironmentInjector(
      [],
      TestBed.inject(EnvironmentInjector),
    );
    this.machine = runInInjectionContext(this.screen, () =>
      TestBed.inject(MachineConnections).of(this.method, mode),
    );
    this.machine.moments$.subscribe({
      next: ({ kind }) => this.told.push(`${kind}, ${this.stands()}`),
      complete: () => (this.hasEnded = true),
    });
  }

  /** What went over the wire since the last look. */
  public sent(): readonly string[] {
    const from = this.seen;
    this.seen = this.wire.length;
    return this.wire.slice(from);
  }

  /** The kind of the machine, whether it is connected, and whether a start would reach a driver. */
  public stands(): string {
    const connection = this.machine.connection();
    if (!connection) {
      return 'none';
    }
    const { type, connected, driver } = connection;
    const how =
      connected === undefined ? 'looked for' : connected ? 'there' : 'away';
    // Only the first search leaves open whether it is connected.
    const again =
      this.machine.isLookedFor() !== (connected === undefined)
        ? ' and looked for again'
        : '';
    return `${type} ${how}${again} ${driver ? 'with' : 'without'} driver`;
  }

  /** Chooses the other method, or the first one again; nothing follows from it in this turn. */
  public chooseOther(): void {
    this.method.update((uuid) => (uuid === METHOD ? OTHER_METHOD : METHOD));
  }

  /** The page of the machine stores something else of it. */
  public async store(
    different: Partial<IConnectedPreparationDevice>,
  ): Promise<void> {
    await TestBed.inject(PreparationCommands).saveConnectedDevice(
      METHOD,
      (device) => ({ ...device, ...different }),
    );
    await advance();
  }

  public end(): void {
    if (!this.screen.destroyed) {
      this.screen.destroy();
    }
  }

  /** Ends it as well where that has not happened yet. Returns what still goes on a while later. */
  public async close(): Promise<readonly string[]> {
    try {
      this.end();
      await advance(AFTERWARDS_MS);
      return this.around.running();
    } finally {
      this.stubs.forEach((stub) => stub.uninstall?.());
      this.around.tearDown();
    }
  }
}
