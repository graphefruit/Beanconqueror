import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import { LagCardComponent } from '../../../../components/ui/lag-card/lag-card.component';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { MachineLags } from '../machine-lags';

/**
 * The lag of a Profitec Move 2: set by the user, as the machine does not
 * learn it. A brew does not keep whether its weight stopped it, so no shots
 * are shown.
 */
@Component({
  selector: 'app-machine-move2-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, LagCardComponent],
  styleUrl: './machine-section.scss',
  template: `
    <h2 class="bq-section-title">
      {{ 'PREPARATION_MACHINE_LAG' | translate }}
    </h2>
    @if (lag(); as shown) {
      <app-lag-card
        cardId="lag"
        [title]="shown.texts.title"
        [misses]="shown.entry.misses"
        [alt]="shown.texts.alt"
        [hint]="shown.texts.hint"
        [changeLabel]="'PREPARATION_MACHINE_LAG_CHANGE' | translate"
        [resetLabel]="shown.texts.reset"
        (changed)="change()"
        (resetTapped)="reset()"
      />
    }
  `,
})
export class MachineMove2SectionComponent {
  private readonly lags = inject(MachineLags);

  public readonly preparation = input.required<DeepReadonly<IPreparation>>();

  protected readonly lag = computed(() => this.lags.of(this.preparation())[0]);

  protected change(): void {
    void this.lags.open(this.preparation(), this.lag(), true);
  }

  protected reset(): void {
    void this.lags.reset(this.preparation(), this.lag().entry);
  }
}
