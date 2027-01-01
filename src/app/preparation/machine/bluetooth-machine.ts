import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { Platform } from '@ionic/angular';

import { Subscription, timer } from 'rxjs';

import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { IConnectedPreparationDevice } from '../../../interfaces/preparationDevices/iConnectedPreparationDevice';
import {
  FoundMachine,
  MachineLink,
} from '../../../services/machine-link.service';
import {
  BluetoothValues,
  MachineReading,
  TEMPERATURE_MS,
} from '../../../services/move2-reading';
import { DeepReadonly } from '../../../stores/core/read-only';

type Method = DeepReadonly<IPreparation>;
type Connection = DeepReadonly<IConnectedPreparationDevice>;

/**
 * How it stands with the machine: `silent` is connected without a value,
 * `lost` was connected and is not any more.
 */
export type BluetoothMachineState =
  'none' | 'connecting' | 'connected' | 'silent' | 'failed' | 'lost';

/**
 * The connection of the wizard to a machine over Bluetooth. It only reads. The
 * machine is free again once it is let go, the wizard ends, or the app or the
 * page with the wizard is left; back there it connects anew. Nothing is stored here.
 */
@Injectable()
export class BluetoothMachine {
  private readonly link = inject(MachineLink);

  private readonly chosen = signal<FoundMachine | undefined>(undefined);
  private readonly now = signal<BluetoothMachineState>('none');
  private readonly reported = signal<BluetoothValues | undefined>(undefined);
  public readonly machine = this.chosen.asReadonly();
  public readonly state = this.now.asReadonly();
  /** What it reports now; undefined while it is not connected. */
  public readonly values = this.reported.asReadonly();

  /** It reports, but no temperature yet, which comes apart; stays so once it has come. */
  private readonly late = signal(false);
  public readonly isTemperatureLate = this.late.asReadonly();

  private reading?: Subscription;
  /** Connects to the chosen machine once more. */
  private again: () => void = () => undefined;
  private wasThere = false;
  /** What of it is out of sight; only with nothing of it the machine is connected. */
  private readonly away = new Set<'app' | 'page'>();
  private isInterrupted = false;

  public constructor() {
    const { pause, resume } = inject(Platform);
    pause.pipe(takeUntilDestroyed()).subscribe(() => this.leave('app'));
    resume.pipe(takeUntilDestroyed()).subscribe(() => this.comeBack('app'));
    inject(DestroyRef).onDestroy(() => this.rest());
  }

  /** The user looks at something else: the machine is free until they are back. */
  public leave(what: 'app' | 'page'): void {
    this.away.add(what);
    this.isInterrupted ||= !!this.reading;
    this.rest();
  }

  public comeBack(what: 'app' | 'page'): void {
    this.away.delete(what);
    if (this.isInterrupted && this.away.size === 0) {
      this.again();
    }
  }

  /** `connection` is what the method would store of this machine. */
  public connect(
    machine: FoundMachine,
    method: Method,
    connection: Connection,
  ): void {
    this.letGo();
    this.chosen.set(machine);
    this.again = () => {
      this.rest();
      this.reported.set(undefined);
      this.late.set(false);
      this.now.set('connecting');
      this.isInterrupted = this.away.size > 0;
      if (this.isInterrupted) {
        return;
      }
      // It can tell how it went before it has returned.
      const reading = new Subscription();
      this.reading = reading;
      reading.add(
        this.link
          .connectToRead(method, connection)
          .subscribe((told) => this.follow(told)),
      );
    };
    this.again();
  }

  /** "Try again", with the same machine. */
  public retry(): void {
    this.again();
  }

  /** It is no longer the one to connect. */
  public letGo(): void {
    this.rest();
    this.again = () => undefined;
    this.wasThere = false;
    this.isInterrupted = false;
    this.chosen.set(undefined);
    this.reported.set(undefined);
    this.now.set('none');
  }

  /** Lets go of the connection; what it has told last still stands. */
  public rest(): void {
    this.reading?.unsubscribe();
    this.reading = undefined;
  }

  private follow(told: MachineReading): void {
    switch (told.state) {
      case 'connecting':
      case 'linked':
        return;
      case 'connected':
        if (this.now() !== 'connected') {
          this.reading?.add(
            timer(TEMPERATURE_MS).subscribe(() =>
              this.late.set(this.reported()?.temperature === undefined),
            ),
          );
        }
        this.wasThere = true;
        this.reported.set(told.values);
        this.now.set('connected');
        return;
      default:
        this.rest();
        this.reported.set(undefined);
        // Once it was there the user has the right one, whatever it does now.
        this.now.set(
          this.wasThere
            ? 'lost'
            : told.state === 'silent'
              ? 'silent'
              : 'failed',
        );
    }
  }
}
