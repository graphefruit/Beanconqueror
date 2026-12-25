import { NgTemplateOutlet } from '@angular/common';
import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  linkedSignal,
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
import { Suggest } from '../../../interfaces/suggestion/iSuggestion';
import { CELL_TRACKS, CellPlace } from '../cell-grid/cell-grid-layout';
import { RecognisedMarkComponent } from '../recognised-mark/recognised-mark.component';
import { SelectOnFocusDirective } from '../select-on-focus/select-on-focus.directive';
import { TypeaheadComponent } from '../typeahead/typeahead.component';
import { formattedCaret } from './formatted-caret';

let nextId = 0;

/** What an empty value shows. */
const NO_VALUE = '–';

/**
 * A value of a form: its label over the value, and the cell is the field. An
 * empty field shows "–", a unit only next to a value. Beside the value a
 * button may take the weight from the scale; below it a short line says where
 * the value came from, what to look at, or what is wrong with it. In
 * `app-cell-grid` the grid places it; anywhere else it takes the full width.
 *
 * With `box` it is drawn as a box with an edge, a value to read as a tint
 * without one. A tap selects its number, so what is typed takes its place. Up to
 * two keys of 44 find room at its end, behind name and value:
 * `<button bqEnd …>`, e.g. those of a clock. Such a box takes a row of its own.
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
  styleUrls: ['./cell.component.scss', './cell-box.scss'],
  host: {
    '[style.grid-column]': 'gridColumn()',
    '[class.box]': 'box()',
    '[style.flex-basis]': 'box() && wide() ? "100%" : null',
    '[style.min-width]': 'heldWidth()',
    '[class.held]': 'heldWidth() !== null',
    '[class.fresh]': 'fresh()',
    '[class.top]': 'place().top',
    '[class.start]': 'place().start',
    '[class.end]': 'place().end',
    '[class.wide]': 'place().span === tracks',
    '[class.error]': 'error() !== ""',
    '[class.readonly]': 'readonly()',
    '[class.words]': 'words()',
    '[class.beside]': 'beside()',
    '(click)': 'focusField($event)',
  },
})
export class CellComponent {
  /** Translation key of the label. */
  public readonly label = input.required<string>();
  /** The value as typed; '' shows "–". */
  public readonly value = model('');
  /** Drawn as a box, see above. */
  public readonly box = input(false, { transform: booleanAttribute });
  /**
   * 'decimal', 'numeric' and 'url' choose the keyboard; 'text' and 'url' are
   * words. 'figure' is a number with more in it, e.g. "2.4.7": it looks like
   * a number and is typed on the keyboard of words.
   */
  public readonly kind = input<
    'decimal' | 'numeric' | 'figure' | 'text' | 'url'
  >('decimal');
  /** A text over several lines, e.g. a note; any other field is one line, where Enter breaks nothing. */
  public readonly multiline = input(false);
  /** A value typed as it is, e.g. a web address or a code: no capitals, corrections or spelling marks. */
  public readonly literal = input(false);
  /** Names and terms: a sentence with its capitals, but the phone neither corrects nor marks a word. */
  public readonly terms = input(false);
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
  /** For a moment beside that button in a box: what the scale shows that is nothing to take, "0 g". */
  public readonly scaleShows = input('');
  /** Another count with each value that a device has handed over, for the number of a box to flash. */
  public readonly taken = input<number>();
  /** A short line below the value, e.g. "from the scale". */
  public readonly source = input('');
  /** What to look at, e.g. "only 9 g left in the bag"; it holds nothing up. Replaces the source. */
  public readonly hint = input('');
  /** New since something else was chosen: a line under the value. */
  public readonly fresh = input(false);
  /** The same in words for a screen reader, e.g. "new after the change". */
  public readonly freshSaid = input('');
  public readonly required = input(false);
  /** Translation key of what is wrong with the value; replaces source and hint. */
  public readonly error = input('');
  /** Id of a warning about the value shown outside the cell, e.g. on a row below. */
  public readonly warnedBy = input('');
  /** A value to read, not to type, e.g. a calculated one. */
  public readonly readonly = input(false);
  /** Takes a row of the grid on its own. */
  public readonly wide = input(false);
  /** A single value as a row: the label at the start, the value at the end. */
  public readonly beside = input(false);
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

  /** Set by the grid. */
  public readonly place = signal<CellPlace>({
    span: CELL_TRACKS,
    top: true,
    start: true,
    end: true,
  });
  protected readonly tracks = CELL_TRACKS;

  protected readonly id = `bq-cell-${nextId++}`;
  protected readonly labelId = `${this.id}-label`;
  protected readonly unitId = `${this.id}-unit`;
  protected readonly saidId = `${this.id}-said`;
  protected readonly noteId = `${this.id}-note`;
  protected readonly freshId = `${this.id}-fresh`;

  private readonly labelText =
    viewChild.required<ElementRef<HTMLElement>>('labelText');
  private readonly field =
    viewChild<ElementRef<HTMLInputElement | HTMLTextAreaElement>>('field');

  protected readonly gridColumn = computed(() =>
    this.box() ? null : `span ${this.place().span}`,
  );
  protected readonly unitShown = computed(
    () => this.unit() !== '' && this.value() !== '',
  );
  protected readonly shown = computed(() => this.value() || NO_VALUE);
  /** Words rather than a number: the grid measures them. */
  public readonly words = computed(
    () => this.kind() === 'text' || this.kind() === 'url',
  );
  protected readonly inDigits = computed(() => this.box() && !this.words());
  protected readonly flashes = flashWithCount(this.taken);
  /** A text with suggestions is a line: a combobox cannot be a text area. */
  protected readonly isArea = computed(
    () => this.multiline() && !this.suggest(),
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
   * A line break stored by an older version shows as a space in a field of
   * one line, which would drop it; the stored value stays until it is typed in.
   */
  protected readonly oneLine = computed(() =>
    this.multiline() ? this.value() : this.value().replace(/\s*\n\s*/g, ' '),
  );
  private typing = false;
  /**
   * The value the grid measures: the one the cell was shown with, or left
   * with. While it is typed the cell keeps its place; a jump to a row of its
   * own mid-word would move the fields around it.
   */
  public readonly settled = linkedSignal<string, string>({
    source: this.value,
    computation: (value, previous) =>
      this.typing && previous ? previous.value : value,
  });
  /** The same for a number, which gives its box the width by itself: the one from before its first key. */
  protected readonly heldWidth = signal<string | null>(null);
  /** A number or a text of several lines: its box grows with it as it is typed. */
  protected readonly typedText = computed(() =>
    this.box() && (this.isArea() || !this.words())
      ? this.value() || this.placeholder()
      : null,
  );
  /** A line of words: one longer than its box takes a row of its own once it settled. */
  protected readonly longText = computed(() =>
    this.box() && this.words() && !this.isArea() ? this.settled() : null,
  );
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
      ]
        .filter((id) => id)
        .join(' ') || null,
  );

  public constructor() {
    addIcons({ warningOutline });
  }

  /**
   * Whether the label needs more than two lines, or the label or a text has
   * a word wider than the cell: then the cell takes a row of its own.
   */
  public tooNarrow(): boolean {
    const label = this.labelText().nativeElement;
    const lineHeight = parseFloat(getComputedStyle(label).lineHeight);
    const lines = label.getBoundingClientRect().height / lineHeight;
    const text = this.words() ? this.field()?.nativeElement : null;
    if (text) {
      // Read so that a grid measures a text again once it settled.
      this.settled();
    }
    return (
      lines > 2.5 ||
      label.scrollWidth > label.clientWidth + 1 ||
      (!!text && text.scrollWidth > text.clientWidth + 1)
    );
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

  protected typed(event: Event): void {
    const field = event.target as HTMLInputElement;
    const format = this.format();
    if (format) {
      const { value: typed, selectionStart: caret } = field;
      // Also when the result equals the value before: the binding would
      // not write it back, and the field would keep the typed text.
      field.value = format(typed);
      if (this.box()) {
        const at = formattedCaret(typed, caret, field.value);
        field.setSelectionRange(at, at);
      }
    }
    if (!this.typing && this.inDigits()) {
      const { width } = field.closest('app-cell').getBoundingClientRect();
      // A pixel less, or rounding might break the row.
      this.heldWidth.set(`min(100%, ${width - 1}px)`);
    }
    this.typing = true;
    this.value.set(field.value);
  }

  protected leave(): void {
    this.typing = false;
    this.settled.set(this.value());
    this.heldWidth.set(null);
    this.left.emit();
  }
}
