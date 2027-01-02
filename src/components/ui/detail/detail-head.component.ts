import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  afterRenderEffect,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

import { refitOnResize } from '../../../classes/angular/refit-on-resize';
import { appTextScale, isLargeText } from '../../../classes/angular/text-scale';
import { windowSizes } from '../../../classes/angular/window-size';
import { rollsAwayUnderBar } from '../../header/rolling-heads';
import {
  CardSignComponent,
  CardSignKind,
} from '../card-marks/card-marks.component';
import { largeTextOfApp } from '../cell-grid/large-text';

/** A name of more letters than this is smaller in the head of a form. */
const LONG_NAME = 28;

/** A part of a line below the name; a state of a bean with its sign. */
export interface DetailHeadPart {
  readonly text: string;
  readonly sign?: CardSignKind;
}

/**
 * The head of a detail or of a form, which goes on below the dark bar of its page: the
 * picture (`[bqLead]`, a thumb or a button that opens the photos), the name as a heading, lines below it in parts ("Röster · Tag 16
 * nach Röstung"), the rating (`[bqRating]`) and the marks at the end (`[bqMarks]`: heart,
 * trophy); what follows (`[bqBelow]`, the rest of a bag) spans it. It stands before the
 * column of the page, from edge to edge. The name is never cut: it wraps between words, and
 * where one word does not fit beside the picture, or at large text, the picture goes, and what
 * stands in for it (`[bqBare]`) comes; with `keepsLead` only at large text, and such a word
 * breaks. Only while it is typed (`typing`) it keeps one line, so the page does not move under
 * the finger.
 */
@Component({
  selector: 'app-detail-head',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CardSignComponent, NgTemplateOutlet],
  styleUrl: './detail-head.component.scss',
  host: {
    class: 'bq-on-head',
    '[class.bare]': 'bare()',
    '[class.breaks]': 'tooLong()',
    '[class.typing]': 'typing()',
    '[class.flows]': 'flows()',
    '[class.quiet]': 'quiet()',
    '[class.long]': 'long()',
    '[class.small]': 'small()',
  },
  template: `
    <div #head class="head">
      <span class="lead"><ng-content select="[bqLead]" /></span>
      <div class="words">
        <!-- In the order of the script of the name, also where its words are boxes. -->
        <ng-template #called>
          <!-- prettier-ignore -->
          <bdi>@for (word of words(); track $index; let last = $last) {<span class="word">{{ word }}</span>{{ last ? '' : ' ' }}}</bdi>
        </ng-template>
        @if (level() > 2) {
          <h3
            class="name"
            [attr.id]="titleId()"
            [attr.role]="ofForm() ? 'presentation' : null"
          >
            <ng-container [ngTemplateOutlet]="called" />
          </h3>
        } @else {
          <h2
            class="name"
            [attr.id]="titleId()"
            [attr.role]="ofForm() ? 'presentation' : null"
          >
            <ng-container [ngTemplateOutlet]="called" />
          </h2>
        }
        <div class="below">
          @for (line of shownLines(); track $index) {
            <p
              [class]="line.isRoom ? 'room' : 'lines'"
              [attr.aria-hidden]="line.isRoom || null"
            >
              @for (part of line.parts; track $index; let last = $last) {
                <!-- prettier-ignore -->
                <span class="part" [class.signed]="!!part.sign">@if (part.sign) {<app-card-sign aria-hidden="true" [kind]="part.sign" [word]="false" />}{{ part.text }}@if (!last) {<span aria-hidden="true">&#160;·</span><span class="visually-hidden">,</span>}</span
                >{{ last ? '' : ' ' }}
              }
            </p>
          }
        </div>
        <span class="rating"><ng-content select="[bqRating]" /></span>
        @if (bare()) {
          <ng-content select="[bqBare]" />
        }
      </div>
      <span class="marks"><ng-content select="[bqMarks]" /></span>
    </div>
    <ng-content select="[bqBelow]" />
  `,
})
export class DetailHeadComponent {
  public readonly name = input.required<string>();
  /** The lines below the name, each in parts. */
  public readonly lines = input<
    readonly (readonly (string | DetailHeadPart)[])[]
  >([]);
  /**
   * All that a single line can say while the name is typed. At large text, where no picture
   * is as high as the words, its room is kept from the start.
   */
  public readonly lineRoom = input<readonly string[]>([]);
  /** The name follows what is typed: one line with "…". */
  public readonly typing = input(false);
  /** The picture tells something of its own and stays beside a long word. */
  public readonly keepsLead = input(false, { transform: booleanAttribute });
  /** 3 where the page stands below the title of a pane. */
  public readonly level = input(2);
  /** The name stands in for one that is not there yet. */
  public readonly quiet = input(false);
  /** In a form, whose field has the name: it is no heading there. */
  public readonly ofForm = input(false, { transform: booleanAttribute });
  /** Id of the name, for a region it names. */
  public readonly titleId = input<string | null>(null);

