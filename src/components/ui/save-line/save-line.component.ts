import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { IonButton, IonIcon } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { HeldKeyDirective } from '../../../directive/held-key.directive';

/**
 * "Save", or the main action of a detail (`label`), across the width of a
 * footer. While `busy` it takes no tap, so a second one cannot store the same
 * entry twice, but keeps the focus. In a detail (`detail`) it is a pill of 48
 * in 600, at most 480 wide, 10 below the line above it and 14 above the edge.
 */
@Component({
  selector: 'app-save-line',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, HeldKeyDirective, IonButton, IonIcon],
  styles: `
    :host {
      display: flex;
      align-items: center;
      padding: var(--bq-space-2) var(--bq-space-3);
    }

    ion-button {
      flex: 1;
    }

    /* As pale as Ionic shows one that is off. */
    :host(.busy) ion-button {
      opacity: 0.5;
      cursor: default;
    }

    :host(.detail) {
      position: relative;
      justify-content: center;
      padding: calc(var(--bq-space-2) + var(--bq-space-1) / 2) var(--bq-space-4)
        calc(var(--bq-space-3) + var(--bq-space-1) / 2);
    }

    /* From edge to edge of the page, which clips it. */
    :host(.detail)::before {
      content: '';
      position: absolute;
      inset: 0 0 auto;
      height: 1px;
      border-image: conic-gradient(var(--bq-border-subtle) 0 0) fill 0 / 0 / 0
        100vw;
    }

    :host(.detail) ion-button {
      --border-radius: var(--bq-radius-pill);
      max-width: 30rem;
      min-height: var(--bq-space-12);
      margin: 0;
      font-size: 0.9375rem;
      font-weight: 600;
      letter-spacing: normal;
      text-transform: none;
    }

    /* 20, and 8 before the word. */
    ion-icon {
      margin-inline: 0 var(--bq-space-2);
      font-size: calc(var(--bq-space-4) + var(--bq-space-1));
    }
  `,
  host: { '[class.detail]': 'detail()', '[class.busy]': 'busy()' },
  template: `
    <ion-button
      class="bq-primary"
      color="accent"
      [appHeldKey]="busy()"
      [attr.aria-busy]="busy() || null"
      (click)="press()"
    >
      @if (icon(); as name) {
        <ion-icon slot="start" [name]="name" aria-hidden="true" />
      }
      {{ label() | translate }}
    </ion-button>
  `,
})
export class SaveLineComponent {
  public readonly busy = input(false);
  /** The main action of a detail, not the Save of a form. */
  public readonly detail = input(false, { transform: booleanAttribute });
  /** The key of its text. */
  public readonly label = input('SAVE');
  /** A sign before its text. */
  public readonly icon = input<string>();
  public readonly save = output();

  protected press(): void {
    if (!this.busy()) {
      this.save.emit();
    }
  }
}
