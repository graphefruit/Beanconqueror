import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';

import { IonModalToken, NavController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { flashOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { DetailGroupComponent } from '../../../../components/ui/detail/detail-group.component';
import { OpenRowComponent } from '../../../../components/ui/open-row/open-row.component';
import { SwitchRowComponent } from '../../../../components/ui/switch-row/switch-row.component';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { StopEntry } from '../../../../stores/preparations/machine-rules';
import {
  programVolume,
  StopMode,
  XENIA_BREW_BY_WEIGHT_PARAM,
} from '../../../../stores/preparations/stop-weight-rules';
import {
  SanremoMachine,
  SanremoMachines,
} from '../../../../stores/sanremo/sanremo-machines.service';
import { MachineStops, ShownStop } from '../machine-stops';
import { MachineWrites } from '../machine-writes';

/**
 * Where a machine that the app stops itself stops, and the lag it counts in: for brews, with
 * what a new one starts from, and on a Sanremo YOU apart from that for the barista mode, which
 * keeps and learns values of its own. Each program is a row that opens its sheet. A Xenia
 * also says here whether its lag counts.
 */
@Component({
  selector: 'app-machine-stop-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    DetailGroupComponent,
    OpenRowComponent,
    SwitchRowComponent,
  ],
  styleUrl: './machine-section.scss',
  template: `
    @for (part of parts(); track part.mode) {
      @let isBrew = part.mode === 'brew';
      <app-detail-group
        rows
        [lined]="false"
        [attr.data-stops]="part.mode"
        [icon]="isBrew ? 'beanconqueror-nodo-kitchen-scale' : 'flash-outline'"
        [heading]="
          (isBrew ? 'MACHINE_STOP.TITLE' : 'PREPARATION_MACHINE_STOP_BARISTA')
            | translate
        "
      >
        @if (isBrew && sanremo()) {
          <!-- Apart from the heading for who hears both. -->
          <span bqTag class="tag">{{
            ' ' + ('MACHINE_STOP.TAG_BREW' | translate)
          }}</span>
        }
        <p class="intro">{{ introKey(part.mode) | translate }}</p>
        @if (isBrew) {
          <app-open-row
            controlId="machine-stop-start"
            [name]="'PREPARATION_MACHINE_STOP_START_SHORT' | translate"
            [value]="startKey() | translate"
            (opened)="chooseStart()"
          />
        }
        @for (stop of part.stops; track stop.entry.program) {
          <app-open-row
            [controlId]="'machine-stop-' + part.mode + stop.entry.program"
            [name]="stop.texts.name"
            [value]="stop.texts.value"
            [hint]="stop.texts.hint"
            [warning]="stop.texts.warn"
            [warningRoom]="
              keepsRoom() && mayWarn(stop.entry)
                ? ('PREPARATION_MACHINE_STOP_VOLUME_SMALL_SHORT' | translate)
                : ''
            "
            [said]="stop.texts.said"
            (opened)="open(stop)"
          />
        }
        @if (isBrew && countsLag() !== undefined) {
          <app-switch-row
            [name]="'MACHINE_STOP.BREW_BY_WEIGHT' | translate"
            [hint]="'MACHINE_STOP.COUNTS_LAG' | translate"
            [hintOff]="'MACHINE_STOP.IGNORES_LAG' | translate"
            [on]="countsLag()"
            (switched)="countLag($event)"
          />
        }
        @if (!isBrew && statistics()) {
          <app-open-row
            opens="page"
            [name]="'NAV_STATISTICS' | translate"
            [said]="'MACHINE_STOP.STATISTICS_SCREEN_READER' | translate"
            (opened)="openStatistics()"
          />
        }
      </app-detail-group>
    }
  `,
})
export class MachineStopSectionComponent {
  private readonly stops = inject(MachineStops);
  private readonly writes = inject(MachineWrites);
  private readonly machines = inject(SanremoMachines);
  private readonly navController = inject(NavController);
  private readonly destroyRef = inject(DestroyRef);
  private readonly hostModal = inject(IonModalToken, { optional: true });

  public readonly preparation = input.required<DeepReadonly<IPreparation>>();
  /** False while the phone keeps the app from the machine. */
  public readonly reachable = input(true);
  protected readonly sanremo = computed(
    () =>
      this.preparation().connectedPreparationDevice.type ===
      PreparationDeviceType.SANREMO_YOU,
  );
  protected readonly parts = computed(() =>
    this.stops.parts(this.preparation(), this.doses()),
  );
  /** Of a Xenia: whether the lag counts. */
  protected readonly countsLag = computed(
    () =>
      this.parts().find((part) => part.mode === 'brew')?.stops[0]?.entry
        .brewByWeight,
  );
  protected readonly startKey = computed(() =>
    this.stops.startKey(this.preparation()),
  );
  // Over the barista mode, its statistics are a tab of that mode already.
  protected readonly statistics = computed(
    () => this.sanremo() && !this.hostModal,
  );
  private readonly address = computed(
    () => this.preparation().connectedPreparationDevice.url,
  );
  /** What the Sanremo YOU answered last for its programs' volumes. */
  private readonly doses = computed(() => this.stops.dosesAt(this.address()));
  /**
   * The volumes were not known as the page opened: a warning about one comes only once the
   * machine answers, and must not push down what is below it.
   */
  protected readonly keepsRoom = signal(true);
  private readonly machine = signal<SanremoMachine | undefined>(undefined);
  private readonly isOnline = computed(
    () => this.machine()?.telemetry() !== undefined,
  );

  public constructor() {
    addIcons({ flashOutline });
    let connected: string | undefined;
    effect(() => {
      const address = this.address();
      if (!this.sanremo() || !this.reachable() || address === connected) {
        return;
      }
      connected = address;
      untracked(() => this.connect(address));
    });
    // At once, and again as the machine comes back: while it is away it does not answer.
    let asked: SanremoMachine | undefined;
    effect(() => {
      const machine = this.machine();
      if (machine && (this.isOnline() || machine !== asked)) {
        asked = machine;
        void this.readDoses(machine, untracked(this.address));
      }
    });
  }

  /** A new address is another machine. */
  private connect(address: string): void {
    this.keepsRoom.set(this.stops.dosesAt(address) === null);
    this.machine()?.release();
    this.machine.set(
      this.machines.use(this.preparation().config.uuid, this.destroyRef),
    );
  }

  /** The device logs a failure and answers null: what it said before stays. */
  private async readDoses(
    machine: SanremoMachine,
    address: string,
  ): Promise<void> {
    const doses = await machine.device.getDoses();
    if (doses) {
      this.stops.learnDoses(address, doses);
    }
  }

  /** It stops at a weight, and has a volume that may end its shot before. */
  protected mayWarn({ program, weight }: StopEntry): boolean {
    return this.sanremo() && weight > 0 && program !== 'M';
  }

  protected introKey(mode: StopMode): string {
    if (mode === 'barista') {
      return 'MACHINE_STOP.BARISTA_INTRO';
    }
    return this.sanremo()
      ? 'MACHINE_STOP.INTRO_PROGRAMS'
      : 'MACHINE_STOP.INTRO';
  }

  protected countLag(on: boolean): void {
    void this.writes.param(this.preparation(), XENIA_BREW_BY_WEIGHT_PARAM, on);
  }

  protected chooseStart(): void {
    void this.stops.chooseStart(this.preparation());
  }

  protected open(stop: ShownStop): void {
    const volume = this.sanremo()
      ? programVolume(this.doses(), stop.entry.program)
      : undefined;
    void this.stops.open(this.preparation(), stop, volume);
  }

  protected openStatistics(): void {
    void this.navController.navigateForward('/baristamode/statistics');
  }
}
