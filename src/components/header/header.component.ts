import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
} from '@angular/core';

import { IonButtons, IonTitle, IonToolbar } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronBackOutline } from 'ionicons/icons';

@Component({
  selector: 'app-header',
  imports: [IonToolbar, IonButtons, IonTitle],
  styles: `
    /* ion-title cuts a long title off with an ellipsis; it wraps instead. */
    .wrap {
      white-space: normal;
      overflow-wrap: break-word;
    }
    /**
    Removed, because on iOS the margin-top did spawn the element more to the bottom
        ion-toolbar:has(ion-title .subtitle) {
      margin-top: 12px;
    }**/
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ion-toolbar [class.bq-head]="singleLine()">
      <ion-buttons slot="start">
        <ng-content select="[header-slot=start]" />
      </ion-buttons>
      <ion-buttons slot="end">
        <ng-content select="[header-slot=end]" />
      </ion-buttons>
      <ion-title>
        @if (title()) {
          <span role="heading" aria-level="1" [class.wrap]="!singleLine()">{{
            title()
          }}</span>
        }
        @if (subtitle()) {
          <p class="subtitle">
            <span>{{ subtitle() }}</span>
          </p>
        }
      </ion-title>
    </ion-toolbar>
  `,
})
export class HeaderComponent {
  public readonly title = input.required<string>();
  public readonly subtitle = input<string>();
  /** The title of a redesigned page: one line, ending in an ellipsis (K5). */
  public readonly singleLine = input(false, { transform: booleanAttribute });

  public constructor() {
    // The plain Back chevron of the redesigned pages (_bq-blocks.scss).
    addIcons({ chevronBackOutline });
  }
}
