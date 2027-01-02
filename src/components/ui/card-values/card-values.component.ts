import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  afterRenderEffect,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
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
import type { ValueFigure } from '../../../interfaces/i18n/sentence';
import {
  FlavorListComponent,
  ListedFlavor,
} from '../flavor-list/flavor-list.component';
import { RoastSwatchComponent } from '../roast-swatch/roast-swatch.component';
import {
  FitPlan,
  measureCardValuesGrid,
  observeCardValuesGrid,
  planCardValues,
  planFromLastGrid,
  readGridMetrics,
} from './card-values-measure';
import { fullAmong, valuesAsList } from './card-values-rules';

/**
 * The forms of the grid by the card's width: two columns, two on a narrow
 * card (320 pt at 130 %), three, and the list of large text.
 */
export type CardForm = 'two' | 'narrow' | 'three' | 'list';

/** A part of a cell that holds two values, "18 g" of "18 g → 37,2 g". */
export interface CardValuePart {
  readonly shown: string;
  readonly figure?: ValueFigure;
}

/** A value of a list card under its label. */
export interface CardValue {
  /** Unique on the card. */
  readonly key: string;
  readonly label: string;
  readonly shown: string;
  /** A number and its unit, set as a number; none for a text. */
  readonly figure?: ValueFigure;
  /** A star before the value: a rating. */
  readonly star?: boolean;
  /** A degree of roast, 1 to 5, whose colour stands before the value. */
  readonly roast?: number;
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
  /** Its column where the card has fixed places. */
  readonly place?: number;
  /** Over the full width of two columns, of a narrow card and of three. */
  readonly full2: boolean;
  readonly fullNarrow: boolean;
  readonly full3: boolean;
  readonly hidden: Readonly<Record<Exclude<CardForm, 'list'>, boolean>> & {
    readonly list: boolean;
  };
}

const NONE: ReadonlySet<string> = new Set();
/** Of a text in a place beside others; one that is longer takes the width. */
const MOST_LINES = 3;

/**
 * The values of a brew or bean card as a term–value list in a grid. The
 * card's own width decides the columns in CSS (two, three from 520 px), so
 * a new card is drawn right at once; at 200 % text the values become a
 * list. A cell can be a button that opens what it names, "›" at its end. A
 * cell can hold two values (the recipe) and be left out of some
 * forms of the grid, where its parts stand as cells of their own. A label or value that does not fit its column on one line takes the
 * full width, as does a single cell left over in a row. Numbers 17/600 with
 * their unit smaller, texts 16/400, labels 13 in the second ink. With `places` the values
 * stand large over their labels, a line between them, or in one line behind them.
 */
