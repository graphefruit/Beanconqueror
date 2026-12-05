import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronDownOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

/**
 * The card of an entry in a list: one button with a picture (`[bqLead]`),
 * the name and a line below it, that opens and closes the card
 * (aria-expanded) and takes a tap anywhere on the card. What an open card
 * adds, usually the action bar, follows right below the button; the values
 * (`[bqValues]`) come after it, and below them what only an open card
 * shows (`[bqExtra]`), e.g. "All details". A screen reader says the title and then
 * `said`, the values in words (", 12 brews, …"), as the name of the button;
 * the line below the title and the values are only shown. Beside a detail
 * on a wide tablet (`current` set), the button chooses the entry instead and
 * marks the chosen one (aria-current).
 */
@Component({
  selector: 'app-list-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IonIcon],
  styleUrl: './list-row.component.scss',
  host: {
    '[class.open]': 'expanded()',
    '[class.current]': 'current() === true',
  },
  template: `
    <!-- The button is named by its title and by \`said\`, the values in
         words; what is only shown is hidden from screen readers. -->
    <button
      type="button"
      class="head"
      [attr.aria-expanded]="current() === undefined ? expanded() : null"
      [attr.aria-current]="current() ? 'true' : null"
      [attr.aria-controls]="expanded() ? panelId() : null"
      (click)="toggled.emit()"
    >
      <span class="lead" aria-hidden="true"
        ><ng-content select="[bqLead]"
      /></span>
      <span class="text">
        <span class="line">
          <span class="title"
            >{{ title()
            }}<span class="visually-hidden">{{ said() }}</span></span
          >
          @if (side()) {
            <span class="side" aria-hidden="true">{{ side() }}</span>
          }
        </span>
        @if (subtitle()) {
          <span class="sub" aria-hidden="true">{{ subtitle() }}</span>
        }
      </span>
    </button>
    @if (expanded()) {
      <div class="panel" [id]="panelId()">
        <ng-content />
      </div>
    }
    <div class="values">
      <span class="shown">
        <span aria-hidden="true"><ng-content select="[bqValues]" /></span>
        @if (expanded()) {
          <div class="extra"><ng-content select="[bqExtra]" /></div>
        }
      </span>
      @if (current() === undefined) {
        <span
          class="more"
          aria-hidden="true"
          [class.word]="hint()"
          [class.beside]="hintBeside()"
        >
          @if (hint()) {
            {{
              (expanded() ? 'LIST_ROW_SHOW_LESS' : 'LIST_ROW_SHOW_MORE')
                | translate
            }}
          }
          <ion-icon name="chevron-down-outline" />
        </span>
      }
    </div>
  `,
})
export class ListRowComponent {
  public readonly title = input.required<string>();
  public readonly subtitle = input('');
  /** Short text at the end of the title line, e.g. "Archived". */
  public readonly side = input('');
  /** Said after the title, starting with ', '. */
  public readonly said = input('');
  public readonly expanded = input(false);
  /** Choosing instead of opening: whether this entry is the one shown. */
  public readonly current = input<boolean | undefined>(undefined);
  /** The first card of a list names the gesture beside its chevron. */
  public readonly hint = input(false);
  /**
   * The words of the gesture stay beside the values where they fit: values
   * as one sentence, not as pairs that need their width.
   */
  public readonly hintBeside = input(false);
  /** Id of the part an open card adds; unique on the page. */
  public readonly panelId = input.required<string>();
  public readonly toggled = output<void>();

  public constructor() {
    addIcons({ chevronDownOutline });
  }
}
