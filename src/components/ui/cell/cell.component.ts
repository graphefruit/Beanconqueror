import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  model,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { warningOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { flashWithCount } from '../../../classes/angular/flash-with-count';
import { endLine, withoutBreaks } from '../../../directive/one-line.directive';
import { Suggest } from '../../../interfaces/suggestion/iSuggestion';
import { RecognisedMarkComponent } from '../recognised-mark/recognised-mark.component';
import { SelectOnFocusDirective } from '../select-on-focus/select-on-focus.directive';
import { TypeaheadComponent } from '../typeahead/typeahead.component';
import { formattedCaret } from './formatted-caret';

let nextId = 0;

/** What an empty value shows. */
const NO_VALUE = '–';

/**
 * A value of a form as a box: its label over the value, and the box is the
 * field; a value to read is a tint without an edge. An empty field shows "–", a
 * unit only next to a value. Beside the value a button may take the weight from
 * the scale; below it a short line says where the value came from or what to
 * look at. What is wrong with it stands below the box, whose edge turns red.
 * `app-cell-grid` sets boxes side by side.
 *
 * A tap selects its number, so what is typed takes its place. Up to two keys of
 * 44 find room at its end, behind name and value: `<button bqEnd …>`, e.g. those
 * of a clock. Such a box takes a row of its own; it has no `error`.
 */
@Component({
  selector: 'app-cell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IonIcon,
    TranslatePipe,
    NgTemplateOutlet,
    RecognisedMarkComponent,
    SelectOnFocusDirective,
    TypeaheadComponent,
  ],
  templateUrl: './cell.component.html',
  styleUrl: './cell.component.scss',
  host: {
    '[class.wide]': 'wide()',
    '[style.min-width]': 'heldWidth()',
    '[class.held]': 'heldWidth() !== null',
    '[class.fresh]': 'fresh()',
    '[class.error]': 'error() !== ""',
    '[class.readonly]': 'readonly()',
    '[class.words]': 'words()',
    '[class.note-field]': 'multiline() && !asValue()',
    '[class.beside]': 'beside()',
    '[class.flat]': 'flat()',
    '(click)': 'focusField($event)',
  },
})
export class CellComponent {
  /** Translation key of the label. */
  public readonly label = input.required<string>();
  /** The value as typed; '' shows "–". */
  public readonly value = model('');
  /**
   * 'decimal', 'numeric' and 'url' choose the keyboard; 'text' and 'url' are
   * words. 'figure' is a number with more in it, e.g. "2.4.7": it looks like
   * a number and is typed on the keyboard of words.
   */
  public readonly kind = input<
    'decimal' | 'numeric' | 'figure' | 'text' | 'url'
  >('decimal');
  /** A text with breaks of its own, e.g. a note; any other has none. */
  public readonly multiline = input(false);
  /** Such a text looks like a value, not like a note, e.g. what a coffee tastes of. */
  public readonly asValue = input(false);
  /** The lines such a text has room for before it is longer. */
  public readonly rows = input(1);
  /** A value typed as it is, e.g. a web address or a code: on one line, no capitals, corrections or spelling marks. */
  public readonly literal = input(false);
  /** Names and terms: a sentence with its capitals, but the phone neither corrects nor marks a word. */
  public readonly terms = input(false);
  /** The most signs that can be typed. */
  public readonly maxLength = input<number>();
  /** What the empty field shows, where "–" does not say enough. */
  public readonly placeholder = input(NO_VALUE);
  /** Shown after a value, e.g. "g". */
  public readonly unit = input('');
  /** Words a screen reader adds to the label, e.g. "in minutes and seconds". */
  public readonly labelSaid = input('');
  /** The unit as a screen reader says it, e.g. "grams"; the unit itself by default. */
  public readonly unitSaid = input('');
  /** Translation key of the name of the scale button; none without. */
  public readonly scaleLabel = input('');
  /** For a moment beside that button: what the scale shows that is nothing to take, "0 g". */
  public readonly scaleShows = input('');
  /** Nothing to take from the scale: its button stays where it is, and with the focus, but does nothing. */
  public readonly scaleDisabled = input(false);
  /** Another count with each value that a device has handed over, for the number to flash. */
  public readonly taken = input<number>();
  /** A short line below the value, e.g. "from the scale". */
  public readonly source = input('');
  /** The text of what to look at, e.g. "only 9 g left in the bag"; it holds nothing up. Replaces the source. */
  public readonly hint = input('');
  /** New since something else was chosen: a line under the value. */
  public readonly fresh = input(false);
  /** The same in words for a screen reader, e.g. "new after the change". */
  public readonly freshSaid = input('');
  public readonly required = input(false);
  /** Translation key of what is wrong with the value, which cannot be saved so. */
  public readonly error = input('');
  /** Id of a warning about the value shown outside the cell, e.g. on a row below. */
  public readonly warnedBy = input('');
  /** Id of a line outside the cell that tells more of the value, or why the scale gives none. */
  public readonly describedFrom = input('');
  /** A value to read, not to type, e.g. a calculated one. */
  public readonly readonly = input(false);
  /** Takes a row of the grid on its own. */
  public readonly wide = input(false);
  /** A single value as a row without a box: the label at the start, the value at the end. */
  public readonly beside = input(false);
  /** Alone in its row: a low box with the name before the value. */
  public readonly flat = input(false);
  /** Filled in by an import; the label carries a tick, said as "recognised". */
  public readonly recognised = input(false);
  /** Suggestions while typing; none without. */
  public readonly suggest = input<Suggest | undefined>(undefined);
  /** They are there as soon as the field has the focus, before a letter is typed. */
  public readonly suggestOnFocus = input(false);
  /**
   * Turns the text as typed into the text the field holds, e.g. a time
   * whose colon the form sets; the field shows the result at once.
   */
  public readonly format = input<((typed: string) => string) | null>(null);
  /** What Enter does, for the keyboard of the phone; its form does it. */
  public readonly enterKeyHint = input<'next' | 'done' | null>(null);
  public readonly scalePressed = output();
  /** How many suggestions show, for the page to say; 0 once the list closes. */
  public readonly suggestionCount = output<number>();
  /** The field lost the focus. */
  public readonly left = output();

