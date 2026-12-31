import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { IonButtons, IonTitle, IonToolbar } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronBackOutline } from 'ionicons/icons';

/**
 * The bar at the top of a page: buttons at both ends (`header-slot`) and its title.
 *
 * With `dark` it lies on the dark head of a screen, in both modes, and what stands around
 * the title comes from there. A line below the title that leads somewhere is an
 * `app-head-line` in the place `header-line`. Where the head goes on below the bar and
 * rolls away under it, `rolled` puts what it was about in the place of the title: a name,
 * or what the page brings to `header-running`. That is only seen, as the title stays the
 * heading for a screen reader; a tap on it is to lead back up. On a wide screen the bar
 * keeps to the column of a brew, `--bq-brew-column`.
 */
@Component({
  selector: 'app-header',
  imports: [IonToolbar, IonButtons, IonTitle],
  styleUrl: './header.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.bq-on-head]': 'dark()',
    '[class.at-start]': 'start()',
  },
  template: `
    <ion-toolbar
      [class.bq-head]="singleLine() || dark() || main()"
      [class.bq-head--main]="main()"
    >
      <ion-buttons slot="start">
        <ng-content select="[header-slot=start]" />
      </ion-buttons>
      <ion-buttons slot="end">
        <ng-content select="[header-slot=end]" />
      </ion-buttons>
      @if (dark()) {
        <div class="titles" [class.rolled]="rolled()">
          <div class="shown">
            <h1 tabindex="-1" [attr.id]="titleId() || null">{{ title() }}</h1>
            <div class="line">
              {{ subtitle() }}<ng-content select="[header-line]" />
            </div>
          </div>
          @if (rolled() !== undefined) {
            <!-- A tap does not take the focus into what a screen reader cannot see. -->
            <button
              type="button"
              class="running"
              tabindex="-1"
              aria-hidden="true"
              (pointerdown)="$event.preventDefault()"
              (click)="runningPressed.emit()"
            >
              @if (runningName()) {
                <span class="name" dir="auto">{{ runningName() }}</span>
              }
              <ng-content select="[header-running]" />
            </button>
          }
        </div>
      } @else {
        <ion-title>
          @if (title()) {
            <!-- prettier-ignore -->
            <span role="heading" aria-level="1" [class.wrap]="!singleLine()">{{ title() }}@if (count() !== undefined) {&ngsp;<span class="count">{{ count() }}</span>}</span>
          }
          @if (subtitle()) {
            <p class="subtitle">
              <span>{{ subtitle() }}</span>
            </p>
          }
        </ion-title>
      }
    </ion-toolbar>
  `,
})
export class HeaderComponent {
  public readonly title = input.required<string>();
  /** On a dark head the quiet line below the title, where it leads nowhere. */
  public readonly subtitle = input<string>();
  /** A number after the title, such as the entries of a list. */
  public readonly count = input<number>();
  /** The title of a redesigned page: one line, ending in an ellipsis. */
  public readonly singleLine = input(false, { transform: booleanAttribute });

  /** The title of a tab: large, at the edge of what is below it. */
  public readonly main = input(false, { transform: booleanAttribute });

  /** On the dark head of a screen. What follows is for that alone. */
  public readonly dark = input(false, { transform: booleanAttribute });
  /** The title begins beside the first button instead of standing in the middle. */
  public readonly start = input(false, { transform: booleanAttribute });
  /** By it the page finds its title when that has to take the focus. */
  public readonly titleId = input<string>();
  public readonly runningName = input('');
  /** Whether the rest of the head has rolled away; undefined where none does. */
  public readonly rolled = input<boolean>();
  public readonly runningPressed = output<void>();

  public constructor() {
    // The plain Back chevron of the redesigned pages (_bq-blocks.scss).
    addIcons({ chevronBackOutline });
  }
}
