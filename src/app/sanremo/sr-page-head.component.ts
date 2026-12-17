import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronBackOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

/**
 * The head of a Sanremo YOU subpage: the way back as a word, "‹ Profile",
 * the title of a list once it has scrolled away (`[head-title]`) and up to
 * two icon buttons at the end (`[head-end]`). The large title is
 * the first thing of the page below it, so it scrolls with the page.
 */
@Component({
  selector: 'app-sr-page-head',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IonIcon],
  template: `
    <button
      type="button"
      class="back"
      [attr.aria-label]="
        'SANREMO_PROFILE_BACK_TO' | translate: { name: back() }
      "
      (click)="leave.emit()"
    >
      <ion-icon name="chevron-back-outline" aria-hidden="true" />
      <span>{{ back() }}</span>
    </button>
    <ng-content select="[head-title]" />
    <span class="end"><ng-content select="[head-end]" /></span>
  `,
  styles: `
    :host {
      display: flex;
      align-items: center;
      min-height: var(--bq-touch-target);
      padding: var(--ion-safe-area-top, 0) var(--bq-space-1) 0;
      background: var(--bq-surface-page);
    }

    .back {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      min-height: var(--bq-touch-target);
      padding: 0 var(--bq-space-2) 0 var(--bq-space-1);
      border: 0;
      background: none;
      color: var(--bq-text-accent);
      font: inherit;
      font-size: var(--bq-type-body);
      font-weight: 600;
      cursor: pointer;

      ion-icon {
        flex: none;
        font-size: calc(var(--bq-space-4) + var(--bq-space-1));
      }

      &:focus-visible {
        outline: var(--bq-focus-ring-width) solid var(--bq-focus-ring);
        outline-offset: calc(-1 * var(--bq-focus-ring-width));
      }
    }

    .end {
      display: flex;
      gap: calc(var(--bq-space-1) / 2);
      margin-inline-start: auto;
    }
  `,
})
export class SrPageHeadComponent {
  /** The page it leads back to, as its title says it. */
  public readonly back = input.required<string>();
  public readonly leave = output<void>();

  public constructor() {
    addIcons({ chevronBackOutline });
  }
}
