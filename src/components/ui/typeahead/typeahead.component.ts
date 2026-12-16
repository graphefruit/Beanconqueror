import {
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

const NO_SUGGESTIONS: ISuggestionGroups = { own: [], known: [] };

interface Option extends ISuggestion {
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
  /** The new text of the field. */
  public readonly picked = output<string>();
  /** The number of suggestions shown, whenever it changes; 0 once the list closes. */
  public readonly countChange = output<number>();

  protected readonly listId = `typeahead-${nextListId++}`;
  private readonly box = viewChild.required<ElementRef<HTMLElement>>('box');
  private readonly ionInput = contentChild(IonInput);
  private readonly field = signal<TextField | undefined>(undefined);
  /** What the field holds while the user types; undefined while the list is closed. */
  private readonly text = signal<string | undefined>(undefined);
  private readonly limit = signal(SUGGESTION_LIMIT);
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
    ]
      .filter((group) => group.options.length > 0)
      .map((group) => ({ ...group, headId: `${this.listId}-${group.label}` }));
  });
  private readonly all = computed(() =>
    this.groups().flatMap((group) => group.options),
  );
  private shownCount = 0;

  constructor() {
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
    }
  }

  protected typed(event: Event): void {
    if (this.fromField(event)) {
      this.text.set(this.field().value);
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
    }
  }

  private pick(option: ISuggestion): void {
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