  protected readonly id = `bq-cell-${nextId++}`;
  protected readonly labelId = `${this.id}-label`;
  protected readonly unitId = `${this.id}-unit`;
  protected readonly saidId = `${this.id}-said`;
  protected readonly noteId = `${this.id}-note`;
  protected readonly freshId = `${this.id}-fresh`;

  private readonly field =
    viewChild<ElementRef<HTMLInputElement | HTMLTextAreaElement>>('field');

  protected readonly unitShown = computed(
    () => this.unit() !== '' && this.value() !== '',
  );
  protected readonly shown = computed(() => this.value() || NO_VALUE);
  /** Words rather than a number. */
  protected readonly words = computed(
    () => this.kind() === 'text' || this.kind() === 'url',
  );
  protected readonly flashes = flashWithCount(this.taken);
  /**
   * Words that wrap as they are typed. A text with suggestions is a line: a
   * combobox cannot be a text area.
   */
  protected readonly isArea = computed(
    () =>
      !this.suggest() &&
      (this.multiline() || (this.words() && !this.literal())),
  );
  /** Such a text without breaks, e.g. a name: Enter ends it, as `appOneLine` does. */
  private readonly isName = computed(() => this.isArea() && !this.multiline());
  protected readonly enterKey = computed(
    () => this.enterKeyHint() ?? (this.isName() ? 'done' : null),
  );
  protected readonly keyboard = computed(() => {
    const kind = this.kind();
    return kind === 'text' || kind === 'figure' ? null : kind;
  });
  protected readonly capitals = computed(() =>
    this.literal() ? 'none' : this.terms() ? 'sentences' : null,
  );
  protected readonly corrected = computed(
    () => !this.literal() && !this.terms(),
  );
  /**
   * A line break stored by an older version shows as a space where there are
   * none; the stored value stays until it is typed in.
   */
  protected readonly oneLine = computed(() =>
    this.multiline() ? this.value() : this.value().replace(/\s*\n\s*/g, ' '),
  );
  private typing = false;
  /** A number gives its box the width by itself; while it is typed the box keeps the one from before its first key. */
  protected readonly heldWidth = signal<string | null>(null);
  /** What gives the field its size as it is typed: the width of a number, the lines of words. */
  protected readonly typedText = computed(() => {
    if (this.words() && !this.isArea()) {
      return this.oneLine() || null;
    }
    return this.oneLine() || this.placeholder();
  });
  /**
   * The lines of the words in an empty field keep their room while something is typed there,
   * so that what stands below does not move up with the first letter.
   */
  protected readonly heldRoom = signal<string | null>(null);
  /** A value to read as said: with its unit in words where given. */
  protected readonly said = computed(() => {
    const value = this.value();
    const unit = this.unitSaid() || this.unit();
    return value && unit ? `${value} ${unit}` : value;
  });
  protected readonly labelledBy = computed(() =>
    [
      this.labelId,
      ...(this.labelSaid() ? [this.saidId] : []),
      ...(this.unitSaid() && this.unitShown() ? [this.unitId] : []),
    ].join(' '),
  );
  protected readonly newSaid = computed(() =>
    this.fresh() ? this.freshSaid() : '',
  );
  protected readonly describedBy = computed(
    () =>
      [
        this.error() || this.hint() || this.source() ? this.noteId : '',
        this.newSaid() ? this.freshId : '',
        this.warnedBy(),
        this.describedFrom(),
      ]
        .filter((id) => id)
        .join(' ') || null,
  );

  public constructor() {
    addIcons({ warningOutline });
  }

  /** A tap anywhere in the cell, not on its buttons, puts the cursor in the field. */
  protected focusField(event: Event): void {
    const field = this.field()?.nativeElement;
    if (
      field &&
      !(event.target as Element).closest('button, input, textarea, label')
    ) {
      field.focus();
    }
  }

  protected pressScale(): void {
    if (!this.scaleDisabled()) {
      this.scalePressed.emit();
    }
  }

  protected typed(event: Event): void {
    const field = event.target as HTMLInputElement;
    if (this.isName()) {
      withoutBreaks(field);
    }
    const format = this.format();
    if (format) {
      const { value: typed, selectionStart: caret } = field;
      // Also when the result equals the value before: the binding would
      // not write it back, and the field would keep the typed text.
      field.value = format(typed);
      const at = formattedCaret(typed, caret, field.value);
      field.setSelectionRange(at, at);
    }
    if (!this.typing && !this.words()) {
      const { width } = field.closest('app-cell').getBoundingClientRect();
      // A pixel less, or rounding might break the row.
      this.heldWidth.set(`min(100%, ${width - 1}px)`);
    }
    this.typing = true;
    this.value.set(field.value);
  }

  protected enter(event: Event): void {
    if (this.isName()) {
      endLine(event);
    }
  }

  protected enterField(): void {
    this.heldRoom.set(this.value() === '' ? this.placeholder() : null);
  }

  protected leave(): void {
    this.typing = false;
    this.heldRoom.set(null);
    this.heldWidth.set(null);
    this.left.emit();
  }
}
