import {
  afterNextRender,
  afterRenderEffect,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline, optionsOutline, searchOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { leadUpWithHardwareBack } from '../../classes/angular/lead-one-level-up';
import { refitOnResize } from '../../classes/angular/refit-on-resize';
import { focusAfterRender } from '../../services/a11y/focus-when-shown';
import { HeaderButtonComponent } from '../header/header-button.component';
import { headBelowBar } from '../header/rolling-heads';
import { largeTextOfApp } from '../ui/cell-grid/large-text';
import { virtualListOf } from '../virtual-list/virtual-list.component';
import { ListHeadComponent } from './list-head.component';
import { ListSearchComponent } from './list-search.component';

/**
 * The large title of a list in its bar, in the place `header-title` of an
 * `app-header`. Once the search below it (`app-list-head` on the same page) has
 * rolled away, the title is smaller, a tap on it leads back to the top, and the
 * bar holds the search and the button to sort and filter. The search opens in
 * the bar; closed, the list is back where it was.
 */
@Component({
  selector: 'app-bar-title',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HeaderButtonComponent, IonIcon, ListSearchComponent, TranslatePipe],
  styleUrl: './bar-title.component.scss',
  host: {
    '[class.bq-head-goes-on]':
      '!!list()?.searchable() && !rolled() && !searching()',
    '[class.centred]': 'centred()',
    '[class.searching]': 'searching()',
  },
  template: `
    @let head = list();
    <div class="title">
      <h1
        #heading
        tabindex="-1"
        [id]="titleId()"
        [attr.aria-level]="inPane() ? 2 : null"
        [class.small]="small()"
        [class.wraps]="centred() || !head?.searchable()"
      >
        <span>{{ title() }}</span>
      </h1>
      @if (rolled() && !searching()) {
        <!-- The name starts with the text shown; a hidden part beside it would
             be read after a pause, as "Title . Back to top". -->
        <button
          type="button"
          class="to-top"
          [attr.aria-label]="title() + '. ' + ('LIST_HEAD_TO_TOP' | translate)"
          (click)="toTop()"
        ></button>
      }
    </div>
    @if (head && !searching()) {
      @if (rolled() && head.searchable()) {
        <app-header-button
          class="roll"
          icon="search-outline"
          buttonClass="search"
          [ariaLabel]="head.searchName()"
          (clicked)="openSearch()"
        />
      }
      @if (head.filterLabel() && (rolled() || !head.searchable())) {
        <app-header-button
          icon="options-outline"
          buttonClass="filter"
          hasPopup="dialog"
          [class.roll]="head.searchable()"
          [ariaLabel]="head.filterLabel()"
          [count]="head.filterCount()"
          (clicked)="head.filterPressed.emit()"
        />
      }
    }
    @if (head && searching()) {
      <app-list-search
        inBar
        [of]="head"
        (keydown.escape)="escape($event, head)"
      >
        <button
          type="button"
          class="close"
          [attr.aria-label]="'LIST_HEAD_SEARCH_CLOSE' | translate"
          (click)="closeSearch(head)"
        >
          <ion-icon name="close-outline" aria-hidden="true" />
        </button>
      </app-list-search>
    }
  `,
})
export class BarTitleComponent {
  public readonly title = input.required<string>();
  public readonly titleId = input.required<string>();
  /** Beside a list, whose title is the heading of the page. */
  public readonly inPane = input(false);
  /** Small and in the middle, as on any page that "×" closes: a choice, not a list. */
  public readonly centred = input(false, { transform: booleanAttribute });

  private readonly injector = inject(Injector);
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly heading =
    viewChild.required<ElementRef<HTMLElement>>('heading');
  private readonly search = viewChild(ListSearchComponent);
  private readonly large = largeTextOfApp();
  /** What the list has below the bar, once it is there. */
  private readonly below = headBelowBar(ListHeadComponent);
  protected readonly list = computed(() => this.below()?.block);
  protected readonly rolled = computed(() => this.below()?.rolled() ?? false);
  protected readonly searching = signal(false);
  /** The title does not fit beside the buttons in its full size. */
  private readonly tooLong = signal(false);
  /** Beside a search the bar keeps its height, so the title gets smaller instead of wrapping. */
  protected readonly small = computed(
    () =>
      !this.centred() &&
      !!this.list()?.searchable() &&
      (this.tooLong() || (this.rolled() && !this.large())),
  );
  /** Goes back to where the list was as its search opened. */
  private backToPlace?: () => void;
  private isScrollingBack = false;

