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
    @if (count() > 0) {
      <span class="badge" aria-hidden="true">{{ count() }}</span>
    }
  `,
  styleUrl: './header-button.component.scss',
})
export class HeaderButtonComponent {
  public readonly icon = input.required<string>();
  public readonly ariaLabel = input<string>();
  /** What the button opens, e.g. 'dialog' for a sheet. */
  public readonly hasPopup = input<'dialog' | 'menu'>();
  public readonly buttonClass = input('big-add-icon');
  public readonly longPressEnabled = input(false);
  /** Shown on the symbol when above 0, e.g. the filters set. */
  public readonly count = input(0);
  public readonly clicked = output<Event>();
  public readonly longPressed = output<Event>();
}
