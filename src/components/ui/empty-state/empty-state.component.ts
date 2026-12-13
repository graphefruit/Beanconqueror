import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';

/**
 * What a list shows without entries (V4 2.1): its picture faded, a title
 * if given, a sentence and, if given, an outlined button such as "Add the
 * first method".
 * With `live` the sentence is said when it appears, e.g. "No hits for …".
 */
@Component({
  selector: 'app-empty-state',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon],
  styleUrl: './empty-state.component.scss',
  template: `
    <span class="tile" aria-hidden="true"><ion-icon [name]="icon()" /></span>
    @if (title()) {
      <h2 [id]="titleId()">{{ title() }}</h2>
    }
    @if (text()) {
      <p [attr.role]="live() ? 'status' : null">{{ text() }}</p>
    }
    @if (action()) {
      <button type="button" class="outline" (click)="acted.emit()">
        {{ action() }}
      </button>
    }
  `,
})
export class EmptyStateComponent {
  /** The picture of the list, an icon name. */
  public readonly icon = input.required<string>();
  /** A heading above the sentence, e.g. in the right column of a tablet. */
  public readonly title = input('');
  public readonly titleId = input<string | null>(null);
  public readonly text = input.required<string>();
  /** The words of the button; none without. */
  public readonly action = input('');
  public readonly live = input(false);
  public readonly acted = output<void>();
}
