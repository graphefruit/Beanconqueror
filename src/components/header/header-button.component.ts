import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { IonButton, IonIcon } from '@ionic/angular';

import { LongPressDirective } from '../../directive/long-press.directive';

@Component({
  selector: 'app-header-button',
  imports: [IonButton, IonIcon, LongPressDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (longPressEnabled()) {
      <ion-button
        tappable
        [class]="buttonClass()"
        [attr.aria-label]="ariaLabel() || null"
        [attr.aria-haspopup]="hasPopup() || null"
        fill="clear"
        (click)="clicked.emit($event)"
        (long-press)="longPressed.emit($event)"
      >
        <ion-icon
          aria-hidden="true"
          class="ion-color-accent"
          [name]="icon()"
          slot="icon-only"
        />
      </ion-button>
    } @else {
      <ion-button
        tappable
        [class]="buttonClass()"
        [attr.aria-label]="ariaLabel() || null"
        [attr.aria-haspopup]="hasPopup() || null"
        fill="clear"
        (click)="clicked.emit($event)"
      >
        <ion-icon
          aria-hidden="true"
          class="ion-color-accent"
          [name]="icon()"
          slot="icon-only"
        />
      </ion-button>
    }
  `,
})
export class HeaderButtonComponent {
  public readonly icon = input.required<string>();
  public readonly ariaLabel = input<string>();
  /** What the button opens, e.g. 'dialog' for a sheet. */
  public readonly hasPopup = input<'dialog' | 'menu'>();
  public readonly buttonClass = input('big-add-icon');
  public readonly longPressEnabled = input(false);
  public readonly clicked = output<Event>();
  public readonly longPressed = output<Event>();
}
