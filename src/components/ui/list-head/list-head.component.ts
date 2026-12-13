import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { IonIcon, IonSearchbar } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { optionsOutline, timeOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { SearchbarNameDirective } from '../../../directive/searchbar-name.directive';

type StencilElement = HTMLElement & {
  componentOnReady?: () => Promise<unknown>;
};

/**
 * A value the typed text names, offered as a filter (V5 T3): its field
 * ("Bean"), its name in three parts around the match, and its brews.
 */
export interface HeadSuggestion {
  readonly key: string;
  readonly field: string;
  readonly before: string;
  readonly match: string;
  readonly after: string;
  readonly count: string;
}

let ruler: CanvasRenderingContext2D | null | undefined;

/**
 * Whether `text` fits the text room of the search field `field`: its width
 * less the room its input keeps for the magnifier and the end.
 */
function fitsField(field: HTMLElement, text: string): boolean {
  const input = field.querySelector('input');
  if (!input) {
    return true;
  }
  const style = getComputedStyle(input);
  const room =
    field.getBoundingClientRect().width -
    parseFloat(style.paddingInlineStart) -
    parseFloat(style.paddingInlineEnd) -
    parseFloat(style.borderInlineStartWidth) -
    parseFloat(style.borderInlineEndWidth);
  ruler ??= document.createElement('canvas').getContext('2d');
  if (!ruler) {
    return true;
  }
  // The shorthand is empty where a part cannot be written in it.
  ruler.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  return ruler.measureText(text).width <= room;
}

/**
 * The head of a list (V4 2.1): its title, the search and beside it the one
 * button to sort and filter, named with the sorting (`filterSay`) and
 * counting the filters set. While the field has the focus and is empty, the
 * terms searched last in this list (`recent`) show below it (V5 T3).
 * What the page adds, e.g. its "+" button, follows right after the search,
 * so it comes next when tabbing.
 */
@Component({
  selector: 'app-list-head',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'list-head',
    // Capacitor's keyboard: Android back closes it, the field keeps the focus.
    '(window:keyboardWillShow)': 'keyboard.set(true)',
    '(window:keyboardWillHide)': 'keyboard.set(false)',
    '(focusout)': 'leave($event)',
  },
  imports: [IonSearchbar, IonIcon, SearchbarNameDirective, TranslatePipe],
  styleUrl: './list-head.component.scss',
  template: `
    <h1 #heading class="title" tabindex="-1" [id]="titleId()">{{ title() }}</h1>
    @if (searchable()) {
      <div class="search-row">
        <ion-searchbar
          #field
          class="bq-search"
          role="search"
          [value]="query()"
          [placeholder]="
            fits() ? searchName() : ('LIST_HEAD_SEARCH_SHORT' | translate)
          "
          [searchName]="searchName()"
          [debounce]="debounce()"
          (ionInput)="search($event)"
          (ionChange)="committed.emit($event.detail.value ?? '')"
          (ionFocus)="focused.set(true); recentOpen.set(true)"
          (ionBlur)="focused.set(false)"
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
      @if (showsSuggestions()) {
        <!-- A tap keeps the focus in the field until the value is chosen. -->
        <div
          class="suggestions"
          role="group"
          [attr.aria-label]="'LIST_HEAD_SUGGESTIONS' | translate"
          (pointerdown)="$event.preventDefault()"
        >
          @for (one of suggestions(); track one.key) {
            <button type="button" class="suggestion" (click)="suggest(one.key)">
              <ion-icon name="options-outline" aria-hidden="true" />
              <!-- Said in one piece; spans in a row would be said with a pause before each comma. -->
              <span class="visually-hidden"
                >{{ one.field }}, {{ one.before }}{{ one.match
                }}{{ one.after }}, {{ one.count }}</span
              >
              <span class="words" aria-hidden="true">
                <span class="field">{{ one.field }}</span>
                <span class="name"
                  >{{ one.before }}<b>{{ one.match }}</b
                  >{{ one.after }}</span
                >
              </span>
              <span class="count" aria-hidden="true">{{ one.count }}</span>
            </button>
          }
        </div>
      }
      @if (showsRecent()) {
        <!-- A tap keeps the focus in the field, which keeps the terms in view. -->
        <div
          class="recent"
          role="group"
          [attr.aria-label]="'LIST_HEAD_RECENT' | translate"
          (pointerdown)="$event.preventDefault()"
        >
          @for (term of recent(); track term) {
            <button type="button" class="term" (click)="pick(term)">
              <ion-icon name="time-outline" aria-hidden="true" />{{ term }}
            </button>
          }
          <button type="button" class="clear" (click)="clearRecent()">
            {{ 'LIST_HEAD_RECENT_CLEAR' | translate }}
          </button>
        </div>
      }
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
  /** The terms searched last in this list, newest first. */
  public readonly recent = input<readonly string[]>([]);
  /** Without entries there is nothing to search or sort. */
  public readonly searchable = input(true);
  /** Milliseconds the field waits after a keystroke before it reports the text. */
  public readonly debounce = input(0);
  /**
   * Name of the button: "Sort and filter, sorted by …, 2 filters set". A
   * list without a sort leaves it empty and has no button.
   */
  public readonly filterSay = input('');
  /** The filters set, not the sorting. */
  public readonly filterCount = input(0);
  public readonly searched = output<string>();
  /**
   * Whether the search is being used: it has the focus and the keyboard or a
   * text. Emitted when it changes.
   */
  public readonly typing = output<boolean>();
  /** The button to sort and filter was chosen. */
  public readonly filter = output<void>();
  /** A search to keep: committed with Enter or by leaving the field, or a term chosen. */
  public readonly committed = output<string>();
  /** "Clear history" was chosen. */
  public readonly recentCleared = output<void>();
  /** Values the typed text names, at most three. */
  public readonly suggestions = input<readonly HeadSuggestion[]>([]);
  /** The key of the suggestion chosen. */
  public readonly suggested = output<string>();
  /**
   * Whether the title has scrolled out of the content under the bar, which
   * then names the page (V5 T3 point 1). Emitted when it changes.
   */
  public readonly titleAway = output<boolean>();

  /** Whether the name fits the field as its placeholder; else "Search". */
  protected readonly fits = signal(true);
  private readonly field = viewChild('field', { read: ElementRef });
  private readonly heading =
    viewChild.required<ElementRef<HTMLElement>>('heading');
  protected readonly focused = signal(false);
  protected readonly keyboard = signal(false);
  /** Opened by the focus of the field, closed once the focus leaves the head. */
  protected readonly recentOpen = signal(false);
  protected readonly showsRecent = computed(
    () =>
      this.recentOpen() &&
      this.query().trim() === '' &&
      this.recent().length > 0,
  );
  protected readonly showsSuggestions = computed(
    () =>
      this.recentOpen() &&
      this.query().trim() !== '' &&
      this.suggestions().length > 0,
  );
  private readonly used = computed(
    () => this.focused() && (this.keyboard() || this.query().trim() !== ''),
  );

  public constructor() {
    addIcons({ optionsOutline, timeOutline });
    let used = false;
    effect(() => {
      if (this.used() !== used) {
        used = this.used();
        this.typing.emit(used);
      }
    });
    // Measured like the field draws it: the width follows screen and text size.
    effect((onCleanup) => {
      const field = this.field()?.nativeElement as StencilElement | undefined;
      const name = this.searchName();
      if (!field) {
        return;
      }
      const measure = () => this.fits.set(fitsField(field, name));
      const observer = new ResizeObserver(measure);
      observer.observe(field);
      void field.componentOnReady?.().then(measure);
      onCleanup(() => observer.disconnect());
    });
    effect((onCleanup) => {
      const heading = this.heading().nativeElement;
      let away = false;
      const observer = new IntersectionObserver(
        ([entry]) => {
          if (!entry.isIntersecting !== away) {
            away = !entry.isIntersecting;
            this.titleAway.emit(away);
          }
        },
        { root: heading.closest('ion-content') },
      );
      observer.observe(heading);
      onCleanup(() => observer.disconnect());
    });
  }

  protected search(event: CustomEvent<{ value?: string | null }>): void {
    this.searched.emit(event.detail.value ?? '');
  }

  protected pick(term: string): void {
    this.searched.emit(term);
    this.committed.emit(term);
    this.focusField();
  }

  /** The value becomes a filter; the field stays for the next search. */
  protected suggest(key: string): void {
    this.suggested.emit(key);
    this.focusField();
  }

  protected clearRecent(): void {
    this.recentCleared.emit();
    this.focusField();
  }

  /** The terms leave with the button chosen; the focus goes back to the field. */
  private focusField(): void {
    const field = this.field()?.nativeElement as
      (HTMLElement & { setFocus?: () => Promise<void> }) | undefined;
    void field?.setFocus?.();
  }

  protected leave(event: FocusEvent): void {
    const to = event.relatedTarget;
    const host = event.currentTarget as HTMLElement;
    if (!(to instanceof Node && host.contains(to))) {
      this.recentOpen.set(false);
    }
  }
}
