import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { IonButton, IonIcon } from '@ionic/angular';

/**
 * What a list shows without entries (V4 2.1): its picture faded, a title
 * if given, a sentence and, if given, an outlined button such as "Add the
 * first method".
 * With `live` the sentence is said when it appears, e.g. "No hits for …".
 * Where nothing is found (V5 T3) the button is the main one, "Reset
 * filters", with a sentence about the archive before it if given.
 */
@Component({
  selector: 'app-empty-state',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, IonButton],
  styleUrl: './empty-state.component.scss',
  template: `
    @if (icon()) {
      <span class="tile" aria-hidden="true"><ion-icon [name]="icon()" /></span>
    }
    @if (title()) {
      <h2 [id]="titleId()">{{ title() }}</h2>
    }
    @if (text()) {
      <p [attr.role]="live() ? 'status' : null">{{ text() }}</p>
    }
    @if (note()) {
      <p class="note" [attr.role]="live() ? 'status' : null">{{ note() }}</p>
    }
    @if (action() && main()) {
      <ion-button
        class="bq-primary main"
        color="accent"
        expand="block"
        (click)="acted.emit()"
        >{{ action() }}</ion-button
      >
    } @else if (action()) {
      <button type="button" class="outline" (click)="acted.emit()">
        {{ action() }}
      </button>
    }
  `,
})
export class EmptyStateComponent {
  /** The picture of the list, an icon name; none for a list without pictures. */
  public readonly icon = input('');
  /** A heading above the sentence, e.g. in the right column of a tablet. */
  public readonly title = input('');
  public readonly titleId = input<string | null>(null);
  public readonly text = input.required<string>();
  /** The words of the button; none without. */
  public readonly action = input('');
  public readonly live = input(false);
  /** A sentence after the first, e.g. what the archive holds. */
  public readonly note = input('');
  /** The button as the main one, e.g. "Reset filters" without hits. */
  public readonly main = input(false);
  public readonly acted = output<void>();
}
