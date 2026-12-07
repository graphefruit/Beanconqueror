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
import { optionsOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { SearchbarNameDirective } from '../../../directive/searchbar-name.directive';

type StencilElement = HTMLElement & {
  componentOnReady?: () => Promise<unknown>;
};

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
 * counting the filters set. What the page adds, e.g. its "+" button, follows
 * right after the search, so it comes next when tabbing.
 */
@Component({
  selector: 'app-list-head',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'list-head',
    // Capacitor's keyboard: Android back closes it, the field keeps the focus.
    '(window:keyboardWillShow)': 'keyboard.set(true)',
    '(window:keyboardWillHide)': 'keyboard.set(false)',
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
          (ionInput)="search($event)"
          (ionFocus)="focused.set(true)"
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
  /**
   * Whether the search is being used: it has the focus and the keyboard or a
   * text. Emitted when it changes.
   */
  public readonly typing = output<boolean>();
  /** The button to sort and filter was chosen. */
  public readonly filter = output<void>();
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
  private readonly used = computed(
    () => this.focused() && (this.keyboard() || this.query().trim() !== ''),
  );

  public constructor() {
    addIcons({ optionsOutline });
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
}
