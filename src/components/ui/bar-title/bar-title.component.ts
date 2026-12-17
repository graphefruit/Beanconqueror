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
    <!-- Kept in the DOM, hidden: it finds the page it belongs to. -->
    <button #bar type="button" [hidden]="!away()" (click)="toTop()">
      {{ title()
      }}<span class="visually-hidden"
        >. {{ 'LIST_HEAD_TO_TOP' | translate }}</span
      >
    </button>
  `,
  styles: `
    :host {
      display: contents;
    }

    /* 17/600 after Back, one line. */
    button {
      min-width: 0;
      max-width: 100%;
      min-height: var(--bq-touch-target);
      padding: 0 var(--bq-space-2);
      overflow: hidden;
      border: 0;
      border-radius: var(--bq-radius-tile);
      background: transparent;
      color: var(--bq-text-primary);
      font: inherit;
      font-size: var(--bq-type-backlink);
      font-weight: 600;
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
        ([entry]) => this.away.set(!entry.isIntersecting),
        { root: heading.closest('ion-content') },
      );
      observer.observe(heading);
      onCleanup(() => observer.disconnect());
    });
  }

  /** Without motion: the jump also suits reduced motion. */
  protected toTop(): void {
    const heading = this.heading();
    void heading?.closest('ion-content')?.scrollToTop(0);
    heading?.focus({ preventScroll: true });
  }

  /** Ionic keeps earlier pages in the DOM: the title is looked up in this one. */
  private heading(): HTMLElement | null {
    const bar = this.bar().nativeElement;
    const page = bar.closest('.ion-page') ?? bar.ownerDocument;
    return page.querySelector<HTMLElement>(`[id="${this.titleId()}"]`);
  }
}
