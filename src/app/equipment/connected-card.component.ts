import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { checkmarkCircleOutline, warningOutline } from 'ionicons/icons';

import { BusyMarkComponent } from '../../components/ui/busy-mark/busy-mark.component';

/** How connecting a device went. */
export interface ConnectedText {
  readonly title: string;
  readonly text: string;
  readonly sign: 'done' | 'warning' | 'busy';
}

/** How it went, in the card on top of the last step of connecting a device. */
@Component({
  selector: 'app-connected-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, BusyMarkComponent],
  styleUrl: './connected-card.component.scss',
  template: `
    @let now = said();
    <div class="said" role="status" [class.warn]="now.sign === 'warning'">
      @if (now.sign === 'busy') {
        <app-busy-mark />
      } @else {
        <ion-icon
          aria-hidden="true"
          [name]="
            now.sign === 'warning'
              ? 'warning-outline'
              : 'checkmark-circle-outline'
          "
        />
      }
      <div class="words">
        <h3>{{ now.title }}</h3>
        @if (now.text) {
          <p class="hint">{{ now.text }}</p>
        }
      </div>
    </div>
  `,
})
export class ConnectedCardComponent {
  public readonly said = input.required<ConnectedText>();

  public constructor() {
    addIcons({ checkmarkCircleOutline, warningOutline });
  }
}
