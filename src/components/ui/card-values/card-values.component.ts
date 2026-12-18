import { NgTemplateOutlet } from '@angular/common';
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  chevronForwardOutline,
  informationCircleOutline,
  star,
} from 'ionicons/icons';

import { refitOnResize } from '../../../classes/angular/refit-on-resize';
import { appTextScale } from '../../../classes/angular/text-scale';
import { windowSizes } from '../../../classes/angular/window-size';
import { TooltipDirective } from '../../../directive/tooltip.directive';
import {
  FlavorListComponent,
  ListedFlavor,
} from '../flavor-list/flavor-list.component';
import {
  CellWidths,
  fullAmong,
  tooWide,
  valuesAsList,
} from './card-values-rules';

/**
 * The forms of the grid by the card's width: two columns, two on a narrow
 * card (320 pt at 130 %), three, and the list of large text.
 */
export type CardForm = 'two' | 'narrow' | 'three' | 'list';

/** A part of a cell that holds two values, "18 g" of "18 g → 37,2 g". */
export interface CardValuePart {
  readonly shown: string;
  readonly figure?: { readonly number: string; readonly unit: string };
}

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
  /**
   * Said instead of what is shown, with its unit in words; the shown text
   * is then hidden from screen readers. Without it the shown text is read.
   */
  readonly spoken?: string;
  /** Said instead of the label: "Dosis und Getränk" for "Dosis → Getränk". */
  readonly labelSaid?: string;
  /** Two values in one cell with `joint` between them: "18 g → 37,2 g". */
  readonly parts?: readonly CardValuePart[];
  readonly joint?: string;
  /** The forms the cell is left out of, as a pair of the recipe and its parts. */
  readonly hiddenIn?: readonly CardForm[];
  /** A note: at most two lines, then "…". */
  readonly clamp?: boolean;
  /**
   * Aromas: a list with the colours of the wheel, cut after four lines;
   * with `flavorsAll` a button below reads all (`opened` with "key:all").
   */
  readonly flavors?: readonly ListedFlavor[];
  readonly flavorsAll?: boolean;
  /** An (i) after the label that explains the value. */
  readonly info?: { readonly text: string; readonly topic: string };
  /**
   * The cell is a button that opens what it names (the bean, the grinder, a
   * chart), with "›" at its end; `opened` reports its key.
   */
  readonly link?: boolean;
}

interface CardValueCell extends CardValue {
  /** Said instead of what is shown, where the two differ. */
  readonly said?: string;
  /** The name of a link: its term and its value. */
  readonly named?: string;
  /** Over the full width of two columns, of a narrow card and of three. */
  readonly full2: boolean;
  readonly fullNarrow: boolean;
  readonly full3: boolean;
  readonly hidden: Readonly<Record<Exclude<CardForm, 'list'>, boolean>> & {
    readonly list: boolean;
  };
}

const NONE: ReadonlySet<string> = new Set();

/** Cells to measure in a grid of columns `column` px wide. */
interface FitMeasure {
  readonly column: number;
  /** What besides the value decides its width. */
  readonly scope: string;
}

type FitPlan = { readonly cut: ReadonlySet<string> } | FitMeasure;

/**
 * Natural widths of cells measured before, by their value and the grid they
 * were in: a card scrolled into view again, or another card with the same
 * value, is not measured anew.
 */
const MEASURED = new Map<string, number>();
/** More than the values of the cards on a few screens; cleared when full. */
const MEASURED_MAX = 5000;

/** Aromas lay themselves out in lines and are always measured. */
function measuredKey(scope: string, value: CardValue): string | undefined {
  return value.flavors ? undefined : scope + JSON.stringify(value);
}

function remember(key: string | undefined, natural: number | undefined): void {
  if (key === undefined || natural === undefined) {
    return;
  }
  if (MEASURED.size >= MEASURED_MAX) {
    MEASURED.clear();
  }
  MEASURED.set(key, natural);
}

/**
 * The values of a brew or bean card as a term–value list in a grid. The
 * card's own width decides the columns in CSS (two, three from 520 px), so
 * a new card is drawn right at once; at 200 % text the values become a
 * list. A cell can be a button that opens what it names, "›" at its end. A
 * cell can hold two values (the recipe) and be left out of some
 * forms of the grid, where its parts stand as cells of their own. A label or value that does not fit its column on one line takes the
 * full width, as does a single cell left over in a row. Numbers 17/600 with
 * their unit smaller, texts 16/400, labels 14 in the quietest text colour.
 */
