import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import { addIcons } from 'ionicons';
import { codeSlashOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { DetailGroupComponent } from '../../../../components/ui/detail/detail-group.component';
import { SegmentComponent } from '../../../../components/ui/segment/segment.component';
import { SwitchRowComponent } from '../../../../components/ui/switch-row/switch-row.component';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { MachineWrites } from '../machine-writes';

const API_VERSIONS = [
  { value: 'V1', label: 'PREPARATION_MACHINE_API_V1' },
  { value: 'V2', label: 'PREPARATION_MACHINE_API_V2' },
] as const;

/**
 * The part of the Xenia page below where it stops: its API version and
 * whether its logs go into the note of a brew. Each change is stored at once.
 */
@Component({
  selector: 'app-machine-xenia-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    DetailGroupComponent,
    SegmentComponent,
    SwitchRowComponent,
  ],
  styleUrl: './machine-section.scss',
  template: `
    <app-detail-group
      rows
      icon="code-slash-outline"
      [lined]="false"
      [heading]="'PREPARATION_MACHINE_API_VERSION' | translate"
    >
      <div class="choices">
        <app-segment
          label="PREPARATION_MACHINE_API_VERSION"
          [options]="versions"
          [value]="apiVersion()"
          (valueChange)="setApiVersion($event)"
        />
      </div>
      <app-switch-row
        [name]="'PREPARATION_MACHINE_LOGS' | translate"
        [hint]="'PREPARATION_MACHINE_LOGS_HINT' | translate"
        [on]="logs()"
        (switched)="setLogs($event)"
      />
    </app-detail-group>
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

  public constructor() {
    addIcons({ codeSlashOutline });
  }

  protected setApiVersion(version: string): void {
    void this.writes.param(this.preparation(), 'apiVersion', version);
  }

  protected setLogs(on: boolean): void {
    void this.writes.param(this.preparation(), 'saveLogfilesFromMachine', on);
  }
}
