import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForwardOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { LagCardComponent } from '../../../../components/ui/lag-card/lag-card.component';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { MachineLags, ShownLag } from '../machine-lags';

/**
 * The part of the Sanremo YOU page below its connection: the lag per
 * program, learned in the barista mode, and the one of the brew form, which
 * the user sets. Further parts of this machine come here.
 */
@Component({
  selector: 'app-machine-sanremo-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, LagCardComponent, IonIcon],
  styleUrl: './machine-section.scss',
  template: `
    <h2 class="bq-section-title">
      {{ 'PREPARATION_MACHINE_LAG_PER_PROGRAM' | translate }}
    </h2>
    @if (first(); as lag) {
      <app-lag-card
        cardId="lag-p1"
        [program]="lag.texts.label"
        [title]="lag.texts.title"
        [origin]="lag.texts.origin"
        [misses]="lag.entry.misses"
        [alt]="lag.texts.alt"
        [hint]="lag.texts.hint"
        [resetLabel]="lag.texts.reset"
        (resetTapped)="reset(lag)"
      />
    }
    <div class="m-card m-gap">
      @for (lag of others(); track lag.entry.key) {
        <button
          type="button"
          class="m-navrow"
          aria-haspopup="dialog"
          (click)="open(lag)"
        >
          <span class="m-texts">
            <span class="m-label">{{ lag.texts.label }}</span>
            <span class="m-value">{{ lag.texts.title }}</span>
          </span>
          <ion-icon
            [flipRtl]="true"
            name="chevron-forward-outline"
            aria-hidden="true"
          />
        </button>
      }
    </div>
    <p class="m-intro">{{ 'PREPARATION_MACHINE_TARGET_HINT' | translate }}</p>
  `,
})
export class MachineSanremoSectionComponent {
  private readonly lags = inject(MachineLags);

  public readonly preparation = input.required<DeepReadonly<IPreparation>>();

  private readonly all = computed(() => this.lags.of(this.preparation()));
  protected readonly first = computed(() => this.all()[0]);
  protected readonly others = computed(() => this.all().slice(1));

  public constructor() {
    addIcons({ chevronForwardOutline });
  }

  protected reset(lag: ShownLag): void {
    void this.lags.reset(this.preparation(), lag.entry);
  }

  protected open(lag: ShownLag): void {
    void this.lags.open(this.preparation(), lag, !lag.entry.learned);
  }
}
