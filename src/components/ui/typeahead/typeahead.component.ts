import {
  afterRenderEffect,
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  computed,
  contentChild,
  effect,
  ElementRef,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { IonInput } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { measureTextScale } from '../../../classes/angular/text-scale';
import { windowSizes } from '../../../classes/angular/window-size';
import {
  ISuggestion,
  ISuggestionGroups,
  Suggest,
} from '../../../interfaces/suggestion/iSuggestion';
import { PluralKeyPipe } from '../../../pipes/plural-key';
import {
  comboboxField,
  comboboxKeydown,
  markCombobox,
  showComboboxState,
  showOption,
  SUGGESTION_LIMIT,
  tappedOptionId,
  TextField,
} from './combobox';

/** Half as many suggestions from twice the text size on, so the list stays short enough to see the field. */
export function typeaheadLimit(textScale: number): number {
  return textScale >= 2 ? SUGGESTION_LIMIT / 2 : SUGGESTION_LIMIT;
}

/** The top and bottom of a box on the screen. */
export interface Span {
  readonly top: number;
  readonly bottom: number;
}

/** Where the list opens, and how high it may grow there. */
export interface ListPlace {
  readonly above: boolean;
  readonly room: number;
}

/**
 * The list opens below the field, unless it is higher than the room left
 * there and there is more room above: a field low on the screen, e.g. above
 * the keyboard and the Save button, shows its list above itself.
 */
export function listPlace(field: Span, view: Span, height: number): ListPlace {
  const below = view.bottom - field.bottom;
  const above = field.top - view.top;
  return height > below && above > below
    ? { above: true, room: above }
    : { above: false, room: below };
}

/**
 * The part of the screen a list of `element` can show in: the content of
 * its page between the bars, and not under the keyboard.
 */
export function visibleSpan(element: Element): Span {
  const viewport = window.visualViewport;
  const top = viewport?.offsetTop ?? 0;
  const bottom = top + (viewport?.height ?? window.innerHeight);
  const content = element.closest('ion-content')?.getBoundingClientRect();
  return {
    top: Math.max(content?.top ?? top, top),
    bottom: Math.min(content?.bottom ?? bottom, bottom),
  };
}

const NO_SUGGESTIONS: ISuggestionGroups = { own: [], known: [] };

interface Option extends ISuggestion {
  readonly index: number;
  readonly id: string;
}

/** What an open list goes by. */
interface Query {
  readonly text: string;
  /** What stands in the field already and is no suggestion. */
  readonly held?: string;
}

let nextListId = 0;

/**
 * Suggests values for the first text field placed inside it, as a combobox
 * with a listbox that floats below the field (above it where the room
 * below is short, see `listPlace`): the user's own values with how
 * often they are used, then the values the app knows, each a group for
 * screen readers. Arrow keys move through the options, Enter picks one,
 * Escape closes the list. The page announces `countChange`.
 */
@Component({
  selector: 'app-typeahead',
  templateUrl: './typeahead.component.html',
  styleUrl: './typeahead.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PluralKeyPipe, TranslatePipe],
  host: {
    '(focusin)': 'focused($event)',
    '(focusout)': 'left($event)',
    '(input)': 'typed($event)',
    '(keydown)': 'pressed($event)',
    '(mousedown)': 'pressing($event)',
    '(click)': 'tapped($event)',
  },
})
export class TypeaheadComponent implements AfterViewInit {
  public readonly suggest = input.required<Suggest>();
  /**
   * The list opens as soon as the field has the focus, with what `suggest` gives for
   * an empty text, e.g. the newest; else with the first letter.
   */
  public readonly onFocus = input(false);
  /** The new text of the field. */
  public readonly picked = output<string>();
  /** The number of suggestions shown, whenever it changes; 0 once the list closes. */
  public readonly countChange = output<number>();

  protected readonly listId = `typeahead-${nextListId++}`;
  private readonly box = viewChild.required<ElementRef<HTMLElement>>('box');
  private readonly list = viewChild<ElementRef<HTMLElement>>('list');
  private readonly ionInput = contentChild(IonInput);
  private readonly field = signal<TextField | undefined>(undefined);
  /** Undefined while the list is closed. */
  private readonly query = signal<Query | undefined>(undefined);
  private readonly windowSize = windowSizes();
  private readonly limit = signal(SUGGESTION_LIMIT);
  protected readonly active = signal(-1);

  private readonly suggestions = computed(() => {
    const query = this.query();
    if (!query) {
      return NO_SUGGESTIONS;
    }
    const { own, known } = this.suggest()(query.text, this.limit());
    const isNew = ({ text }: ISuggestion) => text !== query.held;
    return { own: own.filter(isNew), known: known.filter(isNew) };
  });
  /** The groups that have options, each named by a translation key. */
  protected readonly groups = computed(() => {
    const { own, known } = this.suggestions();
    return [
      { label: 'SUGGESTIONS_OWN', options: this.options(own, 0) },
      { label: 'SUGGESTIONS_KNOWN', options: this.options(known, own.length) },
    ]
      .filter((group) => group.options.length > 0)
      .map((group) => ({ ...group, headId: `${this.listId}-${group.label}` }));
  });
  private readonly all = computed(() =>
    this.groups().flatMap((group) => group.options),
  );
  private shownCount = 0;
  private readonly place = signal<ListPlace | null>(null);
  protected readonly above = computed(() => this.place()?.above ?? false);
  protected readonly room = computed(() => {
    const place = this.place();
    return place ? `${place.room}px` : null;
  });

  constructor() {
    // Measured once the options are shown, as they change with each letter.
    afterRenderEffect({
      earlyRead: () => {
        this.groups();
        if (this.onFocus()) {
          // Such a list is there before the keyboard comes and takes its room.
          this.windowSize();
        }
        const list = this.list()?.nativeElement;
        const field = this.field();
        // The list hangs at the field, or at the box the field is a part of.
        return list && field
          ? listPlace(
              (list.offsetParent ?? field).getBoundingClientRect(),
              visibleSpan(field),
              list.scrollHeight,
            )
          : null;
      },
      write: (place) => this.place.set(place()),
    });
    effect(() => {
      const field = this.field();
      if (field) {
        showComboboxState(
          field,
          this.listId,
          this.all().length > 0,
          this.all()[this.active()]?.id ?? null,
        );
      }
    });
  }

  /** A screen reader names the field a combobox before it gets the focus. */
  public ngAfterViewInit(): void {
    comboboxField(this.box().nativeElement, this.ionInput())
      .then((field) => {
        if (field) {
          markCombobox(field);
          this.field.set(field);
        }
      })
      // Without its native field the list stays closed.
      .catch(() => undefined);
  }

  protected focused(event: FocusEvent): void {
    if (this.fromField(event)) {
      this.limit.set(typeaheadLimit(measureTextScale(document)));
      this.offer();
    }
  }

  protected typed(event: Event): void {
    if (this.fromField(event)) {
      this.query.set({ text: this.field().value });
      this.active.set(-1);
      this.reportCount();
    }
  }

  protected left(event: FocusEvent): void {
    if (this.fromField(event)) {
      this.close();
    }
  }

  protected pressed(event: KeyboardEvent): void {
    if (!this.fromField(event)) {
      return;
    }
    const options = this.all();
    comboboxKeydown(event, this.active(), options.length, {
      move: (next) => {
        this.active.set(next);
        showOption(event.currentTarget as Element, options[next].id);
      },
      pick: (index) => this.pick(options[index]),
      close: () => this.close(),
    });
  }

  /** A tap anywhere on the list keeps the focus in the field. */
  protected pressing(event: MouseEvent): void {
    if ((event.target as Element | null)?.closest?.('[role="listbox"]')) {
      event.preventDefault();
    }
  }

  protected tapped(event: MouseEvent): void {
    const id = tappedOptionId(event);
    const option = this.all().find((candidate) => candidate.id === id);
    if (option) {
      this.pick(option);
    } else if (this.fromField(event)) {
      this.offer();
    }
  }

  /** Opens a list that does not wait for a letter, also once more after it was closed. */
  private offer(): void {
    if (this.onFocus() && !this.query()) {
      this.query.set({ text: '', held: this.field().value });
      this.reportCount();
    }
  }

  private pick(option: ISuggestion): void {
    this.picked.emit(option.text);
    this.close();
  }

  private close(): void {
    this.query.set(undefined);
    this.active.set(-1);
    this.reportCount();
  }

  private reportCount(): void {
    const count = this.all().length;
    if (count !== this.shownCount) {
      this.shownCount = count;
      this.countChange.emit(count);
    }
  }

  private fromField(event: Event): boolean {
    return !!this.field() && event.target === this.field();
  }

  private options(
    suggestions: readonly ISuggestion[],
    first: number,
  ): Option[] {
    return suggestions.map((suggestion, i) => ({
      ...suggestion,
      index: first + i,
      id: `${this.listId}-${first + i}`,
    }));
  }
}
