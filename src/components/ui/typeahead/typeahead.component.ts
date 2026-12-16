import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  output,
  signal,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import { measureTextScale } from '../../../classes/angular/text-scale';
import { PluralKeyPipe } from '../../../pipes/plural-key';
import { nextActive } from './next-active';

/** A value offered while typing, split around the part that matched. */
export interface Suggestion {
  readonly value: string;
  /** The text of the field once this value is picked. */
  readonly text: string;
  readonly before: string;
  readonly match: string;
  readonly after: string;
  /** The other spelling that matched, when the value does not show the match; '' otherwise. */
  readonly alias: string;
  /** How often the user's own entries hold the value; 0 for a value the app knows. */
  readonly count: number;
}

/** The user's own values first, then the values the app knows. */
export interface SuggestionGroups {
  readonly own: readonly Suggestion[];
  readonly known: readonly Suggestion[];
}

/** The suggestions for the text of the field, at most `limit` of them. */
export type Suggest = (text: string, limit: number) => SuggestionGroups;

/** The most suggestions shown at once. */
export const TYPEAHEAD_LIMIT = 8;

/** Half as many suggestions from twice the text size on, so the list stays short enough to see the field. */
export function typeaheadLimit(textScale: number): number {
  return textScale >= 2 ? TYPEAHEAD_LIMIT / 2 : TYPEAHEAD_LIMIT;
}

const NO_SUGGESTIONS: SuggestionGroups = { own: [], known: [] };

interface Option extends Suggestion {
  readonly index: number;
  readonly id: string;
}

let nextListId = 0;

/**
 * Suggests values for the first text field placed inside it, as a combobox
 * with a listbox that floats below the field: the user's own values with how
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
  // The options take no focus: the keyboard stays in the field, which points
  // to the active option. So keys and taps are handled here.
  host: {
    '(focusin)': 'focused($event)',
    '(focusout)': 'left($event)',
    '(input)': 'typed($event)',
    '(keydown)': 'pressed($event)',
    '(mousedown)': 'pressing($event)',
    '(click)': 'tapped($event)',
  },
})
export class TypeaheadComponent {
  public readonly suggest = input.required<Suggest>();
  /** The new text of the field. */
  public readonly picked = output<string>();
  /** The number of suggestions shown, whenever it changes; 0 once the list closes. */
  public readonly countChange = output<number>();

  protected readonly listId = `typeahead-${nextListId++}`;
  private readonly field = signal<HTMLInputElement | undefined>(undefined);
  /** What the field holds while the user types; undefined while the list is closed. */
  private readonly text = signal<string | undefined>(undefined);
  private readonly limit = signal(TYPEAHEAD_LIMIT);
  protected readonly active = signal(-1);

  private readonly suggestions = computed(() => {
    const text = this.text();
    return text === undefined
      ? NO_SUGGESTIONS
      : this.suggest()(text, this.limit());
  });
  /** The groups that have options, each named by a translation key. */
  protected readonly groups = computed(() => {
    const { own, known } = this.suggestions();
    return [
      { label: 'SUGGESTIONS_OWN', options: this.options(own, 0) },
      { label: 'SUGGESTIONS_KNOWN', options: this.options(known, own.length) },
    ].filter((group) => group.options.length > 0);
  });
  private readonly all = computed(() =>
    this.groups().flatMap((group) => group.options),
  );
  private shownCount = 0;

  constructor() {
    effect(() => {
      const field = this.field();
      if (!field) {
        return;
      }
      const open = this.all().length > 0;
      field.setAttribute('aria-expanded', String(open));
      setOrRemove(field, 'aria-controls', open ? this.listId : null);
      setOrRemove(
        field,
        'aria-activedescendant',
        this.all()[this.active()]?.id ?? null,
      );
    });
  }

  protected focused(event: FocusEvent): void {
    const field = this.fieldOf(event);
    if (!field) {
      return;
    }
    // ion-input copies ARIA attributes to its native field only once, so they
    // are set on the native field itself.
    field.setAttribute('role', 'combobox');
    field.setAttribute('aria-autocomplete', 'list');
    this.limit.set(typeaheadLimit(measureTextScale(document)));
    this.field.set(field);
  }

  protected typed(event: Event): void {
    const field = this.fieldOf(event);
    if (field) {
      this.text.set(field.value);
      this.active.set(-1);
      this.reportCount();
    }
  }

  protected left(event: FocusEvent): void {
    if (this.fieldOf(event)) {
      this.close();
    }
  }

  protected pressed(event: KeyboardEvent): void {
    const options = this.all();
    if (options.length === 0 || !this.fieldOf(event)) {
      return;
    }
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        event.preventDefault();
        const next = nextActive(
          this.active(),
          options.length,
          event.key === 'ArrowDown' ? 1 : -1,
        );
        this.active.set(next);
        (event.currentTarget as HTMLElement)
          .querySelector(`#${options[next].id}`)
          ?.scrollIntoView?.({ block: 'nearest' });
        break;
      }
      case 'Enter':
        if (this.active() >= 0) {
          event.preventDefault();
          this.pick(options[this.active()]);
        }
        break;
      case 'Escape':
        // Closes the list only, not the dialog the field is in.
        event.preventDefault();
        event.stopPropagation();
        this.close();
        break;
    }
  }

  /** A tap on an option keeps the focus in the field. */
  protected pressing(event: MouseEvent): void {
    if (optionOf(event)) {
      event.preventDefault();
    }
  }

  protected tapped(event: MouseEvent): void {
    const id = optionOf(event)?.id;
    const option = this.all().find((candidate) => candidate.id === id);
    if (option) {
      this.pick(option);
    }
  }

  private pick(option: Suggestion): void {
    this.picked.emit(option.text);
    this.close();
  }

  private close(): void {
    this.text.set(undefined);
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

  /** The field the event comes from, if it is the first field inside. */
  private fieldOf(event: Event): HTMLInputElement | undefined {
    const first = (event.currentTarget as HTMLElement).querySelector('input');
    return first !== null && first === event.target ? first : undefined;
  }

  private options(suggestions: readonly Suggestion[], first: number): Option[] {
    return suggestions.map((suggestion, i) => ({
      ...suggestion,
      index: first + i,
      id: `${this.listId}-${first + i}`,
    }));
  }
}

function optionOf(event: Event): Element | null | undefined {
  return (event.target as Element | null)?.closest?.('[role="option"]');
}

function setOrRemove(
  element: HTMLElement,
  name: string,
  value: string | null,
): void {
  if (value === null) {
    element.removeAttribute(name);
  } else {
    element.setAttribute(name, value);
  }
}
