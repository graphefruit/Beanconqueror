import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import { IonToggle } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { MachineWrites } from '../machine-writes';

const API_VERSIONS = [
  { value: 'V1', label: 'PREPARATION_MACHINE_API_V1' },
  { value: 'V2', label: 'PREPARATION_MACHINE_API_V2' },
] as const;

/**
 * The part of the Xenia page below "Stop at weight": its API version and
 * whether its logs go into the note of a brew. Each change is stored at once.
 */
@Component({
  selector: 'app-machine-xenia-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IonToggle],
  styleUrl: './machine-section.scss',
  template: `
    <h2 class="bq-section-title" id="xenia-api">
      {{ 'PREPARATION_MACHINE_API_VERSION' | translate }}
    </h2>
    <div class="m-seg" role="radiogroup" aria-labelledby="xenia-api">
      @for (version of versions; track version.value) {
        <label>
          <input
            class="visually-hidden"
            type="radio"
            name="xenia-api"
            [value]="version.value"
            [checked]="apiVersion() === version.value"
            (change)="setApiVersion(version.value)"
          />
          {{ version.label | translate }}
        </label>
      }
    </div>
    <div class="m-card m-gap">
      <div class="m-row">
        <ion-toggle
          labelPlacement="start"
          justify="space-between"
          [checked]="logs()"
          (ionChange)="setLogs($event.detail.checked)"
        >
          <span class="m-texts">
            <span class="m-plain">{{
              'PREPARATION_MACHINE_LOGS' | translate
            }}</span>
            <span class="m-value">{{
              'PREPARATION_MACHINE_LOGS_HINT' | translate
            }}</span>
          </span>
        </ion-toggle>
      </div>
    </div>
  `,
})
export class MachineXeniaSectionComponent {
  private readonly writes = inject(MachineWrites);

  public readonly preparation = input.required<DeepReadonly<IPreparation>>();

  protected readonly versions = API_VERSIONS;
  private readonly params = computed(
    () =>
      (this.preparation().connectedPreparationDevice.customParams ??
        {}) as Record<string, unknown>,
  );
  // A Xenia without a stored version speaks the second API (completedConnection).
  protected readonly apiVersion = computed(() =>
    this.params().apiVersion === 'V1' ? 'V1' : 'V2',
  );
  protected readonly logs = computed(
    () => this.params().saveLogfilesFromMachine === true,
  );
  protected setApiVersion(version: string): void {
    void this.writes.param(this.preparation(), 'apiVersion', version);
  }

  protected setLogs(on: boolean): void {
    void this.writes.param(this.preparation(), 'saveLogfilesFromMachine', on);
  }
}
