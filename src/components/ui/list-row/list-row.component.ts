import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronDownOutline } from 'ionicons/icons';

/**
 * The card of an entry in a list (V5 T1, T10): one button with a picture
 * (`[bqLead]`), the name, a line below it in parts, which wrap as a whole,
 * and the arrow at its end, which
 * opens and closes the card (aria-expanded) and takes a tap anywhere on the
 * card. The values (`[bqValues]`) follow and stay as they are when it opens;
 * an open card adds its actions right below them, then what only an open
 * card shows (`[bqExtra]`). A screen reader says the title and then `said`,
 * the values in words (", 12 brews, …"), as the name of the button; the line
 * below the title and the values are only shown. Beside a detail on a wide
 * tablet (`current` set), the button chooses the entry instead and marks the
 * chosen one (aria-current).
 */
@Component({
  selector: 'app-list-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon],
  styleUrl: './list-row.component.scss',
  host: {
    '[class.open]': 'expanded()',
    '[class.current]': 'current() === true',
  },
  template: `
    <!-- The button is named by its title and by \`said\`, the values in
         words, in one name: a hidden text of its own would be a block to
         the browser, with a space before its comma. -->
    <button
      type="button"
      class="head"
      [attr.aria-label]="name()"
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
          <!-- Words apart, so that only one wider than its line is
               hyphenated; a line break here would add a space. -->
          <!-- prettier-ignore -->
          <span class="title"><span class="first">{{ words().first }}</span>@for (word of words().rest; track $index) {{{ ' ' }}<span class="word">{{ word }}</span>}</span>
          @if (side()) {
            <span class="side" aria-hidden="true">{{ side() }}</span>
          }
        </span>
        @if (subtitle().length > 0) {
          <span class="sub" aria-hidden="true"
            ><span class="parts">
              @for (part of subtitle(); track $index) {
                <span class="part">{{ part }}</span>
              }
            </span></span
          >
        }
      </span>
      @if (current() === undefined) {
        <ion-icon
          class="chevron"
          name="chevron-down-outline"
          aria-hidden="true"
        />
      }
    </button>
    <div class="values" aria-hidden="true">
      <ng-content select="[bqValues]" />
    </div>
    @if (expanded()) {
      <div class="panel" [id]="panelId()">
        <ng-content />
      </div>
      <div class="extra"><ng-content select="[bqExtra]" /></div>
    }
  `,
})
export class ListRowComponent {
  public readonly title = input.required<string>();
  /** The parts of the line below the title: "Hand grinder", "yesterday". */
  public readonly subtitle = input<readonly string[]>([]);
  /** Short text at the end of the title line, e.g. "Archived". */
  public readonly side = input('');
  /** Said after the title, starting with ', '. */
  public readonly said = input('');
  public readonly expanded = input(false);
  /** Choosing instead of opening: whether this entry is the one shown. */
  public readonly current = input<boolean | undefined>(undefined);
  /** Id of the part an open card adds; unique on the page. */
  public readonly panelId = input.required<string>();
  public readonly toggled = output<void>();

  protected readonly name = computed(() => `${this.title()}${this.said()}`);

  protected readonly words = computed(() => {
    const [first, ...rest] = this.title().split(' ');
    return { first, rest };
  });

  public constructor() {
    addIcons({ chevronDownOutline });
  }
}