  /** Whether it has rolled away under the bar, which then says its name. */
  public readonly rolled = rollsAwayUnderBar(this).rolled;

  private readonly head = viewChild.required<ElementRef<HTMLElement>>('head');
  private readonly textScale = appTextScale();
  protected readonly shownLines = computed(() => {
    const room = isLargeText(this.textScale()) ? this.lineRoom() : [];
    return [...this.lines(), ...(room.length > 0 ? [room] : [])].map(
      (line, index) => ({
        parts: line.map((part): DetailHeadPart =>
          typeof part === 'string' ? { text: part } : part,
        ),
        isRoom: index === this.lines().length,
      }),
    );
  });
  private readonly windowSize = windowSizes();

  private readonly large = largeTextOfApp();
  protected readonly words = computed(() =>
    this.name()
      .split(/\s+/)
      .filter((word) => word !== ''),
  );
  /** In a form, which has little room below its head. */
  protected readonly long = computed(
    () => this.ofForm() && this.name().length > LONG_NAME,
  );
  /** A word did not fit beside the picture when last measured. */
  protected readonly tooLong = signal(false);
  /** A word breaks beside a picture that stays: smaller, it takes no more lines for that. */
  protected readonly small = computed(
    () => this.keepsLead() && this.tooLong() && !this.large(),
  );
  /** A part of a line below the name is longer than a line. */
  protected readonly flows = signal(false);
  /** Whether the picture had to go, and with it what a tap on it does. */
  public readonly bare = computed(
    () => this.large() || (this.tooLong() && !this.keepsLead()),
  );

  public constructor() {
    afterRenderEffect(() => {
      this.words();
      this.lines();
      this.textScale();
      this.windowSize();
      untracked(() => this.fit());
    });
    // A head first drawn without its width or before its font, as in a
    // dialog that still opens, is measured again once it has them.
    refitOnResize(this.head, () => this.fit());
    afterNextRender(() => {
      void document.fonts?.ready.then(() => this.fit());
    });
  }

  /** Whether the widest word of the name fits its column beside the picture. */
  private fit(): void {
    const head = this.head().nativeElement;
    const name = head.querySelector<HTMLElement>('.name');
    if (!name) {
      return;
    }
    head.classList.add('measuring');
    const column = name.getBoundingClientRect().width;
    const widest = Math.max(
      0,
      ...[...name.querySelectorAll<HTMLElement>('.word')].map(
        (word) => word.getBoundingClientRect().width,
      ),
    );
    const flows = [
      ...head.querySelectorAll<HTMLElement>('.lines .part:not(.signed)'),
    ].some((part) => part.getBoundingClientRect().width > column + 0.5);
    head.classList.remove('measuring');
    this.flows.set(flows);
    const tooLong = widest > column + 0.5;
    if (tooLong !== this.tooLong()) {
      this.tooLong.set(tooLong);
    }
  }
}
