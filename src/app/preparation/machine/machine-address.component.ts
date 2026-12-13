import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { IConnectedPreparationDevice } from '../../../interfaces/preparationDevices/iConnectedPreparationDevice';
import {
  MachineAnswer,
  MachineLink,
} from '../../../services/machine-link.service';
import { DeepReadonly } from '../../../stores/core/read-only';
import { addressProblem } from '../../../stores/preparations/machine-rules';
import { normalizeDeviceUrl } from '../../../stores/preparations/preparation-device-rules';
import { MachineProblemComponent } from './machine-problem.component';

type Status = 'idle' | 'checking' | 'incomplete' | Exclude<MachineAnswer, 'ok'>;

/**
 * The address of a machine on the Wi-Fi, checked before it is taken: the
 * field, a line while the machine is asked, and what went wrong. The parent
 * starts the check with its main button; an address that does not answer can
 * still be taken.
 */
@Component({
  selector: 'app-machine-address',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, MachineProblemComponent],
  styleUrl: './machine-address.component.scss',
  template: `
    <label class="m-card m-field">
      <span>{{ 'PREPARATION_MACHINE_ADDRESS_LABEL' | translate }}</span>
      <input
        type="text"
        inputmode="url"
        autocapitalize="off"
        autocomplete="off"
        spellcheck="false"
        enterkeyhint="go"
        [placeholder]="'PREPARATION_MACHINE_ADDRESS_PLACEHOLDER' | translate"
        [value]="url()"
        (input)="typed($event)"
        (keydown.enter)="check()"
      />
    </label>
    <p class="m-intro">{{ 'PREPARATION_MACHINE_SAME_WIFI' | translate }}</p>
    <p class="m-intro" role="status">
      @if (status() === 'checking') {
        {{ 'PREPARATION_MACHINE_CHECKING' | translate: { url: checkedUrl() } }}
      }
    </p>
    @switch (status()) {
      @case ('incomplete') {
        <app-machine-problem
          [title]="'PREPARATION_MACHINE_ERROR_ADDRESS_TITLE' | translate"
          [text]="'PREPARATION_MACHINE_ERROR_ADDRESS_TEXT' | translate"
        />
      }
      @case ('timeout') {
        <app-machine-problem
          [title]="'PREPARATION_MACHINE_ERROR_TIMEOUT_TITLE' | translate"
          [text]="'PREPARATION_MACHINE_ERROR_TIMEOUT_TEXT' | translate"
          [action]="'PREPARATION_MACHINE_CHECK_AGAIN' | translate"
          (act)="check()"
        />
      }
      @case ('failed') {
        <app-machine-problem
          [title]="'PREPARATION_MACHINE_ERROR_FAILED_TITLE' | translate"
          [text]="'PREPARATION_MACHINE_ERROR_TIMEOUT_TEXT' | translate"
          [action]="'PREPARATION_MACHINE_CHECK_AGAIN' | translate"
          (act)="check()"
        />
      }
    }
    @if (unanswered()) {
      <div class="m-btnrow">
        <button type="button" class="m-text" (click)="taken.emit(checkedUrl())">
          {{ 'PREPARATION_MACHINE_SAVE_ANYWAY' | translate }}
        </button>
      </div>
    }
  `,
})
export class MachineAddressComponent {
  private readonly link = inject(MachineLink);

  public readonly preparation = input.required<DeepReadonly<IPreparation>>();
  /** The connection to check, without its address. */
  public readonly connection =
    input.required<DeepReadonly<IConnectedPreparationDevice>>();
  /** The address the machine has now. */
  public readonly address = input('');
  /** The address to take: it answered, or the user takes it anyway. */
  public readonly taken = output<string>();

  protected readonly url = linkedSignal(() => this.address());
  protected readonly status = signal<Status>('idle');
  protected readonly checkedUrl = computed(() =>
    normalizeDeviceUrl(this.url()),
  );
  protected readonly unanswered = computed(
    () => this.status() === 'timeout' || this.status() === 'failed',
  );
  public readonly checking = computed(() => this.status() === 'checking');

  protected typed(event: Event): void {
    this.url.set((event.target as HTMLInputElement).value);
    // What went wrong and "Save anyway" belong to the address that was checked.
    if (!this.checking()) {
      this.status.set('idle');
    }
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
    if (answer === 'ok') {
      this.status.set('idle');
      this.taken.emit(url);
    } else {
      this.status.set(answer);
    }
  }
}