@Component({
  selector: 'app-card-values',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IonIcon,
    NgTemplateOutlet,
    FlavorListComponent,
    RoastSwatchComponent,
    TooltipDirective,
  ],
  styleUrl: './card-values.component.scss',
  host: {
    '[class.list]': 'listed()',
    '[class.inline]': 'inline()',
    '[class.wraps]': 'wraps()',
    '[class.places]': 'places() !== undefined && !listed()',
    '[class.below]': "places() !== undefined && labels() === 'below'",
    '[class.stackable]': 'stackable()',
    '[class.before]': "places() !== undefined && labels() !== 'below'",
    '[class.brief]': "places() !== undefined && labels() === 'brief'",
    '[style.--places]': 'places()',
  },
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
          [class.later]="cell.place > 1"
          [class.text]="!cell.figure && !cell.parts"
          [class.thousands]="cell.place === 1 && cell.figure?.number.length > 4"
          [class.ten-thousands]="
            cell.place === 1 && cell.figure?.number.length > 5
          "
          [style.grid-column]="cell.place"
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
      <span [attr.aria-hidden]="cell.said ? 'true' : null">@if (cell.star) {<ion-icon class="star" name="star" aria-hidden="true" />}@if (cell.roast; as degree) {<app-roast-swatch [degree]="degree" />}@if (cell.parts; as parts) {@for (part of parts; track $index; let last = $last) {<ng-container [ngTemplateOutlet]="piece" [ngTemplateOutletContext]="{ $implicit: part }" />@if (!last) {<span class="joint">&#160;{{ cell.joint }} </span>}}} @else {<ng-container [ngTemplateOutlet]="piece" [ngTemplateOutletContext]="{ $implicit: cell }" />}</span>
      @if (cell.said) {
        <span class="visually-hidden">{{ cell.said }}</span>
      }
    </ng-template>
    <!-- prettier-ignore -->
    <ng-template #piece let-part>@if (part.flavors; as flavors) {<app-flavor-list [items]="flavors" [lines]="4" [all]="!!part.flavorsAll" (allOpened)="opened.emit(part.key + ':all')" />} @else if (part.figure; as figure) {<span class="piece">{{ figure.number }}@if (figure.unit) {&#160;<span class="unit">{{ figure.unit }}</span>}</span>} @else {{{ part.shown }}}</ng-template>
  `,
})
export class CardValuesComponent {
  /** Its one value behind the label, for a place beside a heading. */
  public readonly inline = input(false, { transform: booleanAttribute });

  public readonly values = input.required<readonly CardValue[]>();
  /** Every value keeps its column, and a long label or value wraps in it. */
  public readonly wraps = input(false, { transform: booleanAttribute });
  /**
   * Two or three fixed places, one for each of `values`: every card of a list has a value
   * in the same column. An empty one (`shown` is '') keeps its place free.
   */
  public readonly places = input<2 | 3 | undefined>(undefined);
  /**
   * Where the labels stand in such places: below the value, or before it in one line. Brief
   * ones, such as "GH", leave room for both places on a narrow card too.
   */
  public readonly labels = input<'below' | 'before' | 'brief'>('below');
  /**
   * Places that do not fit side by side stand below each other. Not in a list, whose cards
   * keep their columns alike.
   */
  public readonly stackable = input(false, { transform: booleanAttribute });
  /** A value that is a link was tapped: its key. */
  public readonly opened = output<string>();

  private readonly grid = viewChild.required<ElementRef<HTMLElement>>('grid');
  private readonly textScale = appTextScale();
  private readonly windowSize = windowSizes();
  /** Content width of the grid as last reported by the shared ResizeObserver. */
  private observedWidth = 0;

  /** The places did not fit side by side when last measured. */
  private readonly stacked = signal(false);
  private readonly largeText = computed(() => valuesAsList(this.textScale()));
  protected readonly listed = computed(
    () => this.largeText() || (this.stackable() && this.stacked()),
  );

  /** Cells that did not fit their column when last measured. */
  private readonly cut = signal(NONE);

  protected readonly rows = computed((): CardValueCell[] => {
    const fixed = this.places() !== undefined && !this.listed();
    const places = this.places() === undefined ? undefined : this.values();
    const values = this.values().filter((value) => !places || value.shown);
    const cut = this.cut();
    const wide = values.map(
      (value) => !!value.wide || !!value.clamp || cut.has(value.key),
    );
    const shownIn = (form: CardForm) =>
      values.map((value) => !value.hiddenIn?.includes(form));
    const fullIn = (form: CardForm, columns: 2 | 3) =>
      fullAmong(shownIn(form), wide, columns);
    const two = fullIn('two', 2);
    const narrow = fullIn('narrow', 2);
    const three = fullIn('three', 3);
    return values.map((value, index) => ({
      ...value,
      place: fixed ? places.indexOf(value) + 1 : undefined,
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
    let seenWindow = untracked(() => this.windowSize());
    let seenScale = untracked(() => this.textScale());
    // A new grid is planned from the last grid the shared ResizeObserver
    // reported, so a card inserted into a list is drawn right in its first
    // frame without a layout read; what that cannot decide is measured once
    // the observer reports the grid, together with the other new grids. A
    // grid already laid out plans in phases when its values change, and reads
    // its width once right after the window or the text size changed it.
    afterRenderEffect({
      earlyRead: (): FitPlan | undefined => {
        const values = this.values();
        const size = this.windowSize();
        const scale = this.textScale();
        const changed = size !== seenWindow || scale !== seenScale;
        seenWindow = size;
        seenScale = scale;
        return untracked(() => this.plan(values, changed));
      },
      write: (plan) => {
        const next = plan();
        if (next && !('cut' in next)) {
          this.grid().nativeElement.classList.add('measuring');
        }
        return next;
      },
      mixedReadWrite: (plan) => {
        const known = plan();
        if (!known) {
          return undefined;
        }
        return 'cut' in known
          ? { cut: known.cut, measured: false }
          : {
              cut: measureCardValuesGrid(
                this.grid().nativeElement,
                this.values(),
                known,
              ),
              measured: true,
            };
      },
      read: (fitted) => {
        const result = fitted();
        if (!result) {
          return;
        }
        if (result.measured) {
          this.grid().nativeElement.classList.remove('measuring');
        }
        this.apply(result.cut);
      },
    });
    this.keepPlacesFitted();
    this.observeGrid();
  }

  /** One shared ResizeObserver watches all card grids after layout. */
  private observeGrid(): void {
    effect((onCleanup) => {
      const grid = this.grid().nativeElement;
      onCleanup(
        observeCardValuesGrid(grid, {
          listed: () => this.listed() || this.wraps(),
          values: () => this.values(),
          onWidth: (width) => (this.observedWidth = width),
          apply: (cut) => this.apply(cut),
        }),
      );
    });
  }

  /** Called by the constructor: fits the places anew with their values and their width. */
  private keepPlacesFitted(): void {
    const fitPlaces = () => this.fitPlaces();
    afterRenderEffect(() => {
      this.values();
      this.stackable();
      this.textScale();
      untracked(fitPlaces);
    });
    refitOnResize(
      computed(() => (this.stackable() ? this.grid() : undefined)),
      fitPlaces,
    );
    afterNextRender(() => {
      void document.fonts?.ready.then(fitPlaces);
    });
  }

  /**
   * Whether the places, none narrower than its words, fit side by side, and words need no
   * more than three lines there.
   */
  private fitPlaces(): void {
    if (!this.stackable() || this.largeText()) {
      return;
    }
    const grid = this.grid().nativeElement;
    const { classList } = grid.parentElement;
    const wasListed = classList.contains('list');
    // Its cells may be measured in the same frame, each on one line.
    const isMeasured = grid.classList.contains('measuring');
    grid.classList.remove('measuring');
    classList.remove('list');
    classList.add('places');
    const room = grid.getBoundingClientRect().width;
    const places = [...grid.children].reduce(
      (sum, place) => sum + place.getBoundingClientRect().width,
      0,
    );
    const isCramped = [...grid.querySelectorAll('.text > dd')].some(
      (words) =>
        words.getBoundingClientRect().height >
        (MOST_LINES + 0.5) * parseFloat(getComputedStyle(words).lineHeight),
    );
    grid.classList.toggle('measuring', isMeasured);
    classList.toggle('list', wasListed);
    classList.toggle('places', !wasListed);
    this.stacked.set(isCramped || places > room + 0.5);
  }

  private plan(
    values: readonly CardValue[],
    changed: boolean,
  ): FitPlan | undefined {
    if (this.listed() || this.wraps()) {
      return { cut: NONE };
    }
    const grid = this.grid().nativeElement;
    if (changed || this.observedWidth > 0) {
      const width = changed
        ? grid.getBoundingClientRect().width
        : this.observedWidth;
      return planCardValues(values, width, readGridMetrics(grid));
    }
    const cut = planFromLastGrid(values);
    return cut ? { cut } : undefined;
  }

  private apply(cut: ReadonlySet<string>): void {
    // Untracked: the read phase that applies a plan must not run again when
    // the shared observer changes the cut.
    const before = untracked(() => this.cut());
    if (cut.size !== before.size || [...cut].some((key) => !before.has(key))) {
      this.cut.set(cut);
    }
  }
}
