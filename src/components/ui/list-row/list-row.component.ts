import { NgTemplateOutlet } from '@angular/common';
import {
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
  checkmark,
  chevronDownOutline,
  chevronForwardOutline,
  remove,
} from 'ionicons/icons';

import { appTextScale } from '../../../classes/angular/text-scale';
import { windowSizes } from '../../../classes/angular/window-size';
import { LongPressDirective } from '../../../directive/long-press.directive';
import type { ValueFigure } from '../../../interfaces/i18n/sentence';
import {
  CardSignComponent,
  CardSignKind,
} from '../card-marks/card-marks.component';
import { valuesAsList } from '../card-values/card-values-rules';
import { largeTextOfApp } from '../cell-grid/large-text';
import { SublineFit, sublineFit } from './subline-fit';
import {
  measureQueuedTexts,
  measureSublineParts,
  observeSubline,
  rememberSublineLine,
  SublineFont,
  sublineFont,
  sublineLine,
} from './subline-measure';

/**
 * A part of the line below the title made of pieces that share a unit
 * named once, at the end: "GH 150 · KH 125 ppm". With large text each piece
 * takes a line of its own, then with the unit: "GH 150 ppm".
 */
export interface SublineGroup {
  readonly pieces: readonly string[];
  readonly unit: string;
  /** A shorter form of a single piece, where the line is tight. */
  readonly short?: string;
  /** A state of the bean, whose sign leads its word. */
  readonly sign?: CardSignKind;
  /** The state of a device: a dot before its word, filled and the word stronger while on. */
  readonly lamp?: boolean;
  /** Left out first where the line is tight even so (a roaster). */
  readonly yields?: boolean;
}

/**
 * The card of an entry in a list: one button with a picture
 * (`[bqLead]`), the name, a line below it in parts, which wrap as a whole,
 * and the arrow at its end, which
 * opens and closes the card (aria-expanded) and takes a tap anywhere on the
 * card. The values (`[bqValues]`) follow and stay as they are when it opens;
 * an open card adds what only it shows (`[bqExtra]`), then its actions as
 * the last line. A long press of the time of the platform, the
 * context menu key or Shift+F10 is `held`, which opens the sheet of "…".
 * A screen reader says the title and then `said`,
 * the values in words (", 12 brews, …"), as the name of the button; the line
 * below the title and the values are only shown, unless `valuesRead` makes
 * the values a list of their own. A line in the head below the title
 * (`[bqLine]`) belongs to the name of the button, as does one below the
 * whole head (`[bqBelow]`, the rest of a bag). Beside a detail on a wide
 * tablet (`current` set), the button chooses the entry instead, with an arrow
 * towards the detail, and marks the chosen one (aria-current); with `folds` the chosen one
 * opens and closes as well. In a chooser of several (`checked` set), the
 * button is a box to tick, with a box in place of the arrow.
 */
