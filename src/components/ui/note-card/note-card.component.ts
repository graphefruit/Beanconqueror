import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { informationCircleOutline, warningOutline } from 'ionicons/icons';

/**
 * A note about what a page shows, as a card between its others: a sign, a title if it needs
 * one, a sentence and what to do about it (the content). It stays where it is and is read in
 * its place; what has just happened is said by a short message instead.
 */
@Component({
  selector: 'app-note-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon],
  host: { '[class.warn]': 'warn()' },
  template: `
    <ion-icon
      [name]="warn() ? 'warning-outline' : 'information-circle-outline'"
      aria-hidden="true"
    />
    <div class="body">
      @if (heading()) {
        <h3>{{ heading() }}</h3>
      }
      <ng-content />
    </div>
  `,
  styles: `
    :host {
      display: flex;
      gap: var(--bq-space-3);
      margin-inline: var(--bq-gutter);
      padding: calc(var(--bq-space-1) * 3.5) var(--bq-section-pad);
      border: 1px solid var(--bq-card-edge);
      border-radius: var(--bq-radius-card);
      background: var(--bq-surface-card);
      box-shadow: var(--bq-shadow-card);
      font-size: var(--bq-type-group);
      line-height: var(--bq-leading-body);
      color: var(--bq-text-primary);
    }

    ion-icon {
      flex: none;
      width: calc(var(--bq-space-4) + var(--bq-space-1));
      height: calc(var(--bq-space-4) + var(--bq-space-1));
      color: var(--bq-brass);
    }

    :host(.warn) ion-icon {
      color: var(--bq-warn);
    }

    .body {
      flex: 1;
      min-width: 0;
      overflow-wrap: break-word;
    }

    h3 {
      margin: 0 0 var(--bq-space-1);
      font-size: var(--bq-type-body);
      font-weight: 600;
      line-height: var(--bq-leading-heading);
    }
  `,
})
export class NoteCardComponent {
  public readonly heading = input('');
  /** Something is not as it looks: the sign of a warning. */
  public readonly warn = input(false, { transform: booleanAttribute });

  public constructor() {
    addIcons({ informationCircleOutline, warningOutline });
  }
}
