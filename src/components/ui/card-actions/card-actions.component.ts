import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { ellipsisHorizontal, heart, heartOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

/** A button of an opened card: `label` is a translation key. */
export interface CardAction {
  readonly id: string;
  readonly label: string;
}

/**
 * The buttons of an opened card: with `favourite` set, first the
 * round heart, a toggle, so it is never one tap from the arrow that opens
 * and closes the card; then "Edit" and the main action of the
 * entry as outlined words, then the round "…", which opens the sheet "More
 * actions" of the entry named `name`. No lines, no filled button; with large
 * text "Edit" takes a line of its own. The last action and "…" wrap only
 * together, so "…" never stands alone in a line. Deleting never has a
 * button here.
 */
@Component({
  selector: 'app-card-actions',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IonIcon],
  styleUrl: './card-actions.component.scss',
  template: `
    <div
      class="actions"
      role="group"
      [attr.aria-label]="'ACTION_BAR_LABEL' | translate: { name: name() }"
    >
      @if (favourite() !== undefined) {
        <button
          type="button"
          class="heart bq-outline-pill"
          [attr.aria-pressed]="favourite()"
          [attr.aria-label]="'CARD_FAVOURITE' | translate: { name: name() }"
          (click)="favouriteToggled.emit()"
        >
          <ion-icon
            [name]="favourite() ? 'heart' : 'heart-outline'"
            aria-hidden="true"
          />
        </button>
      }
      @for (place of before(); track place.id) {
        <button
          type="button"
          class="pill bq-outline-pill bq-outline-pill-words"
          (click)="action.emit(place.id)"
        >
          {{ place.label | translate }}
        </button>
      }
      <span class="end">
        @if (last(); as place) {
          <button
            type="button"
            class="pill bq-outline-pill bq-outline-pill-words"
            (click)="action.emit(place.id)"
          >
            {{ place.label | translate }}
          </button>
        }
        <button
          type="button"
          class="more bq-outline-pill"
          aria-haspopup="dialog"
          [attr.aria-expanded]="menuOpen()"
          [attr.aria-label]="'A11Y.OPTIONS_FOR' | translate: { name: name() }"
          (click)="more.emit()"
        >
          <ion-icon name="ellipsis-horizontal" aria-hidden="true" />
        </button>
      </span>
    </div>
  `,
})
export class CardActionsComponent {
  public readonly actions = input.required<readonly CardAction[]>();
  /** The name of the entry, for the names of the group and of "…". */
  public readonly name = input.required<string>();
  public readonly menuOpen = input(false);
  /** Whether the entry is a favourite; without it the bar has no heart. */
  public readonly favourite = input<boolean>();
  public readonly favouriteToggled = output<void>();
  /** The id of the action chosen. */
  public readonly action = output<string>();
  /** "…" was chosen. */
  public readonly more = output<void>();

  protected readonly before = computed(() => this.actions().slice(0, -1));
  protected readonly last = computed(() => this.actions().at(-1));

  public constructor() {
    addIcons({ ellipsisHorizontal, heart, heartOutline });
  }
}
