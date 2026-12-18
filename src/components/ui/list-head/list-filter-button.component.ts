import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { IonButton, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { optionsOutline } from 'ionicons/icons';

/**
 * The one button to sort and filter a list, at the end of its bar: named
 * with the sorting (`say`) and counting the filters set. A list without a
 * sort leaves `say` empty and has no button.
 */
@Component({
  selector: 'app-list-filter-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonButton, IonIcon],
  template: `
    @if (say()) {
      <ion-button
        class="filter"
        fill="clear"
        aria-haspopup="dialog"
        [attr.aria-label]="say()"
        (click)="pressed.emit()"
      >
        <ion-icon
          aria-hidden="true"
          class="ion-color-accent"
          name="options-outline"
          slot="icon-only"
        />
      </ion-button>
      @if (count() > 0) {
        <span class="badge" aria-hidden="true">{{ count() }}</span>
      }
    }
  `,
  styles: `
    :host {
      position: relative;
      display: inline-flex;
    }

    /* 44 × 44 like the other symbols of a bar, also in a head outside
       ion-toolbar (Sanremo). */
    ion-button {
      --padding-start: 0;
      --padding-end: 0;
      --padding-top: 0;
      --padding-bottom: 0;
      width: var(--bq-touch-target);
      height: var(--bq-touch-target);
      margin: 0;

      ion-icon {
        width: min(1.5rem, 36px);
        height: min(1.5rem, 36px);
      }
    }

    /* How many filters are set, at the top end of the button; beside it, so
       a tap on it still reaches the button. */
    .badge {
      position: absolute;
      inset-block-start: 0;
      inset-inline-end: 0;
      min-width: calc(var(--bq-space-4) + var(--bq-space-1));
      padding-inline: var(--bq-space-1);
      border-radius: var(--bq-radius-pill);
      background: var(--bq-text-primary);
      color: var(--bq-surface-page);
      font-size: var(--bq-type-micro);
      font-weight: 600;
      line-height: var(--bq-leading-caption);
      text-align: center;
      font-variant-numeric: tabular-nums;
      pointer-events: none;
    }
  `,
})
export class ListFilterButtonComponent {
  /** Its name: "Sort and filter, sorted by …, 2 filters set". */
  public readonly say = input('');
  /** The filters set, not the sorting. */
  public readonly count = input(0);
  public readonly pressed = output<void>();

  public constructor() {
    addIcons({ optionsOutline });
  }
}
