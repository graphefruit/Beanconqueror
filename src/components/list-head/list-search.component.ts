import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  input,
  OutputEmitterRef,
  Signal,
  signal,
  viewChild,
} from '@angular/core';

import { IonIcon, IonSearchbar } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { optionsOutline, timeOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { SearchbarNameDirective } from '../../directive/searchbar-name.directive';
import { focusWhenShown } from '../../services/a11y/focus-when-shown';

/**
 * A value the typed text names, offered as a filter: its field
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

/** The search of a list as its head holds it (ListHeadComponent). */
export interface SearchOfList {
  readonly searchName: Signal<string>;
  readonly query: Signal<string>;
  readonly recent: Signal<readonly string[]>;
  readonly debounce: Signal<number>;
  readonly suggestions: Signal<readonly HeadSuggestion[]>;
  readonly searched: OutputEmitterRef<string>;
  readonly entered: OutputEmitterRef<void>;
  readonly typing: OutputEmitterRef<boolean>;
  readonly committed: OutputEmitterRef<string>;
  readonly recentCleared: OutputEmitterRef<void>;
  readonly suggested: OutputEmitterRef<string>;
}

/**
 * The search field of a list, on its dark head. While it has the focus and is
 * empty, the terms searched last in this list show below it, with a text the
 * values that text names. It stands in the head of the list and, once that has
 * rolled away, in the bar: both are the one search of the list (`of`).
 */
@Component({
  selector: 'app-list-search',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.in-bar]': 'inBar()',
    // Capacitor's keyboard: Android back closes it, the field keeps the focus.
    '(window:keyboardWillShow)': 'keyboard.set(true)',
    '(window:keyboardWillHide)': 'keyboard.set(false)',
    '(focusout)': 'leave($event)',
  },
  imports: [IonSearchbar, IonIcon, SearchbarNameDirective, TranslatePipe],
  styleUrl: './list-search.component.scss',
  template: `
    <div class="entry">
      <ion-searchbar
        #field
        class="bq-search"
        role="search"
        [value]="of().query()"
        [showClearButton]="inBar() ? 'never' : 'always'"
        [searchName]="of().searchName()"
        namePlaceholder
        [debounce]="of().debounce()"
        (ionInput)="search($event)"
        (ionChange)="of().committed.emit($event.detail.value ?? '')"
        (ionFocus)="enter()"
        (ionBlur)="focused.set(false)"
      />
      <ng-content />
    </div>
    @if (showsSuggestions()) {
      <!-- A tap keeps the focus in the field until the value is chosen. -->
      <div
        class="suggestions"
        role="group"
        [attr.aria-label]="'LIST_HEAD_SUGGESTIONS' | translate"
        (pointerdown)="$event.preventDefault()"
      >
        @for (one of of().suggestions(); track one.key) {
          <button type="button" class="suggestion" (click)="suggest(one.key)">
            <ion-icon name="options-outline" aria-hidden="true" />
            <!-- Said in one piece; spans in a row would be said with a pause before each comma. -->
            <span class="visually-hidden"
              >{{ one.field }}, {{ one.before }}{{ one.match }}{{ one.after }},
              {{ one.count }}</span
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
        @for (term of of().recent(); track term) {
          <button type="button" class="term" (click)="pick(term)">
            <ion-icon name="time-outline" aria-hidden="true" />{{ term }}
          </button>
        }
        <button type="button" class="clear" (click)="clearRecent()">
          {{ 'LIST_HEAD_RECENT_CLEAR' | translate }}
        </button>
      </div>
    }
  `,
})
export class ListSearchComponent {
  public readonly of = input.required<SearchOfList>();
  /** In the bar, where the button beside the field empties and closes it. */
  public readonly inBar = input(false, { transform: booleanAttribute });

  private readonly field = viewChild.required('field', { read: ElementRef });
  protected readonly focused = signal(false);
  protected readonly keyboard = signal(false);
  /** Opened by the focus of the field, closed once the focus leaves the search. */
  protected readonly recentOpen = signal(false);
  protected readonly showsRecent = computed(
    () =>
      this.recentOpen() &&
      this.of().query().trim() === '' &&
      this.of().recent().length > 0,
  );
  protected readonly showsSuggestions = computed(
    () =>
      this.recentOpen() &&
      this.of().query().trim() !== '' &&
      this.of().suggestions().length > 0,
  );
  private readonly used = computed(
    () =>
      this.focused() && (this.keyboard() || this.of().query().trim() !== ''),
  );

  public constructor() {
    addIcons({ optionsOutline, timeOutline });
    let used = false;
    effect(() => {
      if (this.used() !== used) {
        used = this.used();
        this.of().typing.emit(used);
      }
    });
  }

  protected enter(): void {
    this.focused.set(true);
    this.recentOpen.set(true);
    this.of().entered.emit();
  }

  protected search(event: CustomEvent<{ value?: string | null }>): void {
    this.of().searched.emit(event.detail.value ?? '');
  }

  protected pick(term: string): void {
    this.of().searched.emit(term);
    this.of().committed.emit(term);
    this.focus();
  }

  /** The value becomes a filter; the field stays for the next search. */
  protected suggest(key: string): void {
    this.of().suggested.emit(key);
    this.focus();
  }

  protected clearRecent(): void {
    this.of().recentCleared.emit();
    this.focus();
  }

  /** Into the field, also one just drawn: a new one does not take the focus at once. */
  public focus(): void {
    const field = this.field().nativeElement as HTMLElement & {
      getInputElement?: () => Promise<HTMLInputElement>;
    };
    void field.getInputElement?.().then((input) => focusWhenShown(input));
  }

  protected leave(event: FocusEvent): void {
    const to = event.relatedTarget;
    const host = event.currentTarget as HTMLElement;
    if (!(to instanceof Node && host.contains(to))) {
      this.recentOpen.set(false);
    }
  }
}
