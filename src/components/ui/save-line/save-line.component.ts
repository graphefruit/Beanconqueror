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
 * in 600, at most 480 wide, 8 below the line above it and 12 above the edge. A
 * second action may stand before it (`beside`), below each other where the words
 * need it.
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
      padding: var(--bq-space-2) var(--bq-space-4) var(--bq-space-3);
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
      /* Higher than 48 only where large text needs it. */
      --padding-top: calc(var(--bq-space-1) * 1.5 + 0.23em);
      --padding-bottom: calc(var(--bq-space-1) * 1.5 + 0.23em);
      /* So narrow an edge that two stay half as wide at 320, and one keeps its words on a
         line at large text. */
      --padding-start: calc(var(--bq-space-1) * 2.5);
      --padding-end: calc(var(--bq-space-1) * 2.5);
      height: auto;
      max-width: 30rem;
      min-height: var(--bq-space-12);
      margin: 0;
      font-size: var(--bq-type-body);
      font-weight: 600;
      letter-spacing: normal;
      text-transform: none;
    }

    /* Both in the width of one, 8 apart. */
    :host(.detail.two) {
      flex-wrap: wrap;
      gap: var(--bq-space-2);
      padding-inline: max(var(--bq-space-4), calc(50% - 15rem));
    }

    /* The quiet edge of an outline, not the ink of its words. */
    .beside {
      --border-width: 1px;
      --border-color: var(--bq-border-field);
      --color: var(--bq-text-primary);
    }

    /* 20, and 8 before the word. */
    ion-icon {
      margin-inline: 0 var(--bq-space-2);
      font-size: calc(var(--bq-space-4) + var(--bq-space-1));
    }
  `,
  host: {
    '[class.detail]': 'detail()',
    '[class.busy]': 'busy()',
    '[class.two]': '!!beside()',
  },
  template: `
    @if (beside(); as words) {
      <ion-button
        class="bq-secondary beside"
        fill="outline"
        [appHeldKey]="busy()"
        (click)="pressBeside()"
      >
        @if (besideIcon(); as name) {
          <ion-icon slot="start" [name]="name" aria-hidden="true" />
        }
        {{ words | translate }}
      </ion-button>
    }
    <ion-button
      [class]="quiet() ? 'bq-secondary beside' : 'bq-primary'"
      [fill]="quiet() ? 'outline' : undefined"
      [color]="quiet() ? undefined : 'accent'"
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
  /** The one action of a detail is no main one: an outline as the one `beside`. */
  public readonly quiet = input(false);
  /** The key of its text. */
  public readonly label = input('SAVE');
  /** A sign before its text. */
  public readonly icon = input<string>();
  /** Translation key of a second action before it; none without. */
  public readonly beside = input<string>();
  public readonly besideIcon = input<string>();
  public readonly save = output();
  public readonly besideChosen = output();

  protected press(): void {
    if (!this.busy()) {
      this.save.emit();
    }
  }

  protected pressBeside(): void {
    if (!this.busy()) {
      this.besideChosen.emit();
    }
  }
}
