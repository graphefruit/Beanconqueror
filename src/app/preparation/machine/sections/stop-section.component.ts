import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';

import { IonIcon, IonModalToken, NavController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForwardOutline, warningOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { programVolume } from '../../../../stores/preparations/stop-weight-rules';
import { SanremoMachines } from '../../../../stores/sanremo/sanremo-machines.service';
import { MachineStops, ShownStop } from '../machine-stops';

/**
 * "Stop at weight" of a machine the app stops itself:
 * the barista mode and new brews apart, each program a row with its weight
 * and lag that opens its sheet; for new brews also what they start from.
 * A Sanremo YOU adds the way to the statistics of its barista mode.
 */
@Component({
  selector: 'app-machine-stop-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IonIcon],
  styleUrl: './machine-section.scss',
  template: `
    <h2 class="bq-section-title">
      {{ 'PREPARATION_MACHINE_STOP_AT_WEIGHT' | translate }}
    </h2>
    @let apart = parts().length > 1;
    @for (part of parts(); track part.mode; let first = $first) {
      @if (apart) {
        <h3 class="m-part" [class.m-part-next]="!first">{{ part.title }}</h3>
      }
      <div class="m-card">
        @if (part.mode === 'brew') {
          <button
            type="button"
            class="m-navrow"
            aria-haspopup="dialog"
            (click)="chooseStart()"
          >
            <span class="m-texts">
              <span class="m-label">{{
                (apart
                  ? 'PREPARATION_MACHINE_STOP_START_SHORT'
                  : 'PREPARATION_MACHINE_STOP_START'
                ) | translate
              }}</span>
              <span class="m-value">{{ startKey() | translate }}</span>
            </span>
            <ion-icon
              [flipRtl]="true"
              name="chevron-forward-outline"
              aria-hidden="true"
            />
          </button>
        }
        @for (stop of part.stops; track stop.entry.program) {
          <button
            type="button"
            class="m-navrow"
            aria-haspopup="dialog"
            (click)="open(stop)"
          >
            <span class="m-texts">
              <span class="m-label"
                >{{ stop.texts.label }}
                @if (apart) {
                  <!-- Both parts have the same programs: the name says which. -->
                  <span class="visually-hidden">, {{ part.title }}</span>
                }
              </span>
              <span class="m-value">{{ stop.texts.value }}</span>
              @if (stop.texts.warn) {
                <!-- A line of its own, set off as in the sheet. -->
                <span class="m-value m-warn"
                  ><ion-icon name="warning-outline" aria-hidden="true" />{{
                    stop.texts.warn
                  }}</span
                >
              }
            </span>
            <ion-icon
              [flipRtl]="true"
              name="chevron-forward-outline"
              aria-hidden="true"
            />
          </button>
        }
      </div>
      @if (part.mode === 'barista' && statistics()) {
        <div class="m-card m-gap">
          <button type="button" class="m-navrow" (click)="openStatistics()">
            <span class="m-texts">
              <!-- Under "Barista mode", only "Statistics". -->
              <span class="m-label"
                >{{
                  (apart ? 'NAV_STATISTICS' : 'BARISTAMODE_STATISTICS.TITLE')
                    | translate
                }}
                @if (apart) {
                  <span class="visually-hidden">, {{ part.title }}</span>
                }
              </span>
            </span>
            <ion-icon
              [flipRtl]="true"
              name="chevron-forward-outline"
              aria-hidden="true"
            />
          </button>
        </div>
      }
    }
  `,
})
export class MachineStopSectionComponent {
  private readonly stops = inject(MachineStops);
  private readonly machines = inject(SanremoMachines);
  private readonly navController = inject(NavController);
  private readonly destroyRef = inject(DestroyRef);
  private readonly hostModal = inject(IonModalToken, { optional: true });

  public readonly preparation = input.required<DeepReadonly<IPreparation>>();
  /** False while the phone keeps the app from the machine. */
  public readonly reachable = input(true);
  private asked = false;

  private readonly sanremo = computed(
    () =>
      this.preparation().connectedPreparationDevice.type ===
      PreparationDeviceType.SANREMO_YOU,
  );
  protected readonly parts = computed(() =>
    this.stops.parts(this.preparation(), this.doses()),
  );
  protected readonly startKey = computed(() =>
    this.stops.startKey(this.preparation()),
  );
  // Over the barista mode, its statistics are a tab of that mode already.
  protected readonly statistics = computed(
    () => this.sanremo() && !this.hostModal,
  );
  /** What the Sanremo YOU answered for its programs' volumes; null when not. */
  private readonly doses = signal<unknown>(null);

  public constructor() {
    addIcons({ chevronForwardOutline, warningOutline });
    effect(() => this.askMachine());
  }

  /** Once: a machine that is away does not answer sooner when asked again. */
  private askMachine(): void {
    if (this.asked || !this.sanremo() || !this.reachable()) {
      return;
    }
    this.asked = true;
    const machine = this.machines.use(
      this.preparation().config.uuid,
      this.destroyRef,
    );
    // The device logs a failure and answers null; the sheet then has no volume.
    void machine?.device.getDoses().then((doses) => this.doses.set(doses));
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
