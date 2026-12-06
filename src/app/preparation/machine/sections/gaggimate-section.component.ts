import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import { IonIcon, IonToggle } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForwardOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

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
  imports: [TranslatePipe, IonIcon, IonToggle],
  styleUrl: './machine-section.scss',
  template: `
    <h2 class="bq-section-title">
      {{ 'PREPARATION_MACHINE_IMPORT' | translate }}
    </h2>
    <div class="m-card">
      <button
        type="button"
        class="m-navrow"
        aria-haspopup="dialog"
        (click)="chooseLatest()"
      >
        <span class="m-texts">
          <span class="m-label">{{
            'PREPARATION_MACHINE_LATEST_SHOTS' | translate
          }}</span>
        </span>
        <span class="m-choice">{{ latest() }}</span>
        <ion-icon
          [flipRtl]="true"
          name="chevron-forward-outline"
          aria-hidden="true"
        />
      </button>
    </div>
    <div class="m-card m-gap">
      @for (toggle of switches(); track toggle.param) {
        <div class="m-row">
          <ion-toggle
            labelPlacement="start"
            justify="space-between"
            [checked]="toggle.on"
            (ionChange)="set(toggle.param, $event.detail.checked)"
          >
            <span class="m-texts">
              <span class="m-plain">{{ toggle.label | translate }}</span>
              @if (toggle.hint) {
                <span class="m-value">{{ toggle.hint | translate }}</span>
              }
            </span>
          </ion-toggle>
        </div>
      }
    </div>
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
    addIcons({ chevronForwardOutline });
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
