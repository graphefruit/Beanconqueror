import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { star } from 'ionicons/icons';

import { appTextScale } from '../../../classes/angular/text-scale';
import { fullCells, tooWide, valuesAsList } from './card-values-rules';

/** A value of a list card under its label. */
export interface CardValue {
  /** Unique on the card. */
  readonly key: string;
  readonly label: string;
  readonly shown: string;
  /** A number and its unit, set as a number; none for a text. */
  readonly figure?: { readonly number: string; readonly unit: string };
  /** A star before the value: a rating. */
  readonly star?: boolean;
  /** Always the full width: a grinder, a water. */
  readonly wide?: boolean;
}

interface CardValueCell extends CardValue {
  /** Over the full width of two columns, and of three. */
  readonly full2: boolean;
  readonly full3: boolean;
}

const NONE: ReadonlySet<string> = new Set();

// One listener for all cards: a turn or a new window size may change what
// fits. An app-wide singleton, so it is never removed.
const windowSize = signal(0);
let listening = false;
function windowSizes(): () => number {
  if (!listening) {
    listening = true;
    window.addEventListener('resize', () => windowSize.update((n) => n + 1));
  }
  return windowSize;
}

/**
 * The values of a brew or bean card as a term–value list in a grid. The
 * card's own width decides the columns in CSS (two, three from 520 px), so
 * a new card is drawn right at once; at 200 % text the values become a
 * list. A label or value that does not fit its column on one line takes the
 * full width, as does a single cell left over in a row. Numbers 17/600 with
 * their unit smaller, texts 16/400, labels 14 in the quietest text colour.
 */
@Component({
  selector: 'app-card-values',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon],
  styleUrl: './card-values.component.scss',
  host: { '[class.list]': 'listed()' },
  template: `
    <dl #grid class="bq-card-values">
      @for (cell of rows(); track cell.key) {
        <div
          class="bq-card-value"
          [class.full2]="cell.full2"
          [class.full3]="cell.full3"
          [attr.data-key]="cell.key"
        >
          <dt class="bq-card-value-label">{{ cell.label }}</dt>
          <dd class="bq-card-value-text" [class.figure]="!!cell.figure">
            @if (cell.star) {
              <ion-icon class="star" name="star" aria-hidden="true" />
            }
            <!-- prettier-ignore -->
            @if (cell.figure; as figure) {{{ figure.number }}@if (figure.unit) {&#160;<span class="unit">{{ figure.unit }}</span>}}
            <!-- prettier-ignore -->
            @if (!cell.figure) {{{ cell.shown }}}
          </dd>
        </div>
      }
    </dl>
  `,
})
export class CardValuesComponent {
  public readonly values = input.required<readonly CardValue[]>();

  private readonly grid = viewChild.required<ElementRef<HTMLElement>>('grid');
  private readonly textScale = appTextScale();
  private readonly windowSize = windowSizes();

  protected readonly listed = computed(() => valuesAsList(this.textScale()));

  /** Cells that did not fit their column when last measured. */
  private readonly cut = signal(NONE);

  protected readonly rows = computed((): CardValueCell[] => {
    const values = this.values();
    const cut = this.cut();
    const wide = values.map((value) => !!value.wide || cut.has(value.key));
    const two = fullCells(wide, 2);
    const three = fullCells(wide, 3);
    return values.map((value, index) => ({
      ...value,
      full2: two[index],
      full3: three[index],
    }));
  });

  public constructor() {
    addIcons({ star });
    // Measured when the texts, the text size or the window change, not on
    // every render; the measure itself does not depend on what it decided
    // before, so it settles in one step.
    afterRenderEffect(() => {
      this.values();
      this.textScale();
      this.windowSize();
      untracked(() => this.fit());
    });
  }

  /** Gives a cell whose label or value would be cut off the full width. */
  private fit(): void {
    if (this.listed()) {
      this.cut.set(NONE);
      return;
    }
    const grid = this.grid().nativeElement;
    const column = parseFloat(getComputedStyle(grid).gridTemplateColumns);
    const cells = [...grid.querySelectorAll<HTMLElement>('.bq-card-value')];
    // Each part on one line at its natural width, read in one layout and
    // undone before anything is drawn.
    grid.classList.add('measuring');
    const widths = cells.map((cell) => ({
      key: cell.getAttribute('data-key') ?? '',
      natural: Math.max(
        ...[...cell.children].map((part) => part.getBoundingClientRect().width),
      ),
    }));
    grid.classList.remove('measuring');
    const cut = tooWide(widths, column);
    const before = this.cut();
    if (cut.size !== before.size || [...cut].some((key) => !before.has(key))) {
      this.cut.set(cut);
    }
  }
}
