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
import { checkmark, chevronDownOutline } from 'ionicons/icons';

import { appTextScale } from '../../../classes/angular/text-scale';
import { windowSizes } from '../../../classes/angular/window-size';
import { LongPressDirective } from '../../../directive/long-press.directive';
import { valuesAsList } from '../card-values/card-values-rules';
import { SublineFit, sublineFit, SublinePartWidth } from './subline-fit';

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
  /** Left out first where the line is tight even so (a roaster). */
  readonly yields?: boolean;
}

/**
 * The card of an entry in a list (V5 T1, T10): one button with a picture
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
 * tablet (`current` set), the button chooses the entry instead and marks the
 * chosen one (aria-current). In a chooser of several (`checked` set), the
 * button is a box to tick, with a box in place of the arrow.
 */
@Component({
  selector: 'app-list-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon],
  styleUrl: './list-row.component.scss',
  hostDirectives: [
    { directive: LongPressDirective, outputs: ['long-press: held'] },
  ],
  host: {
    '[class.open]': 'expanded()',
    '[class.object]': 'objectCard()',
    '[class.current]': 'current() === true || checked() === true',
    '[class.ticks]': 'checked() !== undefined',
    '[class.one-line]': 'titleLines() === 1',
    '[class.two-lines]': 'titleLines() === 2',
    '[class.bare]': '!tileAtLargeText()',
    '[class.large-text]': 'largeText()',
    '[class.fit-sub]': 'fitSubline()',
    '[class.no-sub]': 'subtitle().length === 0',
    '[class.fit-large]': 'fitSubline() && fitAtLargeText()',
  },
  template: `
    <!-- The button is named by its title and by \`said\`, the values in
         words; what is only shown is hidden from screen readers. -->
    <div class="top">
      <button
        type="button"
        class="head"
        [attr.role]="checked() === undefined ? null : 'checkbox'"
        [attr.aria-checked]="checked() ?? null"
        [attr.aria-expanded]="
          current() === undefined && checked() === undefined ? expanded() : null
        "
        [attr.aria-current]="current() ? 'true' : null"
        [attr.aria-controls]="expanded() ? panelId() : null"
        (click)="toggled.emit()"
      >
        <span class="lead" aria-hidden="true"
          ><ng-content select="[bqLead]"
        /></span>
        <span class="text">
          <span class="line">
            <!-- Words apart, so that only one wider than its line is
                 hyphenated; a line break here would add a space. -->
            <!-- prettier-ignore -->
            <span class="title"><span class="first">{{ words().first }}</span>@for (word of words().rest; track $index) {{{ ' ' }}<span class="word">{{ word }}</span>}<span class="visually-hidden">{{ said() }}</span></span>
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
                  <span class="part" [class.yields]="!!part.yields">@if (part.short) {<span class="long">{{ part.pieces[0] }}</span><span class="shorter">{{ part.short }}</span>} @else {@for (piece of part.pieces; track $index; let last = $last) {<span class="piece" [attr.data-unit]="last || !part.unit ? null : part.unit">{{ piece }}</span>@if (!last) {<span class="dot">&nbsp;· </span>}}}</span>
                }
              </span></span
            >
          }
          <ng-content select="[bqLine]" />
        </span>
        @if (
          current() === undefined && checked() === undefined && !objectCard()
        ) {
          <ion-icon
            class="chevron"
            name="chevron-down-outline"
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
                <ion-icon name="checkmark" />
              }
            </span>
          } @else if (current() === undefined) {
            <ion-icon
              class="chevron"
              name="chevron-down-outline"
              aria-hidden="true"
            />
          }
        </span>
      }
    </div>
    <!-- Below the head over the width of the card, read with the button. -->
    <div class="below" aria-hidden="true">
      <ng-content select="[bqBelow]" />
    </div>
    @if (objectCard() && line()) {
      <div class="rule" aria-hidden="true"></div>
    }
    <div class="values" [attr.aria-hidden]="valuesRead() ? null : 'true'">
      <ng-content select="[bqValues]" />
    </div>
    @if (expanded()) {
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
  /** Said after the title, starting with ', '. */
  public readonly said = input('');
  public readonly expanded = input(false);
  /** Choosing instead of opening: whether this entry is the one shown. */
  public readonly current = input<boolean | undefined>(undefined);
  /** Ticking instead of opening, one of several: whether this entry is ticked. */
  public readonly checked = input<boolean | undefined>(undefined);
  /**
   * The card of a brew or a bean: the title in bold, at its end what
   * `[bqMarks]` projects (rating, heart) with the arrow below, and a line
   * between the head and the values.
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

  /** 200 % text, where the values become a list. */
  protected readonly largeText = computed(() => valuesAsList(this.textScale()));
  private readonly textScale = appTextScale();
  private readonly windowSize = windowSizes();
  private readonly sub = viewChild<ElementRef<HTMLElement>>('sub');
  /** The width of the line below the title, as last observed. */
  private readonly subWidth = signal(0);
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
    addIcons({ checkmark, chevronDownOutline });
    // Read in the read phase of all cards, written after; measured again when
    // the parts, the text size or the width of the line change, also when a
    // hidden page shows again.
    afterRenderEffect({
      earlyRead: () => {
        this.parts();
        this.textScale();
        this.windowSize();
        this.subWidth();
        return this.fitSubline() ? untracked(() => this.measure()) : undefined;
      },
      write: (measured) => {
        const line = measured();
        if (line) {
          this.fit.set(
            line === 'free' ? 'all' : sublineFit(line.parts, line.width, 2),
          );
        }
      },
    });
    // Ends with the card: the effect stops watching when it is destroyed.
    effect((onCleanup) => {
      const sub = this.sub()?.nativeElement;
      if (!sub || !this.fitSubline()) {
        return;
      }
      const observer = new ResizeObserver(([entry]) =>
        this.subWidth.set(Math.round(entry.contentRect.width)),
      );
      observer.observe(sub);
      onCleanup(() => observer.disconnect());
    });
  }

  /**
   * The width of the line below the title and the natural widths of its
   * parts, long and short; none on a hidden page, which has no widths, and
   * 'free' at large text, where it takes the lines it needs.
   */
  private measure():
    { parts: SublinePartWidth[]; width: number } | 'free' | undefined {
    const sub = this.sub()?.nativeElement;
    if (!sub || sub.clientWidth === 0) {
      return undefined;
    }
    const style = getComputedStyle(sub);
    if (style.maxHeight === 'none') {
      return 'free';
    }
    // The dot before each part lies in a margin of 1em cut off at the start;
    // widths to the fraction of a pixel, as the browser fills its lines.
    const dot = parseFloat(style.fontSize);
    const width = (box: Element | null) =>
      box ? box.getBoundingClientRect().width : 0;
    const natural = (part: HTMLElement) =>
      part.scrollWidth > part.clientWidth ? part.scrollWidth : width(part);
    const parts = [...sub.querySelectorAll<HTMLElement>('.part')].map(
      (part) => {
        const shorter = part.querySelector('.shorter');
        return {
          long: shorter
            ? dot + width(part.querySelector('.long'))
            : natural(part),
          short: shorter ? dot + width(shorter) : natural(part),
          yields: part.classList.contains('yields'),
        };
      },
    );
    return { parts, width: width(sub.querySelector('.parts')) };
  }
}
