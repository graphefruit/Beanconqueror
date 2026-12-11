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

import { LongPressDirective } from '../../../directive/long-press.directive';

/**
 * The card of an entry in a list (V5 T1, T10): one button with a picture
 * (`[bqLead]`), the name, a line below it in parts, which wrap as a whole,
 * and the arrow at its end, which
 * opens and closes the card (aria-expanded) and takes a tap anywhere on the
 * card. The values (`[bqValues]`) follow and stay as they are when it opens;
 * an open card adds what only it shows (`[bqExtra]`), then its actions as
 * the last line (V5-01 b). A long press of the time of the platform, the
 * context menu key or Shift+F10 is `held`, which opens the sheet of "…".
 * A screen reader says the title and then `said`,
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
  hostDirectives: [
    { directive: LongPressDirective, outputs: ['long-press: held'] },
  ],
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
          <!-- Words apart, so that only one wider than its line is
               hyphenated; a line break here would add a space. -->
          <!-- prettier-ignore -->
          <span class="title"><span class="first">{{ words().first }}</span>@for (word of words().rest; track $index) {{{ ' ' }}<span class="word">{{ word }}</span>}<span class="visually-hidden">{{ said() }}</span></span>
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
    <div class="values" [attr.aria-hidden]="valuesHidden() || null">
      <ng-content select="[bqValues]" />
    </div>
    @if (expanded()) {
      <div class="extra"><ng-content select="[bqExtra]" /></div>
      <div class="panel" [id]="panelId()">
        <ng-content />
      </div>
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
  /**
   * Whether the values are only shown, said by `said`. A card with a button
   * among its values (the heart of a brew) hides the shown words itself.
   */
  public readonly valuesHidden = input(true);
  /** Id of the part an open card adds; unique on the page. */
  public readonly panelId = input.required<string>();
  public readonly toggled = output<void>();

  protected readonly words = computed(() => {
    const [first, ...rest] = this.title().split(' ');
    return { first, rest };
  });

  public constructor() {
    addIcons({ chevronDownOutline });
  }
}
