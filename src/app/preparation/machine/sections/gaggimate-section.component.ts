import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import { addIcons } from 'ionicons';
import { downloadOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { DetailGroupComponent } from '../../../../components/ui/detail/detail-group.component';
import { OpenRowComponent } from '../../../../components/ui/open-row/open-row.component';
import { SwitchRowComponent } from '../../../../components/ui/switch-row/switch-row.component';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { openChoice } from '../../../settings/group/open-choice';
import { MachineWrites } from '../machine-writes';

/** The counts offered for "Latest shots" (concept: pattern B, at most six). */
const LATEST_SHOTS = [1, 3, 5, 10];

const SWITCHES = [
  {
    param: 'confirmDuplicateImport',
    label: 'PREPARATION_MACHINE_ASK_DUPLICATES',
    hint: '',
  },
  {
    param: 'confirmBeanAdd',
    label: 'PREPARATION_MACHINE_ASK_NEW_BEAN',
    hint: '',
  },
  {
    param: 'useTargetTemperature',
    label: 'PREPARATION_MACHINE_TARGET_TEMPERATURE',
    hint: 'PREPARATION_MACHINE_TARGET_TEMPERATURE_HINT',
  },
  {
    param: 'writeBackNotes',
    label: 'PREPARATION_MACHINE_WRITE_BACK',
    hint: 'PREPARATION_MACHINE_WRITE_BACK_HINT',
  },
] as const;

/**
 * How shots of a GaggiMate are imported: how many of the latest, and what
 * is asked or taken over. Each change is stored at once.
 */
@Component({
  selector: 'app-machine-gaggimate-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    DetailGroupComponent,
    OpenRowComponent,
    SwitchRowComponent,
  ],
  styleUrl: './machine-section.scss',
  template: `
    <app-detail-group
      rows
      icon="download-outline"
      [heading]="'PREPARATION_MACHINE_IMPORT' | translate"
    >
      <app-open-row
        controlId="machine-latest-shots"
        [name]="'PREPARATION_MACHINE_LATEST_SHOTS' | translate"
        [value]="latest() + ''"
        (opened)="chooseLatest()"
      />
      @for (toggle of switches(); track toggle.param) {
        <app-switch-row
          [name]="toggle.label | translate"
          [hint]="toggle.hint ? (toggle.hint | translate) : ''"
          [on]="toggle.on"
          (switched)="set(toggle.param, $event)"
        />
      }
    </app-detail-group>
  `,
})
export class MachineGaggimateSectionComponent {
  private readonly writes = inject(MachineWrites);
  private readonly translate = inject(TranslateService);
  private readonly choose = openChoice();

  public readonly preparation = input.required<DeepReadonly<IPreparation>>();

  private readonly params = computed(
    () =>
      (this.preparation().connectedPreparationDevice.customParams ??
        {}) as Record<string, unknown>,
  );
  // The device imports one shot when none is set (gaggimateDevice.ts).
  protected readonly latest = computed(() => {
    const value = this.params().latestShotsToImport;
    return typeof value === 'number' && value > 0 ? value : 1;
  });
  protected readonly switches = computed(() =>
    SWITCHES.map((toggle) => ({
      ...toggle,
      on: this.params()[toggle.param] === true,
    })),
  );

  public constructor() {
    addIcons({ downloadOutline });
  }

  protected async chooseLatest(): Promise<void> {
    const current = this.latest();
    // A count stored before keeps its place among the choices.
    const counts = [...new Set([...LATEST_SHOTS, current])].sort(
      (a, b) => a - b,
    );
    const chosen = await this.choose(
      this.translate.instant('PREPARATION_MACHINE_LATEST_SHOTS') as string,
      counts.map((count) => ({ value: count, label: String(count) })),
      current,
    );
    if (chosen !== undefined && chosen !== current) {
      await this.writes.param(
        this.preparation(),
        'latestShotsToImport',
        chosen,
      );
    }
  }

  protected set(param: string, on: boolean): void {
    void this.writes.param(this.preparation(), param, on);
  }
}
