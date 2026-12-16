import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  signal,
  viewChild,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { star } from 'ionicons/icons';

import {
  cardColumns,
  fullCells,
  ValueParts,
  valueParts,
} from './card-values-rules';

/** A value of a list card under its label. */
export interface CardValue {
  /** Unique on the card. */
  readonly key: string;
  readonly label: string;
  readonly shown: string;
  /** A star before the value: a rating. */
  readonly star?: boolean;
  /** Always the full width: a grinder, a water. */
  readonly wide?: boolean;
}

interface CardValueCell extends CardValue {
  readonly full: boolean;
  /** A number and its unit; none for a text. */
  readonly parts: ValueParts | undefined;
}

/**
 * The values of a brew or bean card as a term–value list in a grid: two
 * columns on a phone, three from 520 px of card, a list at 200 % text. A
 * label or value that does not fit its cell takes the full width, as does
 * a single cell left over in a row. Numbers 17/600 with their unit smaller,
 * texts 16/400, labels 14 in the quietest text colour.
 */
@Component({
  selector: 'app-card-values',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon],
  styleUrl: './card-values.component.scss',
  host: { '[attr.data-columns]': 'columns()' },
  template: `
    <dl #grid class="bq-card-values">
      @for (cell of rows(); track cell.key) {
        <div
          class="bq-card-value"
          [class.full]="cell.full"
          [attr.data-key]="cell.key"
        >
          <dt class="bq-card-value-label">{{ cell.label }}</dt>
          <dd class="bq-card-value-text" [class.figure]="!!cell.parts">
            @if (cell.star) {
              <ion-icon class="star" name="star" aria-hidden="true" />
            }
            <!-- prettier-ignore -->
            @if (cell.parts; as parts) {{{ parts.figure }}@if (parts.unit) {&#160;<span class="unit">{{ parts.unit }}</span>}}
            @else {
              {{ cell.shown }}
            }
          </dd>
        </div>
      }
    </dl>
  `,
})
export class CardValuesComponent {
  public readonly values = input.required<readonly CardValue[]>();

  private readonly grid = viewChild.required<ElementRef<HTMLElement>>('grid');
  /** The width of the values in px, as measured. */
  private readonly width = signal(0);
  private readonly textScale = signal(1);
  /** Cells whose label or value did not fit at this width. */
  private readonly tooWide = signal<ReadonlySet<string>>(new Set());

  protected readonly columns = computed(() =>
    cardColumns(this.width(), this.textScale()),
  );

  protected readonly rows = computed((): CardValueCell[] => {
    const values = this.values();
    const tooWide = this.tooWide();
    const full = fullCells(
      values.map((value) => !!value.wide || tooWide.has(value.key)),
      this.columns(),
    );
    return values.map((value, index) => ({
      ...value,
      full: full[index],
      parts: valueParts(value.shown),
    }));
  });

  public constructor() {
    addIcons({ star });
    // Its height changes with the text size as well, so the scale is read
    // anew whenever the box changes.
    afterRenderEffect((onCleanup) => {
      const resize = new ResizeObserver(([entry]) => this.resized(entry));
      resize.observe(this.grid().nativeElement);
      onCleanup(() => resize.disconnect());
    });
    afterRenderEffect(() => {
      if (this.rows().length > 0 && this.columns() > 1) {
        this.fit();
      }
    });
  }

  private resized(entry: ResizeObserverEntry): void {
    const width = Math.round(entry.contentRect.width);
    if (width !== this.width()) {
      this.tooWide.set(new Set());
      this.width.set(width);
    }
    this.textScale.set(
      parseFloat(getComputedStyle(document.documentElement).fontSize) / 16,
    );
  }

  /** Gives a cell whose label or value is cut off the full width. */
  private fit(): void {
    const cut = [
      ...this.grid().nativeElement.querySelectorAll<HTMLElement>(
        '.bq-card-value:not(.full)',
      ),
    ]
      .filter((cell) =>
        [...cell.children].some(
          (part) => part.scrollWidth > part.clientWidth + 1,
        ),
      )
      .map((cell) => cell.getAttribute('data-key') ?? '');
    if (cut.length > 0) {
      this.tooWide.update((keys) => new Set([...keys, ...cut]));
    }
  }
}
