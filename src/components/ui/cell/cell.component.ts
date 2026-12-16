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

import { TranslatePipe } from '@ngx-translate/core';

import { CELL_TRACKS, CellPlace } from '../cell-grid/cell-grid-layout';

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
  imports: [TranslatePipe],
  styleUrl: './cell.component.scss',
  host: {
    '[style.grid-column]': 'gridColumn()',
    '[class.top]': 'place().top',
    '[class.start]': 'place().start',
    '[class.wide]': 'wide()',
    '[class.error]': 'error() !== ""',
    '[class.readonly]': 'readonly()',
    '(click)': 'focusField($event)',
  },
  template: `
    <label class="label" [id]="labelId" [attr.for]="readonly() ? null : id"
      ><span #labelText>{{ label() | translate }}</span>
      @if (required()) {
        <span class="required" aria-hidden="true">*</span>
      }
    </label>
    <span class="line">
      @if (readonly()) {
        <span class="value">{{ shown() }}</span>
      } @else if (kind() === 'text') {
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
          [attr.aria-invalid]="error() ? true : null"
          [attr.aria-required]="required() || null"
          (input)="typed($event)"
        ></textarea>
      } @else {
        <input
          #field
          class="value"
          placeholder="–"
          autocomplete="off"
          [id]="id"
          [attr.inputmode]="kind()"
          [value]="value()"
          [attr.aria-labelledby]="labelledBy()"
          [attr.aria-describedby]="describedBy()"
          [attr.aria-invalid]="error() ? true : null"
          [attr.aria-required]="required() || null"
          (input)="typed($event)"
        />
      }
      @if (unitToggle()) {
        <button
          type="button"
          class="unit-toggle"
          [attr.aria-label]="
            ('A11Y.UNIT_OF' | translate: { field: (label() | translate) }) +
            ': ' +
            unitName()
          "
          (click)="unitPressed.emit()"
        >
          {{ unit()
          }}<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
      } @else if (unitShown()) {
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
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M4 18h16M6 18l2-9h8l2 9M12 9V6M9 6h6" />
          </svg>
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
  `,
})
export class CellComponent {
  /** Translation key of the label. */
  public readonly label = input.required<string>();
  /** The value as typed; '' shows "–". */
  public readonly value = model('');
  /** 'decimal' and 'numeric' choose the keyboard; 'text' wraps long text. */
  public readonly kind = input<'decimal' | 'numeric' | 'text'>('decimal');
  /** Shown after a value, e.g. "g"; the outlined unit button shows it always. */
  public readonly unit = input('');
  /** The unit as a screen reader says it, e.g. "grams"; the unit itself by default. */
  public readonly unitSaid = input('');
  /** The unit is a button that switches it. */
  public readonly unitToggle = input(false);
  /** Translation key of the name of the scale button; none without. */
  public readonly scaleLabel = input('');
  /** A short line below the value, e.g. "from the scale". */
  public readonly source = input('');
  public readonly required = input(false);
  /** Translation key of what is wrong with the value; replaces the source. */
  public readonly error = input('');
  /** A value to read, not to type, e.g. a calculated one. */
  public readonly readonly = input(false);
  /** Takes a row of the grid on its own. */
  public readonly wide = input(false);
  public readonly unitPressed = output();
  public readonly scalePressed = output();

  /** Set by the grid. */
  public readonly place = signal<CellPlace>({
    span: CELL_TRACKS,
    top: true,
    start: true,
  });

  protected readonly id = `bq-cell-${nextId++}`;
  protected readonly labelId = `${this.id}-label`;
  protected readonly unitId = `${this.id}-unit`;
  protected readonly noteId = `${this.id}-note`;

  private readonly labelText =
    viewChild.required<ElementRef<HTMLElement>>('labelText');
  private readonly field =
    viewChild<ElementRef<HTMLInputElement | HTMLTextAreaElement>>('field');

  protected readonly gridColumn = computed(() => `span ${this.place().span}`);
  protected readonly unitShown = computed(
    () => this.unit() !== '' && this.value() !== '',
  );
  protected readonly unitName = computed(() => this.unitSaid() || this.unit());
  protected readonly shown = computed(() => this.value() || '–');
  protected readonly labelledBy = computed(() =>
    this.unitSaid() && !this.unitToggle() && this.unitShown()
      ? `${this.labelId} ${this.unitId}`
      : this.labelId,
  );
  protected readonly describedBy = computed(() =>
    this.error() || this.source() ? this.noteId : null,
  );

  /**
   * Whether the label needs more than two lines or has a word wider than
   * the cell: then the cell takes a row of its own.
   */
  public tooNarrow(): boolean {
    const label = this.labelText().nativeElement;
    const lineHeight = parseFloat(getComputedStyle(label).lineHeight);
    const lines = label.getBoundingClientRect().height / lineHeight;
    return lines > 2.5 || label.scrollWidth > label.clientWidth + 1;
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
    this.value.set((event.target as HTMLInputElement).value);
  }
}
