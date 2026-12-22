import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronBackOutline, closeOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

/**
 * The handle Ionic gives a sheet is decoration (V5 T2): out of the reading
 * tree, where it was a button "adjust the size of the dialog".
 */
export function hideSheetHandle(modal: HTMLElement): void {
  modal.shadowRoot
    ?.querySelector('.modal-handle')
    ?.setAttribute('aria-hidden', 'true');
}

/**
 * Lets a sheet be closed by swiping and by a tap beside it, or not: closed
 * while it writes, nobody would be told how the write ended.
 */
export function setSheetDismissible(
  modal: HTMLIonModalElement | null,
  dismissible: boolean,
): void {
  if (modal) {
    modal.canDismiss = dismissible;
    modal.backdropDismiss = dismissible;
  }
}

/**
 * The head of every sheet (V5 T2): the title on the start side as a heading
 * of level 1, which wraps and is never cut off, "✕" at the end; a sheet that
 * leads on from another has "Back" before the title. `closed` and `backed`
 * pass the button, from which the sheet finds its modal.
 */
@Component({
  selector: 'app-sheet-head',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IonIcon],
  styleUrl: './sheet-head.component.scss',
  host: { '[class.with-back]': 'back()' },
  template: `
    @if (back()) {
      <button
        type="button"
        class="close"
        [attr.aria-label]="'BACK' | translate"
        (click)="backed.emit($event.currentTarget)"
      >
        <ion-icon name="chevron-back-outline" aria-hidden="true" />
      </button>
    }
    <div class="text">
      <h1 class="title" tabindex="-1">{{ title() }}</h1>
      <ng-content />
    </div>
    @if (closable()) {
      <button
        type="button"
        class="close"
        [attr.aria-label]="'CLOSE' | translate"
        (click)="closed.emit($event.currentTarget)"
      >
        <ion-icon name="close-outline" aria-hidden="true" />
      </button>
    }
  `,
})
export class SheetHeadComponent {
  public readonly title = input.required<string>();
  /** False while the sheet must not close, e.g. while it sends to a machine. */
  public readonly closable = input(true);
  /** Leads on from another sheet: "Back" returns to it. */
  public readonly back = input(false);
  public readonly closed = output<EventTarget | null>();
  public readonly backed = output<EventTarget | null>();

  public constructor() {
    addIcons({ chevronBackOutline, closeOutline });
  }
}
