import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { addIcons } from 'ionicons';
import { optionsOutline } from 'ionicons/icons';

import { HeaderButtonComponent } from '../header/header-button.component';
import { rollsAwayUnderBar } from '../header/rolling-heads';
import {
  HeadSuggestion,
  ListSearchComponent,
  SearchOfList,
} from './list-search.component';

/**
 * What the dark head of a list has below its bar: the search and, at its end,
 * the button to sort and filter. It rolls away with the list; the bar
 * (`app-bar-title`) holds the title and then takes over both. A list with
 * nothing to search has only the bar.
 * What the page adds, e.g. its "+" button, follows right after the search,
 * so it comes next when tabbing.
 */
@Component({
  selector: 'app-list-head',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HeaderButtonComponent, ListSearchComponent],
  styleUrl: './list-head.component.scss',
  template: `
    @if (searchable()) {
      <div class="search-row bq-on-head" [hidden]="searchInBar()">
        @if (lead()) {
          <p class="lead" dir="auto">{{ lead() }}</p>
        }
        <app-list-search [of]="this" />
        @if (filterLabel()) {
          <!-- One of the two buttons is there for all: this one or that of the bar. -->
          <app-header-button
            icon="options-outline"
            hasPopup="dialog"
            [class.rolled]="rolled()"
            [buttonClass]="rolled() ? '' : 'filter'"
            [ariaLabel]="filterLabel()"
            [count]="filterCount()"
            (clicked)="filterPressed.emit()"
          />
        }
      </div>
    }
    <ng-content />
  `,
})
export class ListHeadComponent implements SearchOfList {
  /** What the search finds, e.g. "Search grinders": placeholder and name. */
  public readonly searchName = input('');
  public readonly query = input('');
  /** The terms searched last in this list, newest first. */
  public readonly recent = input<readonly string[]>([]);
  /** Without entries there is nothing to search. */
  public readonly searchable = input(true);
  /** A quiet line above the search, as what has no room in the bar at large text. */
  public readonly lead = input('');
  /** Milliseconds the field waits after a keystroke before it reports the text. */
  public readonly debounce = input(0);
  /** Names the button to sort and filter with what is set; without it there is none. */
  public readonly filterLabel = input('');
  /** How many filters are set. */
  public readonly filterCount = input(0);
  public readonly filterPressed = output<void>();
  public readonly searched = output<string>();
  /** The field got the focus. */
  public readonly entered = output<void>();
  /**
   * Whether the search is being used: it has the focus and the keyboard or a
   * text. Emitted when it changes.
   */
  public readonly typing = output<boolean>();
  /** A search to keep: committed with Enter or by leaving the field, or a term chosen. */
  public readonly committed = output<string>();
  /** "Clear history" was chosen. */
  public readonly recentCleared = output<void>();
  /** Values the typed text names, at most three. */
  public readonly suggestions = input<readonly HeadSuggestion[]>([]);
  /** The key of the suggestion chosen. */
  public readonly suggested = output<string>();

  /** The bar holds the search meanwhile, so this row makes room. */
  public readonly searchInBar = signal(false);
  /** The field in the bar, while the bar holds the search. */
  public readonly fieldInBar = signal<ListSearchComponent | undefined>(
    undefined,
  );
  protected readonly rolled = rollsAwayUnderBar(this).rolled;

  private readonly search = viewChild(ListSearchComponent);

  public constructor() {
    addIcons({ optionsOutline });
  }

  /**
   * Into the search field, in the bar where that holds it, e.g. once its text was
   * taken out from elsewhere.
   */
  public focusSearch(): void {
    (this.fieldInBar() ?? this.search())?.focus();
  }
}