@Component({
  selector: 'app-list-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, NgTemplateOutlet, CardSignComponent],
  styleUrl: './list-row.component.scss',
  hostDirectives: [
    { directive: LongPressDirective, outputs: ['long-press: held'] },
  ],
  host: {
    '[class.open]': 'expanded()',
    '[class.object]': 'objectCard()',
    '[class.dense]': 'objectCard() && !line()',
    '[class.current]': 'current() === true || checked() === true',
    '[class.ticks]': 'checked() !== undefined',
    '[class.one-line]': 'titleLines() === 1',
    '[class.two-lines]': 'titleLines() === 2',
    '[class.bare]': '!tileAtLargeText()',
    '[class.edge-card]': 'leadFill()',
    '[class.lead-fill]': 'leadFills()',
    '[class.beside]': 'current() !== undefined',
    '[class.flow]': 'flow()',
    '[class.large]': 'flow() && isLarge()',
    '[class.large-text]': 'largeText()',
    '[class.fit-sub]': 'fitSubline()',
    '[class.no-sub]': 'subtitle().length === 0 && !flow()',
    '[class.fit-large]': 'fitSubline() && fitAtLargeText()',
  },
  template: `
    <ng-template #lead><ng-content select="[bqLead]" /></ng-template>
    @if (leadFills()) {
      <!-- From the top of the card down to what an open one adds. -->
      <span class="edge" aria-hidden="true"
        ><ng-container [ngTemplateOutlet]="lead"
      /></span>
    }
    @if (flow() && !isLarge()) {
      <span class="tile" aria-hidden="true"
        ><ng-container [ngTemplateOutlet]="lead"
      /></span>
    }
    <!-- The button is named by its title and by \`said\`, the values in
         words; what is only shown is hidden from screen readers. -->
    <div class="top">
      <button
        type="button"
        class="head"
        [attr.role]="checked() === undefined ? null : 'checkbox'"
        [attr.aria-checked]="checked() ?? null"
        [attr.aria-label]="name() || null"
        [attr.aria-expanded]="expands() ? expanded() : null"
        [attr.aria-current]="current() ? 'true' : null"
        [attr.aria-controls]="
          expanded() && current() !== false ? panelId() : null
        "
        (click)="toggled.emit()"
      >
        @if (!leadFill() && !flow()) {
          <span class="lead" aria-hidden="true"
            ><ng-container [ngTemplateOutlet]="lead"
          /></span>
        }
        <span class="text" [class.with-amount]="!!amount()">
          <span class="line">
            <!-- Words apart, so that only one wider than its line is
                 hyphenated, in the order of the script of the name; a line
                 break here would add a space. -->
            <!-- prettier-ignore -->
            <span class="title"><bdi><span class="first">{{ words().first }}</span>@for (word of words().rest; track $index) {{{ ' ' }}<span class="word">{{ word }}</span>}</bdi><span class="visually-hidden">{{ said() }}</span></span>
            @if (side()) {
              <span class="side" aria-hidden="true">{{ side() }}</span>
            }
          </span>
          @if (parts().length > 0) {
            <span
              #sub
              class="sub"
              aria-hidden="true"
              [class.short]="fit() !== 'all'"
              [class.yield]="fit() === 'yield'"
              ><span class="parts">
                @for (part of parts(); track $index) {
                  <!-- prettier-ignore -->
                  <span class="part" [class.signed]="!!part.sign || part.lamp !== undefined" [class.lit]="!!part.lamp" [class.yields]="!!part.yields">@if (part.sign) {<app-card-sign [kind]="part.sign" [word]="false" />}@if (part.lamp !== undefined) {<span class="lamp" [class.on]="part.lamp"></span>}@if (part.short) {<span class="long">{{ part.pieces[0] }}</span><span class="shorter">{{ part.short }}</span>} @else {@for (piece of part.pieces; track $index; let last = $last) {<span class="piece" [attr.data-unit]="last || !part.unit ? null : part.unit">{{ piece }}</span>@if (!last) {<span class="dot">&nbsp;· </span>}}}</span>
                }
              </span></span
            >
          }
          @if (amount(); as amount) {
            <!-- prettier-ignore -->
            <span class="amount bq-figure" aria-hidden="true" [class.to-edge]="checked() === undefined">{{ amount.number }}<small>&nbsp;{{ amount.unit }}</small></span>
          }
          <ng-content select="[bqLine]" />
        </span>
        @if (checked() === undefined && !objectCard()) {
          <ion-icon
            class="chevron"
            [name]="
              current() === undefined
                ? 'chevron-down-outline'
                : 'chevron-forward-outline'
            "
            aria-hidden="true"
          />
        }
      </button>
      @if (objectCard()) {
        <!-- Above the button, which still takes a tap beside the marks. -->
        <span class="marks">
          <span class="marks-line"><ng-content select="[bqMarks]" /></span>
          @if (checked() !== undefined) {
            <span
              class="chevron tick"
              [class.on]="checked()"
              aria-hidden="true"
            >
              @if (checked()) {
                <ion-icon
                  [name]="checked() === 'mixed' ? 'remove' : 'checkmark'"
                />
              }
            </span>
          } @else if (current() === undefined || folds()) {
            <ion-icon
              class="chevron"
              name="chevron-down-outline"
              aria-hidden="true"
            />
          }
          <span class="rating"><ng-content select="[bqRating]" /></span>
        </span>
      }
    </div>
    @if (flow()) {
      <div class="beside"><ng-content select="[bqBeside]" /></div>
    }
    <!-- Below the head over the width of the card, read with the button. -->
    <div class="below" aria-hidden="true">
      <ng-content select="[bqBelow]" />
    </div>
    @if (objectCard() && line() && !flow()) {
      <div class="rule" aria-hidden="true"></div>
    }
    <div class="values" [attr.aria-hidden]="valuesRead() ? null : 'true'">
      <ng-content select="[bqValues]" />
    </div>
    @if (expanded()) {
      @if (flow() || (leadFill() && !objectCard())) {
        <div class="rule" aria-hidden="true"></div>
      }
      <div class="extra"><ng-content select="[bqExtra]" /></div>
      <div class="panel" [id]="panelId()">
        <ng-content />
      </div>
    }
  `,
})
export class ListRowComponent {
  public readonly title = input.required<string>();
  /** The parts of the line below the title: "Hand grinder", "yesterday". */
  public readonly subtitle = input<readonly (string | SublineGroup)[]>([]);
  /** Short text at the end of the title line, e.g. "Archived". */
  public readonly side = input('');
  /** What an entry is told by, large at the end of the line below the title: a weight. */
  public readonly amount = input<ValueFigure | undefined>(undefined);
  /** The whole name of the button, in place of the title and `said`; begins with the title. */
  public readonly name = input('');
  /** Said after the title, starting with ', '. */
  public readonly said = input('');
  public readonly expanded = input(false);
  /** Choosing instead of opening: whether this entry is the one shown. */
  public readonly current = input<boolean | undefined>(undefined);
  /** Beside a detail, a tap on the entry shown there opens and closes its card. */
  public readonly folds = input(false, { transform: booleanAttribute });
  /**
   * Ticking instead of opening, one of several: whether this entry is ticked; `mixed` for
   * one that stands for several of which only some are.
   */
  public readonly checked = input<boolean | 'mixed' | undefined>(undefined);
  /**
   * The card of a brew or a bean: the title in bold, at its end what
   * `[bqMarks]` projects (trophy, heart) before the arrow, the rating
   * (`[bqRating]`) below them, and a line between the head and the values, if any.
   */
  public readonly objectCard = input(false, { transform: booleanAttribute });
  /** The line below the head of such a card; the compact view has none. */
  public readonly line = input(true);
  /**
   * The values are read as a term–value list after the button; without,
   * only `said` names them and they are hidden from screen readers.
   */
  public readonly valuesRead = input(false, { transform: booleanAttribute });
  /**
   * The title in at most one or two lines, then "…", never broken inside a
   * word; without, it wraps as far as it needs. Large text gives one line
   * two.
   */
  public readonly titleLines = input<1 | 2 | undefined>(undefined);
  /**
   * The picture beside the title at large text; without, the card changes
   * its form only at 200 % text and the text takes the picture's place.
   */
  public readonly tileAtLargeText = input(true);
  /**
   * The picture fills the card from its edge, 84 wide, 60 on a narrow card and beside a detail, 56
   * in the compact view; from large text on there is none.
   */
  public readonly leadFill = input(false, { transform: booleanAttribute });
  /**
   * The card of a bean: the picture in a column of its own, and beside it below the name what
   * `[bqBeside]` projects; then what stands below the head over the whole width. Nothing in
   * it is cut, and what opens is set apart from edge to edge. Large text has no picture.
   */
  public readonly flow = input(false, { transform: booleanAttribute });
  /**
   * The line below the title in at most two lines: where they are too
   * few, parts with a short form take it, then parts that yield are left
   * out. At large text it takes as many lines as it needs.
   */
  public readonly fitSubline = input(false, { transform: booleanAttribute });
  /** The line below the title keeps its two lines at large text too, parts yielding. */
  public readonly fitAtLargeText = input(false, {
    transform: booleanAttribute,
  });
  /** Id of the part an open card adds; unique on the page. */
  public readonly panelId = input.required<string>();
  public readonly toggled = output<void>();

