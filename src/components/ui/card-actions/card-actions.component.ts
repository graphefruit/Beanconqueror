import { NgTemplateOutlet } from '@angular/common';
import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  isDevMode,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  chevronForwardOutline,
  ellipsisHorizontal,
  heart,
  heartOutline,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

/** A button of an opened card: `label` is a translation key. */
export interface CardAction {
  readonly id: string;
  readonly label: string;
  /** A symbol before the word; a narrow card has no room for it. */
  readonly icon?: string;
  /**
   * The symbol alone, its label only said. A narrow card and large text leave it out, so the
   * sheet of "…" offers the same action.
   */
  readonly iconOnly?: boolean;
  /** The one key in red. */
  readonly primary?: boolean;
}

/** What the row "All details" reports: the same action as in the sheet of "…". */
const DETAILS = 'DETAIL';

/**
 * The buttons of an opened card: with `favourite` set, first the round heart, a toggle, so
 * it is never one tap from the arrow that opens and closes the card; then the actions as
 * outlined words, one of them in red (`primary`), then those that are a symbol alone, then
 * the round "…", which opens the sheet "More actions" of the entry named `name`. Above them,
 * with `details`, a row to all details. The last word and what follows it wrap only
 * together, so "…" never stands alone in a line; with large text each word takes a line of
 * its own. Deleting never has a button here.
 */
@Component({
  selector: 'app-card-actions',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IonIcon, NgTemplateOutlet],
  styleUrl: './card-actions.component.scss',
  template: `
    <div
      class="actions"
      role="group"
      [class.filled]="filled()"
      [attr.aria-label]="'ACTION_BAR_LABEL' | translate: { name: name() }"
    >
      @if (details()) {
        <button type="button" class="details" (click)="action.emit(detailsId)">
          {{ 'DETAIL_ALL' | translate }}
          <ion-icon name="chevron-forward-outline" aria-hidden="true" />
        </button>
      }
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
        <ng-container
          [ngTemplateOutlet]="key"
          [ngTemplateOutletContext]="{ $implicit: place }"
        />
      }
      <span class="end">
        @for (place of end(); track place.id) {
          <ng-container
            [ngTemplateOutlet]="key"
            [ngTemplateOutletContext]="{ $implicit: place }"
          />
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
    <ng-template #key let-place>
      @if (place.iconOnly) {
        <button
          type="button"
          class="symbol bq-outline-pill"
          [attr.aria-label]="place.label | translate"
          (click)="action.emit(place.id)"
        >
          <ion-icon [name]="place.icon" aria-hidden="true" />
        </button>
      } @else {
        <button
          type="button"
          class="pill bq-outline-pill bq-outline-pill-key"
          [class.bq-primary]="place.id === main()"
          (click)="action.emit(place.id)"
        >
          @if (place.icon) {
            <ion-icon [name]="place.icon" aria-hidden="true" />
          }
          {{ place.label | translate }}
        </button>
      }
    </ng-template>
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
  /** A row "All details" above the keys, which reports `DETAIL`. */
  public readonly details = input(false, { transform: booleanAttribute });
  /** The id of the action chosen. */
  public readonly action = output<string>();
  /** "…" was chosen. */
  public readonly more = output<void>();

  protected readonly detailsId = DETAILS;
  /** Where the last word stands, which takes the symbols after it and "…" along. */
  private readonly lastWord = computed(() =>
    Math.max(
      0,
      this.actions()
        .map((place) => !place.iconOnly)
        .lastIndexOf(true),
    ),
  );
  protected readonly before = computed(() =>
    this.actions().slice(0, this.lastWord()),
  );
  protected readonly end = computed(() =>
    this.actions().slice(this.lastWord()),
  );
  private readonly red = computed(() =>
    this.actions().filter((place) => place.primary),
  );
  /** The id of the one key in red. */
  protected readonly main = computed(() => this.red()[0]?.id);
  /** A bar with a red key, symbols or the row above it, whose words fill the line. */
  protected readonly filled = computed(
    () =>
      this.details() ||
      this.actions().some((place) => place.primary || place.icon),
  );

  public constructor() {
    addIcons({
      chevronForwardOutline,
      ellipsisHorizontal,
      heart,
      heartOutline,
    });
    if (isDevMode()) {
      effect(() => {
        if (this.red().length > 1) {
          console.warn('A bar of actions has one red key, not several.');
        }
      });
    }
  }
}
