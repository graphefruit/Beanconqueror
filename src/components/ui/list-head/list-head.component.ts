import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { IonIcon, IonSearchbar } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { optionsOutline } from 'ionicons/icons';

import { SearchbarNameDirective } from '../../../directive/searchbar-name.directive';

/**
 * The head of a list (V4 2.1): its title, the search and beside it the one
 * button to sort and filter, named with the sorting (`filterSay`) and
 * counting the filters set. What the page adds, e.g. its "+" button, follows
 * right after the search, so it comes next when tabbing.
 */
@Component({
  selector: 'app-list-head',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonSearchbar, IonIcon, SearchbarNameDirective],
  styleUrl: './list-head.component.scss',
  template: `
    <h1 class="title" tabindex="-1" [id]="titleId()">{{ title() }}</h1>
    @if (searchable()) {
      <div class="search-row">
        <ion-searchbar
          class="bq-search"
          role="search"
          [value]="query()"
          [placeholder]="searchName()"
          [searchName]="searchName()"
          (ionInput)="search($event)"
        />
        @if (filterSay()) {
          <button
            type="button"
            class="filter"
            aria-haspopup="dialog"
            [attr.aria-label]="filterSay()"
            (click)="filter.emit()"
          >
            <ion-icon name="options-outline" aria-hidden="true" />
            @if (filterCount() > 0) {
              <span class="badge" aria-hidden="true">{{ filterCount() }}</span>
            }
          </button>
        }
      </div>
    }
    <ng-content />
  `,
})
export class ListHeadComponent {
  public readonly title = input.required<string>();
  public readonly titleId = input.required<string>();
  /** What the search finds, e.g. "Search grinders": placeholder and name. */
  public readonly searchName = input.required<string>();
  public readonly query = input('');
  /** Without entries there is nothing to search or sort. */
  public readonly searchable = input(true);
  /**
   * Name of the button: "Sort and filter, sorted by …, 2 filters set". A
   * list without a sort leaves it empty and has no button.
   */
  public readonly filterSay = input('');
  /** The filters set, not the sorting. */
  public readonly filterCount = input(0);
  public readonly searched = output<string>();
  /** The button to sort and filter was chosen. */
  public readonly filter = output<void>();

  public constructor() {
    addIcons({ optionsOutline });
  }

  protected search(event: CustomEvent<{ value?: string | null }>): void {
    this.searched.emit(event.detail.value ?? '');
  }
}