  /** A tap opens or closes the card; on one not shown beside the list it only chooses, also while open. */
  protected readonly expands = computed(
    () =>
      this.checked() === undefined &&
      (this.current() === undefined || (this.folds() && this.current())),
  );
  /** 200 % text, where the values become a list. */
  protected readonly largeText = computed(() => valuesAsList(this.textScale()));
  protected readonly isLarge = largeTextOfApp();
  protected readonly leadFills = computed(
    () => this.leadFill() && !this.isLarge(),
  );
  private readonly textScale = appTextScale();
  private readonly windowSize = windowSizes();
  private readonly sub = viewChild<ElementRef<HTMLElement>>('sub');
  /** The width of the line below the title, as last observed. */
  private observedWidth = 0;
  private seenWindowSize = untracked(() => this.windowSize());
  protected readonly fit = signal<SublineFit>('all');

  protected readonly parts = computed((): readonly SublineGroup[] =>
    this.subtitle().map((part) =>
      typeof part === 'string' ? { pieces: [part], unit: '' } : part,
    ),
  );

  protected readonly words = computed(() => {
    const [first, ...rest] = this.title().split(' ');
    return { first, rest };
  });

  public constructor() {
    addIcons({
      checkmark,
      chevronDownOutline,
      chevronForwardOutline,
      remove,
    });
    afterRenderEffect({
      earlyRead: () => {
        this.parts();
        this.textScale();
        const size = this.windowSize();
        const resized = size !== this.seenWindowSize;
        this.seenWindowSize = size;
        const sub = this.fitSubline() ? this.sub()?.nativeElement : undefined;
        return sub ? untracked(() => this.refit(sub, resized)) : undefined;
      },
      write: (measured) => {
        const next = measured();
        if (next) {
          this.fit.set(next);
        }
      },
    });
    // One shared ResizeObserver watches all fitted sublines after layout.
    effect((onCleanup) => {
      const sub = this.sub()?.nativeElement;
      if (!sub || !this.fitSubline()) {
        this.observedWidth = 0;
        return;
      }
      onCleanup(
        observeSubline(sub, (width) => {
          this.observedWidth = width;
          if (width <= 0) {
            return undefined;
          }
          const font = sublineFont(getComputedStyle(sub));
          rememberSublineLine(this.kind(), { width, font });
          const next = this.fitAt(width, font, false);
          if (next) {
            this.fit.set(next);
            return undefined;
          }
          // Texts not measured yet: those of all cards of this report at once.
          return () => {
            const measured = this.fitAt(width, font, true);
            if (measured) {
              this.fit.set(measured);
            }
          };
        }),
      );
    });
  }

