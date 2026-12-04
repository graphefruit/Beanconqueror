import { Directive, inject, input } from '@angular/core';
import { Router } from '@angular/router';

/**
 * Opens a page from a row (ion-item) as routerLink would, but keeps the row a
 * button. With routerLink the item gets an href and renders a link, and
 * TalkBack reads the lines of a link one by one ("Scale", then "Not set up")
 * where it reads a button as one ("Scale, Not set up, button").
 *
 * A `null` link leaves the click to the row, as beside the hub on a tablet,
 * where the page opens in the pane. `rowLinkFocus` names the setting that
 * the page focuses.
 */
@Directive({
  selector: 'ion-item[rowLink]',
  host: { button: '', '(click)': 'open()' },
})
export class RowLinkDirective {
  private readonly router = inject(Router);

  public readonly rowLink = input.required<string | readonly string[] | null>();
  public readonly rowLinkFocus = input<string>();

  protected open(): void {
    const link = this.rowLink();
    if (link === null) {
      return;
    }
    const focus = this.rowLinkFocus();
    void this.router.navigate(
      typeof link === 'string' ? [link] : [...link],
      focus === undefined ? undefined : { queryParams: { focus } },
    );
  }
}