@Component({
  selector: 'app-card-values',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, NgTemplateOutlet, FlavorListComponent, TooltipDirective],
  styleUrl: './card-values.component.scss',
  host: { '[class.list]': 'listed()' },
  template: `
    <dl #grid class="bq-card-values">
      @for (cell of rows(); track cell.key) {
        <div
          class="bq-card-value"
          [class.full2]="cell.full2"
          [class.full-narrow]="cell.fullNarrow"
          [class.full3]="cell.full3"
          [class.hide-two]="cell.hidden.two"
          [class.hide-narrow]="cell.hidden.narrow"
          [class.hide-three]="cell.hidden.three"
          [class.hide-list]="cell.hidden.list"
          [class.clamp]="!!cell.clamp"
          [class.linked]="!!cell.link"
          [attr.data-key]="cell.key"
        >
          <!-- prettier-ignore -->
          <dt class="bq-card-value-label">@if (cell.labelSaid) {<span aria-hidden="true">{{ cell.label }}</span><span class="visually-hidden">{{ cell.labelSaid }}</span>} @else {{{ cell.label }}}@if (cell.info; as info) {<ion-icon class="info" name="information-circle-outline" [tooltip]="info.text" [tooltipTopic]="info.topic" />}</dt>
          <dd
            class="bq-card-value-text"
            [class.figure]="!!cell.figure || !!cell.parts"
          >
            @if (cell.link) {
              <button
                type="button"
                class="link"
                [attr.aria-label]="cell.named"
                (click)="opened.emit(cell.key)"
              >
                <ng-container
                  [ngTemplateOutlet]="value"
                  [ngTemplateOutletContext]="{ $implicit: cell }"
                /><ion-icon
                  class="chevron"
                  name="chevron-forward-outline"
                  aria-hidden="true"
                />
              </button>
            } @else {
              <ng-container
                [ngTemplateOutlet]="value"
                [ngTemplateOutletContext]="{ $implicit: cell }"
              />
            }
          </dd>
        </div>
      }
    </dl>
    <ng-template #value let-cell>
      <!-- prettier-ignore -->
      <span [attr.aria-hidden]="cell.said ? 'true' : null">@if (cell.star) {<ion-icon class="star" name="star" aria-hidden="true" />}@if (cell.parts; as parts) {@for (part of parts; track $index; let last = $last) {<ng-container [ngTemplateOutlet]="piece" [ngTemplateOutletContext]="{ $implicit: part }" />@if (!last) {<span class="joint">&#160;{{ cell.joint }} </span>}}} @else {<ng-container [ngTemplateOutlet]="piece" [ngTemplateOutletContext]="{ $implicit: cell }" />}</span>
      @if (cell.said) {
        <span class="visually-hidden">{{ cell.said }}</span>
      }
    </ng-template>
    <!-- prettier-ignore -->
    <ng-template #piece let-part>@if (part.flavors; as flavors) {<app-flavor-list [items]="flavors" [lines]="4" [all]="!!part.flavorsAll" (allOpened)="opened.emit(part.key + ':all')" />} @else if (part.figure; as figure) {<span class="piece">{{ figure.number }}@if (figure.unit) {&#160;<span class="unit">{{ figure.unit }}</span>}</span>} @else {{{ part.shown }}}</ng-template>
  `,
})
export class CardValuesComponent {
  public readonly values = input.required<readonly CardValue[]>();
  /** A value that is a link was tapped: its key. */
  public readonly opened = output<string>();

  private readonly grid = viewChild.required<ElementRef<HTMLElement>>('grid');
  private readonly textScale = appTextScale();
  private readonly windowSize = windowSizes();

  protected readonly listed = computed(() => valuesAsList(this.textScale()));

  /** Cells that did not fit their column when last measured. */
  private readonly cut = signal(NONE);

