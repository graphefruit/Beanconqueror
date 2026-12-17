import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  signal,
  viewChild,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import { virtualListOf } from '../../virtual-list/virtual-list.component';

/**
 * The title of a list in its bar once the large title (`app-list-head`,
 * found by `titleId` on the same page) has scrolled out of its content;
 * chosen, it leads back to the top, on that title.
 */
@Component({
  selector: 'app-bar-title',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `
    <!-- Kept in the DOM, hidden: it finds the page it belongs to. The name
         starts with the text shown; a hidden part beside it would be read
         after a pause, as "Title . Back to top". -->
    <button
      #bar
      type="button"
      [hidden]="!away()"
      [attr.aria-label]="title() + '. ' + ('LIST_HEAD_TO_TOP' | translate)"
      (click)="toTop()"
    >
      {{ title() }}
    </button>
  `,
  styles: `
    :host {
      display: contents;
    }

    /* One line, 2 after Back; without Back 4 in, so its text lines up with
       the gutter of the list. */
    button {
      min-width: 0;
      max-width: 100%;
      min-height: var(--bq-touch-target);
      margin-inline-start: calc(var(--bq-space-1) / 2);
      padding: 0 var(--bq-space-2);
      overflow: hidden;
      border: 0;
      border-radius: var(--bq-radius-tile);
      background: transparent;
      color: var(--bq-text-primary);
      font: inherit;
      font-size: var(--bq-type-body);
      font-weight: 700;
      text-overflow: ellipsis;
      white-space: nowrap;
      cursor: pointer;

      &[hidden] {
        display: none;
      }

      &:focus-visible {
        outline: var(--bq-focus-ring-width) solid var(--bq-focus-ring);
        outline-offset: calc(-1 * var(--bq-focus-ring-width));
      }
    }

    :host(:first-child) button {
      margin-inline-start: var(--bq-space-1);
    }
  `,
})
export class BarTitleComponent {
  public readonly title = input.required<string>();
  /** The id of the large title of the list. */
  public readonly titleId = input.required<string>();

  protected readonly away = signal(false);
  private readonly bar =
    viewChild.required<ElementRef<HTMLButtonElement>>('bar');

  public constructor() {
    // After rendering: the title lives in the content, rendered after the bar.
    afterRenderEffect((onCleanup) => {
      const heading = this.heading();
      if (!heading) {
        return;
      }
      const observer = new IntersectionObserver(
        // A fast fling reports several changes at once; the last one holds.
        (entries) => this.away.set(!entries.at(-1)?.isIntersecting),
        { root: heading.closest('ion-content') },
      );
      observer.observe(heading);
      onCleanup(() => observer.disconnect());
    });
  }

  /**
   * Without motion, which also suits reduced motion. A virtual list jumps
   * itself, so it renders only the rows at the top again.
   */
  protected toTop(): void {
    const heading = this.heading();
    const content = heading?.closest('ion-content');
    const rows = content?.querySelector('app-virtual-list');
    const list = rows ? virtualListOf(rows) : undefined;
    if (list) {
      list.scrollToTop();
    } else {
      void content?.scrollToTop(0);
    }
    heading?.focus({ preventScroll: true });
  }

  /**
   * Ionic keeps earlier pages in the DOM, possibly the same page twice: the
   * title is looked up in the page whose header holds this bar.
   */
  private heading(): HTMLElement | null {
    const page = this.bar().nativeElement.closest('ion-header')?.parentElement;
    return page?.querySelector<HTMLElement>(`[id="${this.titleId()}"]`) ?? null;
  }
}
