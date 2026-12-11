import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

/**
 * The one line of a narrowed list under its search (V5 T3 point 2), never
 * chips: "3 filters · 4 of 312 beans", of the same height however many
 * filters are set. The line opens the sheet "Sort and filter", × beside it
 * resets the filters; the page offers to undo that.
 */
@Component({
  selector: 'app-filter-line',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, TranslatePipe],
  styleUrl: './filter-line.component.scss',
  template: `
    <button
      type="button"
      class="line"
      aria-haspopup="dialog"
      [attr.aria-label]="said()"
      (click)="opened.emit()"
    >
      @if (filters()) {
        <strong>{{ filters() }}</strong><span> · </span>
      }
      <span>{{ status() }}</span>
    </button>
    @if (filters()) {
      <button
        type="button"
        class="reset"
        [attr.aria-label]="'LIST_FILTER_RESET_ALL' | translate"
        (click)="cleared.emit()"
      >
        <ion-icon name="close-outline" aria-hidden="true" />
      </button>
    }
  `,
})
export class FilterLineComponent {
  /** "3 filters"; empty while only a search narrows the list. */
  public readonly filters = input('');
  /** "4 of 312 beans". */
  public readonly status = input.required<string>();
  public readonly opened = output<void>();
  public readonly cleared = output<void>();

  /**
   * "3 filters, 4 of 312 beans" as one name: Chrome said a hidden comma
   * after the count with a pause before it.
   */
  protected readonly said = computed(() =>
    [this.filters(), this.status()].filter((part) => !!part).join(', '),
  );

  public constructor() {
    addIcons({ closeOutline });
  }
}
