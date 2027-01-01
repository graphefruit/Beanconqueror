import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';

import { addIcons } from 'ionicons';
import { informationCircleOutline, linkOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { BusyMarkComponent } from '../../../components/ui/busy-mark/busy-mark.component';
import { CellComponent } from '../../../components/ui/cell/cell.component';
import { DetailGroupComponent } from '../../../components/ui/detail/detail-group.component';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { IConnectedPreparationDevice } from '../../../interfaces/preparationDevices/iConnectedPreparationDevice';
import { LocalNetworkAccess } from '../../../services/local-network-access.service';
import {
  MachineAnswer,
  MachineLink,
} from '../../../services/machine-link.service';
import { DeepReadonly } from '../../../stores/core/read-only';
import { addressProblem } from '../../../stores/preparations/machine-rules';
import {
  normalizeDeviceUrl,
  shownAddress,
} from '../../../stores/preparations/preparation-device-rules';
import { MachineProblemComponent } from './machine-problem.component';

type Status = 'idle' | 'checking' | 'incomplete' | Exclude<MachineAnswer, 'ok'>;

/** An address to take. One that did not answer is only taken where the user wants it all the same. */
export interface TakenAddress {
  readonly url: string;
  readonly answered: boolean;
  /** What the machine there calls itself, where the search has found it. */
  readonly name?: string;
}

interface Problem {
  readonly title: string;
  readonly text: string;
  readonly action?: string;
}

const PROBLEMS: Partial<Record<Status, Problem>> = {
  incomplete: {
    title: 'PREPARATION_MACHINE_ERROR_ADDRESS_TITLE',
    text: 'PREPARATION_MACHINE_ERROR_ADDRESS_TEXT',
  },
  timeout: {
    title: 'PREPARATION_MACHINE_ERROR_TIMEOUT_TITLE',
    text: 'PREPARATION_MACHINE_ERROR_TIMEOUT_TEXT',
    action: 'PREPARATION_MACHINE_CHECK_AGAIN',
  },
  failed: {
    title: 'PREPARATION_MACHINE_ERROR_FAILED_TITLE',
    text: 'PREPARATION_MACHINE_ERROR_TIMEOUT_TEXT',
    action: 'PREPARATION_MACHINE_CHECK_AGAIN',
  },
  blocked: {
    title: 'LOCAL_NETWORK_REFUSED_TITLE',
    text: 'LOCAL_NETWORK_REFUSED_TEXT',
    action: 'SCAN_OPEN_SETTINGS',
  },
};

/**
 * The address of a machine on the Wi-Fi, checked before it is taken: the
 * field, a line while the machine is asked, and what went wrong. The parent
 * starts the check with its main button; an address that does not answer can
 * still be taken. With a `heading` it comes in cards, else as parts of a sheet.
 */
@Component({
  selector: 'app-machine-address',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    TranslatePipe,
    BusyMarkComponent,
    CellComponent,
    DetailGroupComponent,
    MachineProblemComponent,
  ],
  styleUrl: './machine-address.component.scss',
  template: `
    @if (heading(); as heading) {
      <app-detail-group [heading]="heading | translate" icon="link-outline">
        <ng-container [ngTemplateOutlet]="field" />
      </app-detail-group>
      @if (problem()) {
        <app-detail-group
          [heading]="'PREPARATION_MACHINE_CHECK' | translate"
          icon="information-circle-outline"
        >
          <ng-container [ngTemplateOutlet]="wrong" />
        </app-detail-group>
      }
    } @else {
      <ng-container [ngTemplateOutlet]="field" />
      <ng-container [ngTemplateOutlet]="wrong" />
    }

    <ng-template #field>
      <app-cell
        label="PREPARATION_MACHINE_ADDRESS_LABEL"
        kind="url"
        [literal]="true"
        enterKeyHint="done"
        [placeholder]="'PREPARATION_MACHINE_ADDRESS_PLACEHOLDER' | translate"
        [value]="url()"
        (valueChange)="typed($event)"
        (keydown.enter)="check()"
      />
      <p class="hint">{{ 'PREPARATION_MACHINE_SAME_WIFI' | translate }}</p>
      <div role="status" [class.busy]="checking()" [class.below]="checking()">
        @if (checking()) {
          <app-busy-mark />
          <span class="words">{{
            'PREPARATION_MACHINE_CHECKING' | translate: { url: checkedUrl() }
          }}</span>
        }
      </div>
    </ng-template>

    <ng-template #wrong>
      @if (problem(); as problem) {
        <app-machine-problem
          plain
          [title]="problem.title | translate"
          [text]="problem.text | translate"
          [action]="problem.action ? (problem.action | translate) : ''"
          [second]="
            problem.action
              ? ('PREPARATION_MACHINE_SAVE_ANYWAY' | translate)
              : ''
          "
          (act)="act()"
          (actSecond)="taken.emit({ url: checkedUrl(), answered: false })"
        />
      }
    </ng-template>
  `,
})
export class MachineAddressComponent {
  private readonly link = inject(MachineLink);
  private readonly network = inject(LocalNetworkAccess);
  private readonly destroyRef = inject(DestroyRef);

  public readonly preparation = input.required<DeepReadonly<IPreparation>>();
  /** The connection to check, without its address. */
  public readonly connection =
    input.required<DeepReadonly<IConnectedPreparationDevice>>();
  /** The address the machine has now. */
  public readonly address = input('');
  /** The key of the heading of its card. */
  public readonly heading = input('');
  /** The address to take: it answered, or the user takes it anyway. */
  public readonly taken = output<TakenAddress>();

  protected readonly url = linkedSignal(() => shownAddress(this.address()));
  protected readonly status = signal<Status>('idle');
  protected readonly checkedUrl = computed(() =>
    normalizeDeviceUrl(this.url()),
  );
  protected readonly problem = computed(() => PROBLEMS[this.status()]);
  public readonly checking = computed(() => this.status() === 'checking');

  public constructor() {
    addIcons({ informationCircleOutline, linkOutline });
  }

  protected typed(address: string): void {
    this.url.set(address);
    // What went wrong and "Save anyway" belong to the address that was checked.
    if (!this.checking()) {
      this.status.set('idle');
    }
  }

  protected async act(): Promise<void> {
    if (this.status() === 'blocked') {
      await this.network.openSettings();
    }
    await this.check();
  }

  /** Asks the machine at the address; on an answer, the address is taken. */
  public async check(): Promise<void> {
    if (this.checking()) {
      return;
    }
    if (addressProblem(this.url())) {
      this.status.set('incomplete');
      return;
    }
    const url = this.checkedUrl();
    this.status.set('checking');
    const answer = await this.link.reachable(this.preparation(), {
      ...this.connection(),
      url,
    });
    // The user has gone back or closed it meanwhile.
    if (this.destroyRef.destroyed) {
      return;
    }
    if (answer === 'ok') {
      this.status.set('idle');
      this.taken.emit({ url, answered: true });
    } else {
      this.status.set(answer);
    }
  }
}