  /** Rows of one kind have lines of one width and font, as far as known. */
  private kind(): string {
    return [
      this.textScale(),
      this.windowSize(),
      this.checked() !== undefined,
      this.current() !== undefined,
    ].join('|');
  }

  /**
   * The form of the line below the title after a render. A new card takes
   * the line of the cards of its kind before it, without reading the layout,
   * so its first frame already shows the right form; the observer corrects
   * it once its own width is known.
   */
  private refit(sub: HTMLElement, resized: boolean): SublineFit | undefined {
    if (resized || this.observedWidth > 0) {
      // After a turn, the observer has not reported the new width yet.
      const width = resized
        ? sub.getBoundingClientRect().width
        : this.observedWidth;
      return this.fitAt(width, sublineFont(getComputedStyle(sub)), true);
    }
    const line = sublineLine(this.kind());
    return line ? this.fitAt(line.width, line.font, false) : undefined;
  }

  /**
   * Which form fits the subline at `subWidth`: none on a hidden page
   * (`subWidth <= 0`) or while a text is unmeasured, `'all'` at large text,
   * else what `sublineFit` gives. `measureNow` measures unknown texts first.
   */
  private fitAt(
    subWidth: number,
    font: SublineFont | 'free',
    measureNow: boolean,
  ): SublineFit | undefined {
    if (subWidth <= 0) {
      return undefined;
    }
    if (font === 'free') {
      return 'all';
    }
    let measured = measureSublineParts(this.parts(), subWidth, font);
    if (!measured && measureNow) {
      measureQueuedTexts();
      measured = measureSublineParts(this.parts(), subWidth, font);
    }
    return measured ? sublineFit(measured.parts, measured.width, 2) : undefined;
  }
}
