import { NgTemplateOutlet } from '@angular/common';
import {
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

import { TranslatePipe } from '@ngx-translate/core';

import { Suggest } from '../../../interfaces/suggestion/iSuggestion';
import { CELL_TRACKS, CellPlace } from '../cell-grid/cell-grid-layout';
import { RecognisedMarkComponent } from '../recognised-mark/recognised-mark.component';
import { TypeaheadComponent } from '../typeahead/typeahead.component';

let nextId = 0;

/**
 * A value of a form as a cell without a box: its label over the value, and
 * the cell is the field. An empty field shows "–", a unit only next to a
 * value. Beside the value an outlined button may switch the unit and a
 * button may take the weight from the scale; below it a short line says
 * where the value came from, or what is wrong with it. In `app-cell-grid`
 * the grid places it; anywhere else it takes the full width.
 */
@Component({
  selector: 'app-cell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IonIcon,
    TranslatePipe,
    NgTemplateOutlet,
    RecognisedMarkComponent,
    TypeaheadComponent,
  ],
  styleUrl: './cell.component.scss',
  host: {
    '[style.grid-column]': 'gridColumn()',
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
  template: `
    @if (readonly()) {
      @let name =
        'A11Y.CELL_VALUE'
          | translate
            : {
                label: (label() | translate),
                value: said() || ('A11Y.CELL_EMPTY' | translate),
              };
      <div class="group" role="group" [attr.aria-label]="name">
        <!-- Also as text, for screen readers that skip a group's label. -->
        <span class="visually-hidden">{{ name }}</span>
        <span class="label" aria-hidden="true"
          ><span #labelText>{{ label() | translate }}</span></span
        >
        <span class="line" aria-hidden="true">
          <span class="value" [class.empty]="value() === ''">{{
            shown()
          }}</span>
          @if (unitShown()) {
            <span class="unit">{{ unit() }}</span>
          }
        </span>
        @if (source()) {
          <span class="note" aria-hidden="true">{{ source() }}</span>
        }
      </div>
    } @else {
      <label class="label" [id]="labelId" [for]="id"
        ><span #labelText>{{ label() | translate }}</span>
        @if (required()) {
          <span class="required" aria-hidden="true">*</span>
        }
        @if (recognised()) {
          <app-recognised-mark />
        }
      </label>
      <span class="line">
        @if (suggest(); as suggest) {
          <app-typeahead
            class="suggest"
            [suggest]="suggest"
            (picked)="value.set($event)"
            (countChange)="suggestionCount.emit($event)"
          >
            <ng-container *ngTemplateOutlet="fieldTemplate" />
          </app-typeahead>
        } @else {
          <ng-container *ngTemplateOutlet="fieldTemplate" />
        }
        @if (unitShown()) {
          <span class="unit" [attr.aria-hidden]="unitSaid() ? true : null">{{
            unit()
          }}</span>
        }
        @if (scaleLabel()) {
          <button
            type="button"
            class="scale"
            [attr.aria-label]="scaleLabel() | translate"
            (click)="scalePressed.emit()"
          >
            <ion-icon name="beanconqueror-scale-outline" aria-hidden="true" />
          </button>
        }
      </span>
      @if (error()) {
        <span class="note" [id]="noteId">{{ error() | translate }}</span>
      } @else if (source()) {
        <span class="note" [id]="noteId">{{ source() }}</span>
      }
      @if (unitShown() && unitSaid()) {
        <span class="visually-hidden" [id]="unitId">{{ unitSaid() }}</span>
      }
      @if (labelSaid()) {
        <span class="visually-hidden" [id]="saidId">{{ labelSaid() }}</span>
      }
    }
    <ng-template #fieldTemplate>
      <!-- A text with suggestions is a line: a combobox cannot be a text area. -->
      @if (multiline() && !suggest()) {
        <textarea
          #field
          class="value text"
          rows="1"
          placeholder="–"
          autocomplete="off"
          [id]="id"
          [value]="value()"
          [attr.aria-labelledby]="labelledBy()"
          [attr.aria-describedby]="describedBy()"
          [attr.aria-invalid]="error() || warnedBy() ? true : null"
          [attr.aria-required]="required() || null"
          (input)="typed($event)"
          (blur)="leave()"
        ></textarea>
      } @else {
        <input
          #field
          class="value"
          placeholder="–"
          autocomplete="off"
          [id]="id"
          [attr.inputmode]="kind() === 'text' ? null : kind()"
          [attr.autocapitalize]="literal() ? 'none' : null"
          [attr.autocorrect]="literal() ? 'off' : null"
          [attr.spellcheck]="literal() ? false : null"
          [value]="oneLine()"
          [attr.aria-labelledby]="labelledBy()"
          [attr.aria-describedby]="describedBy()"
          [attr.aria-invalid]="error() || warnedBy() ? true : null"
          [attr.aria-required]="required() || null"
          (input)="typed($event)"
          (blur)="leave()"
        />
      }
    </ng-template>
  `,
})
export class CellComponent {
  /** Translation key of the label. */
  public readonly label = input.required<string>();
  /** The value as typed; '' shows "–". */
  public readonly value = model('');
  /** 'decimal', 'numeric' and 'url' choose the keyboard; 'text' and 'url' are words. */
  public readonly kind = input<'decimal' | 'numeric' | 'text' | 'url'>(
    'decimal',
  );
  /** A text over several lines, e.g. a note; any other field is one line, where Enter breaks nothing. */
  public readonly multiline = input(false);
  /** A value typed as it is, e.g. a web address or a code: no capitals, corrections or spelling marks. */
  public readonly literal = input(false);
  /** Shown after a value, e.g. "g". */
  public readonly unit = input('');
  /** Words a screen reader adds to the label, e.g. "in minutes and seconds". */
  public readonly labelSaid = input('');
  /** The unit as a screen reader says it, e.g. "grams"; the unit itself by default. */
  public readonly unitSaid = input('');
  /** Translation key of the name of the scale button; none without. */
  public readonly scaleLabel = input('');
  /** A short line below the value, e.g. "from the scale". */
  public readonly source = input('');
  public readonly required = input(false);
  /** Translation key of what is wrong with the value; replaces the source. */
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
  /**
   * Turns the text as typed into the text the field holds, e.g. a time
   * whose colon the form sets; the field shows the result at once.
   */
  public readonly format = input<((typed: string) => string) | null>(null);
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

  private readonly labelText =
    viewChild.required<ElementRef<HTMLElement>>('labelText');
  private readonly field =
    viewChild<ElementRef<HTMLInputElement | HTMLTextAreaElement>>('field');

  protected readonly gridColumn = computed(() => `span ${this.place().span}`);
  protected readonly unitShown = computed(
    () => this.unit() !== '' && this.value() !== '',
  );
  protected readonly shown = computed(() => this.value() || '–');
  /** Words rather than a number: the grid measures them. */
  public readonly words = computed(
    () => this.kind() === 'text' || this.kind() === 'url',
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
  protected readonly describedBy = computed(
    () =>
      [this.error() || this.source() ? this.noteId : '', this.warnedBy()]
        .filter((id) => id)
        .join(' ') || null,
  );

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
      // Also when the result equals the value before: the binding would
      // not write it back, and the field would keep the typed text.
      field.value = format(field.value);
    }
    this.typing = true;
    this.value.set(field.value);
  }

  protected leave(): void {
    this.typing = false;
    this.settled.set(this.value());
    this.left.emit();
  }
}