  protected readonly rows = computed((): CardValueCell[] => {
    const values = this.values();
    const cut = this.cut();
    const wide = values.map(
      (value) => !!value.wide || !!value.clamp || cut.has(value.key),
    );
    const shownIn = (form: CardForm) =>
      values.map((value) => !value.hiddenIn?.includes(form));
    const two = fullAmong(shownIn('two'), wide, 2);
    const narrow = fullAmong(shownIn('narrow'), wide, 2);
    const three = fullAmong(shownIn('three'), wide, 3);
    return values.map((value, index) => ({
      ...value,
      said: value.spoken !== value.shown ? value.spoken : undefined,
      named: value.link
        ? `${value.labelSaid ?? value.label}, ${value.spoken ?? value.shown}`
        : undefined,
      full2: two[index],
      fullNarrow: narrow[index],
      full3: three[index],
      hidden: {
        two: !!value.hiddenIn?.includes('two'),
        narrow: !!value.hiddenIn?.includes('narrow'),
        three: !!value.hiddenIn?.includes('three'),
        list: !!value.hiddenIn?.includes('list'),
      },
    }));
  });

  public constructor() {
    addIcons({ chevronForwardOutline, informationCircleOutline, star });
    // Measured when the texts, the text size or the window change, not on
    // every render; the measure itself does not depend on what it decided
    // before, so it settles in one step. In phases, so that all cards of a
    // list read, write and measure together in one layout instead of one
    // layout per card.
    afterRenderEffect({
      earlyRead: () => {
        this.values();
        this.textScale();
        this.windowSize();
        return untracked(() => this.plan());
      },
      write: (plan) => {
        if (!('cut' in plan())) {
          this.grid().nativeElement.classList.add('measuring');
        }
        return plan();
      },
      mixedReadWrite: (plan) => {
        const known = plan();
        return 'cut' in known
          ? { cut: known.cut, measured: false }
          : { cut: this.measure(known), measured: true };
      },
      read: (fitted) => {
        if (fitted().measured) {
          this.grid().nativeElement.classList.remove('measuring');
        }
        this.apply(fitted().cut);
      },
    });
    // A grid first drawn without its width, as in a dialog that still opens,
    // is measured again once it has one.
    refitOnResize(this.grid, () => this.fit());
  }

  /** Gives a cell whose label or value would be cut off the full width. */
  private fit(): void {
    const plan = this.plan();
    if ('cut' in plan) {
      this.apply(plan.cut);
      return;
    }
    const grid = this.grid().nativeElement;
    grid.classList.add('measuring');
    const cut = this.measure(plan);
    grid.classList.remove('measuring');
    this.apply(cut);
  }

  /** The cut cells from widths measured before, or what to measure. */
  private plan(): FitPlan {
    if (this.listed()) {
      return { cut: NONE };
    }
    const style = getComputedStyle(this.grid().nativeElement);
    const columns = style.gridTemplateColumns;
    const column = parseFloat(columns);
    // The columns and the text sizes of the card (its form, by `em`) and of
    // the root (its texts, by `rem`) decide which cells show and how wide
    // their texts are.
    const scope = `${columns}|${style.fontSize}|${getComputedStyle(document.documentElement).fontSize}|`;
    const widths: CellWidths[] = [];
    for (const value of this.values()) {
      const natural = MEASURED.get(measuredKey(scope, value) ?? '');
      if (natural === undefined) {
        return { column, scope };
      }
      widths.push({ key: value.key, natural });
    }
    return { cut: tooWide(widths, column) };
  }

  /**
   * The cut cells, each part on one line at its natural width while the
   * grid is `measuring`.
   */
  private measure({ column, scope }: FitMeasure): ReadonlySet<string> {
    const grid = this.grid().nativeElement;
    const widths = [
      ...grid.querySelectorAll<HTMLElement>('.bq-card-value'),
    ].map((cell) => ({
      key: cell.getAttribute('data-key') ?? '',
      natural: Math.max(
        ...[...cell.children].map((part) => part.getBoundingClientRect().width),
      ),
    }));
    // A font still loading would leave widths that are not the final ones.
    if (document.fonts.status === 'loaded') {
      const natural = new Map(widths.map((cell) => [cell.key, cell.natural]));
      for (const value of this.values()) {
        remember(measuredKey(scope, value), natural.get(value.key));
      }
    }
    return tooWide(widths, column);
  }

  private apply(cut: ReadonlySet<string>): void {
    const before = this.cut();
    if (cut.size !== before.size || [...cut].some((key) => !before.has(key))) {
      this.cut.set(cut);
    }
  }
}
