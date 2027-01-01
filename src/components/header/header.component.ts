import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { IonButtons, IonToolbar } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronBackOutline } from 'ionicons/icons';

import { largeTextOfApp } from '../ui/cell-grid/large-text';

/**
 * The bar at the top of a page or of a dialog that fills the screen: buttons at both ends
 * (`header-slot`) and its title. It lies on the dark head in both modes (`_on-head.scss`),
 * and what stands around the title comes from there. A list brings its large title in the
 * place `header-title` (`app-bar-title`) and leaves `title` empty.
 *
 * A line below the title that leads somewhere is an `app-head-line` in the place
 * `header-line`. Where the head goes on below the bar and rolls away under it, `rolled`
 * puts what it was about in the place of the title: a name, or what the page brings to
 * `header-running`. That is only seen, as the title stays the heading for a screen reader;
 * a tap on it is to lead back up.
 */
@Component({
  selector: 'app-header',
  imports: [IonToolbar, IonButtons],
  styleUrl: './header.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.at-start]': 'start()' },
  template: `
    <ion-toolbar class="bq-head">
      <ion-buttons slot="start">
        <ng-content select="[header-slot=start]" />
      </ion-buttons>
      <ion-buttons slot="end">
        <ng-content select="[header-slot=end]" />
      </ion-buttons>
      @if (title()) {
        <div
          class="titles"
          [class.rolled]="rolled()"
          [class.two-lines]="large()"
        >
          <div class="shown">
            @if (isH2()) {
              <h2
                tabindex="-1"
                [attr.id]="titleId() || null"
                [textContent]="title()"
              ></h2>
            } @else {
              <h1
                tabindex="-1"
                [attr.id]="titleId() || null"
                [attr.aria-level]="inPane() ? 2 : null"
                [textContent]="title()"
              ></h1>
            }
            <div class="line">
              @if (subtitle()) {
                <span>{{ subtitle() }}</span>
              }
              <ng-content select="[header-line]" />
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
              @if (runningState()) {
                <span class="in-bar" [class.large]="large()">
                  <span class="who" dir="auto">{{ runningName() }}</span>
                  <span class="state">{{ runningState() }}</span>
                </span>
              } @else if (runningName()) {
                <span class="name" dir="auto">{{ runningName() }}</span>
              }
              <ng-content select="[header-running]" />
            </button>
          }
        </div>
      } @else {
        <ng-content select="[header-title]" />
      }
    </ion-toolbar>
  `,
})
export class HeaderComponent {
  public readonly title = input('');
  /** The quiet line below the title, where it leads nowhere. */
  public readonly subtitle = input<string>();
  /** The title begins beside the first button instead of standing in the middle. */
  public readonly start = input(false, { transform: booleanAttribute });
  /** By it the page finds its title when that has to take the focus. */
  public readonly titleId = input<string>();
  /** Beside a list, whose title is the heading of the page. */
  public readonly inPane = input(false, { transform: booleanAttribute });
  /**
   * The same as a real h2, as some browsers and tools take the level from the tag and not
   * from aria-level.
   */
  public readonly isH2 = input(false, { transform: booleanAttribute });
  public readonly runningName = input('');
  /** A word behind that name, which would be out of sight with the head: "connected". */
  public readonly runningState = input('');
  /** Whether the rest of the head has rolled away; undefined where none does. */
  public readonly rolled = input<boolean>();
  public readonly runningPressed = output<void>();
  protected readonly large = largeTextOfApp();

  public constructor() {
    // The plain Back chevron of the pages (_bq-blocks.scss).
    addIcons({ chevronBackOutline });
  }
}
