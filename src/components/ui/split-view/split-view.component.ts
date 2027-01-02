import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Which columns show: list and detail side by side, or one of them. */
export type SplitShown = 'both' | 'list' | 'detail';

/**
 * List | detail side by side on a wide tablet (TabletLayoutService.split):
 * the list (`[bqList]`) in a column of 360, the detail
 * (`[bqDetail]`) in a region named by its heading (`labelledBy`) beside it.
 * The list comes first in the DOM, so it is read and tabbed first. Each
 * column scrolls on its own; one that holds an ion-content fills it.
 * `show` keeps both columns in place where one alone shows: the list on a
 * phone, the detail after turning a tablet while a form is open in it, so
 * neither the list nor the form and its input are built anew.
 */
@Component({
  selector: 'app-split-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'bq-split',
    '[class.bq-split--list]': "show() === 'list'",
    '[class.bq-split--detail]': "show() === 'detail'",
  },
  template: `
    <div class="bq-split-list"><ng-content select="[bqList]" /></div>
    @if (show() !== 'list') {
      <section class="bq-split-detail" [attr.aria-labelledby]="labelledBy()">
        <ng-content select="[bqDetail]" />
      </section>
    }
  `,
})
export class SplitViewComponent {
  /** Id of the heading that names the detail region; none while the column is empty. */
  public readonly labelledBy = input.required<string | undefined>();
  public readonly show = input<SplitShown>('both');
}
