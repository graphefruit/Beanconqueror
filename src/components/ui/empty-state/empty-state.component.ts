import { NgTemplateOutlet } from '@angular/common';
import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';

import { IonButton, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { searchOutline } from 'ionicons/icons';

import { ButtonHintComponent } from '../button-hint/button-hint.component';
import { largeTextOfApp } from '../cell-grid/large-text';
import { ThumbComponent } from '../thumb/thumb.component';

let nextId = 0;

/**
 * What a list shows without entries, as a card: its picture over the whole width, a
 * heading, a sentence, the main button, such as "Add grinder", a second one, "Show
 * archive", and a quiet hint on what the button leads through. Without a `title` the
 * sentence is the heading, or looks like one (`unheaded`). At large text there is no
 * picture. Its buttons look as those of a `bq-page` wherever it stands.
 *
 * Where nothing is found (`live`) it is a magnifier, the sentence, which is said once as
 * it appears, and an outlined button, "Reset search". `quiet` is the sentence alone, for
 * the right column of a tablet while nothing is chosen.
 */
@Component({
  selector: 'app-empty-state',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ButtonHintComponent,
    IonIcon,
    IonButton,
    NgTemplateOutlet,
    ThumbComponent,
  ],
  styleUrl: './empty-state.component.scss',
  host: {
    class: 'bq-page',
    '[class.found-none]': 'live()',
    '[class.quiet]': 'quiet()',
    '[class.bq-large]': 'large()',
  },
  template: `
    <ng-template #sentences>
      @if (sentence()) {
        <p>{{ sentence() }}</p>
      }
      @if (note()) {
        <p class="note">{{ note() }}</p>
      }
    </ng-template>
    <div class="card">
      @if (live()) {
        <ion-icon class="sign" name="search-outline" aria-hidden="true" />
        <div role="status">
          <ng-container [ngTemplateOutlet]="sentences" />
        </div>
        @if (action()) {
          <button
            type="button"
            class="outline bq-outline-pill bq-outline-pill-key"
            (click)="acted.emit()"
          >
            {{ action() }}
          </button>
        }
      } @else {
        @if (icon() && !large() && !quiet()) {
          <div class="picture"><app-thumb fill [icon]="icon()" /></div>
        }
        @if (heading() && unheaded()) {
          <p class="lead">{{ heading() }}</p>
        } @else if (heading()) {
          <h2 class="lead" [id]="titleId()">{{ heading() }}</h2>
        }
        <ng-container [ngTemplateOutlet]="sentences" />
        @if (action() || second()) {
          <div class="ways">
            @if (action()) {
              <ion-button
                class="bq-primary main"
                color="accent"
                expand="block"
                [id]="mainId"
                (click)="acted.emit()"
                >{{ action() }}</ion-button
              >
            }
            @if (second()) {
              <ion-button
                class="bq-secondary second"
                fill="outline"
                expand="block"
                (click)="secondActed.emit()"
                >{{ second() }}</ion-button
              >
            }
          </div>
        }
        @if (hint()) {
          <app-button-hint class="hint" [button]="mainId" [text]="hint()" />
        }
      }
    </div>
  `,
})
export class EmptyStateComponent {
  /** The picture of the list, an icon name; none for a list without pictures. */
  public readonly icon = input('');
  /** A heading above the sentence. */
  public readonly title = input('');
  public readonly titleId = input<string | null>(null);
  public readonly text = input.required<string>();
  /** The words of the button; none without. */
  public readonly action = input('');
  /** Nothing is found for what was searched or filtered. */
  public readonly live = input(false);
  /** A sentence after the first, e.g. what the archive holds. */
  public readonly note = input('');
  /** The words of a second button; none without. */
  public readonly second = input('');
  /** A quiet line under the buttons that says what the first leads through. */
  public readonly hint = input('');
  public readonly quiet = input(false, { transform: booleanAttribute });
  /** The sentence is no heading: the title of the page right above names the list. */
  public readonly unheaded = input(false, { transform: booleanAttribute });
  public readonly acted = output<void>();
  public readonly secondActed = output<void>();

  protected readonly large = largeTextOfApp();
  protected readonly heading = computed(
    () => this.title() || (this.live() ? '' : this.text()),
  );
  protected readonly sentence = computed(() =>
    this.title() || this.live() ? this.text() : '',
  );
  protected readonly mainId = `bq-empty-${nextId++}-main`;

  public constructor() {
    addIcons({ searchOutline });
  }
}