  public constructor() {
    addIcons({ closeOutline, optionsOutline, searchOutline });
    // Android back closes the search, as Escape does in its field.
    leadUpWithHardwareBack(this.searching, () => {
      const head = this.list();
      if (head) {
        this.closeSearch(head);
      }
    });
    effect(() => this.list()?.fieldInBar.set(this.search()));
    // Before the bar and the head change over: the button that has the focus
    // is about to go, and the same one of the other takes it.
    effect(() => {
      const rolled = this.rolled();
      const active = document.activeElement;
      const page = this.host.closest('ion-header')?.parentElement;
      if (!active || !page?.contains(active)) {
        return;
      }
      if (active.matches('ion-button.filter')) {
        this.focus(() => page.querySelector('ion-button.filter'));
      } else if (!rolled && active.matches('ion-button.search, .to-top')) {
        this.focus(() => this.heading().nativeElement);
      }
    });
    // What the search finds is read from its start.
    let asked = '';
    effect(() => {
      const query = this.list()?.query() ?? '';
      if (query !== asked && this.searching()) {
        untracked(() => this.scrollToTop());
      }
      asked = query;
    });
    afterRenderEffect(() => {
      this.title();
      this.rolled();
      this.list()?.filterLabel();
      untracked(() => this.fit());
    });
    refitOnResize(this.heading, () => this.fit());
  }

  protected toTop(): void {
    this.scrollToTop();
    this.heading().nativeElement.focus({ preventScroll: true });
  }

  protected openSearch(): void {
    const rows = this.rows();
    const scroller =
      this.content()?.shadowRoot?.querySelector('[part="scroll"]');
    const top = scroller?.scrollTop ?? 0;
    const anchor = rows?.anchor() ?? null;
    this.backToPlace = () =>
      rows
        ? rows.restore(anchor)
        : this.afterRender(() => this.scrollBack(scroller, top));

    // The row goes, and what is on the screen stays where it is.
    const height = scroller?.scrollHeight ?? 0;
    this.list()?.searchInBar.set(true);
    this.searching.set(true);
    this.afterRender(() => {
      const gone = height - (scroller?.scrollHeight ?? 0);
      scroller?.scrollTo({ top: top - gone });
      this.search()?.focus();
    });
  }

  /** Ionic listens for the key on the document and would close the dialog around the list. */
  protected escape(event: Event, head: ListHeadComponent): void {
    event.stopPropagation();
    this.closeSearch(head);
  }

  /** The whole list again, where it was, with the focus on what opened the search. */
  protected closeSearch(head: ListHeadComponent): void {
    this.searching.set(false);
    head.searchInBar.set(false);
    head.typing.emit(false);
    if (head.query() !== '') {
      head.searched.emit('');
    }
    this.backToPlace?.();
    // It comes back once the list is there, some frames later.
    let frames = 0;
    this.focus(
      () =>
        this.host.querySelector<HTMLElement>('ion-button.search') ??
        (!this.isScrollingBack && ++frames > 10
          ? this.heading().nativeElement
          : null),
    );
  }

  /**
   * Rows that are drawn anew get their height some frames later, and until then the page is
   * too short for the place.
   */
  private scrollBack(
    scroller: Element | null | undefined,
    top: number,
    frame = 0,
  ): void {
    scroller?.scrollTo({ top });
    this.isScrollingBack =
      !!scroller && scroller.scrollTop < top - 1 && frame < 30;
    if (this.isScrollingBack) {
      requestAnimationFrame(() => this.scrollBack(scroller, top, frame + 1));
    }
  }

  /**
   * Without motion, which also suits reduced motion. A virtual list jumps
   * itself, so it renders only the rows at the top again.
   */
  private scrollToTop(): void {
    const rows = this.rows();
    if (rows) {
      rows.scrollToTop();
    } else {
      void this.content()?.scrollToTop(0);
    }
  }

  private content(): HTMLIonContentElement | null | undefined {
    return this.below()?.element.closest('ion-content');
  }

  private rows(): ReturnType<typeof virtualListOf> {
    const rows = this.content()?.querySelector('app-virtual-list');
    return rows ? virtualListOf(rows) : undefined;
  }

  private focus(target: () => HTMLElement | null): void {
    focusAfterRender(this.injector, target);
  }

  private afterRender(then: () => void): void {
    afterNextRender(then, { injector: this.injector });
  }

  private fit(): void {
    const heading = this.heading().nativeElement;
    heading.classList.add('measuring');
    const width = heading.querySelector('span')?.offsetWidth ?? 0;
    heading.classList.remove('measuring');
    this.tooLong.set(width > heading.clientWidth);
  }
}
