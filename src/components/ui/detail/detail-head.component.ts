import {
  afterNextRender,
  afterRenderEffect,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  Signal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

import { refitOnResize } from '../../../classes/angular/refit-on-resize';
import { appTextScale } from '../../../classes/angular/text-scale';
import { windowSizes } from '../../../classes/angular/window-size';
import { rollsAwayUnderBar } from '../../header/rolling-heads';
import { valuesAsList } from '../card-values/card-values-rules';
import { largeTextOfApp } from '../cell-grid/large-text';

/**
 * The head of a detail, as the card of the entry in its list: the picture
 * (`[bqLead]`), the name as a heading, lines below it in parts ("Röster ·
 * Tag 16 nach Röstung") and the marks at the end (`[bqMarks]`: rating,
 * heart, trophy); what follows the head (`[bqBelow]`, the rest of a bag)
 * spans the card. The name is never cut: it wraps between words, and where
 * one word does not fit beside the picture, or at 200 % text, the picture
 * goes and the marks move below. With `dark` it is no card: it goes on with the
 * dark head above it, its picture 96 and its words in the middle beside it.
 */
@Component({
  selector: 'app-detail-head',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.bare]': 'bare()',
    '[class.bq-large]': 'large()',
    '[class.bq-on-head]': 'dark()',
    '[style.--texts]': 'lines().length + 1',
  },
  styles: `
    /* A card: 12 round, 14 above and below, its words above those of the
       groups (app-detail-group). */
    :host {
      display: block;
      padding: calc(var(--bq-space-3) + var(--bq-space-1) / 2)
        var(--bq-section-pad);
      border-radius: var(--bq-radius-card);
      background: var(--bq-surface-card);
      box-shadow:
        var(--bq-shadow-card),
        inset 0 0 0 1px var(--bq-border-card);
    }

    :host(.bq-on-head) {
      position: relative;
      isolation: isolate;
      padding: calc(var(--bq-space-1) / 2) var(--bq-gutter)
        calc(var(--bq-space-3) + 2px);
      border-radius: 0;
      background: none;
      box-shadow: none;

      .head {
        /* The name and the lines below it in the middle beside the picture. */
        grid-template-rows: 1fr repeat(var(--texts), auto) 1fr;
        column-gap: calc(var(--bq-space-3) + var(--bq-space-1) / 2);
      }

      .lead {
        grid-row: 1 / -1;
      }

      .name,
      .marks {
        grid-row: 2;
      }

      .lines {
        grid-row: var(--row);
      }

      .marks:empty {
        display: none;
      }
    }

    /* From edge to edge and on above the screen, as the band of a list (app-list-head). */
    :host(.bq-on-head)::before,
    :host(.bq-on-head)::after {
      content: '';
      position: absolute;
      z-index: -1;
      inset: 0;
      border-image: conic-gradient(var(--bq-head) 0 0) fill 0 / 0 / 100vh 100vw
        0;
    }

    :host(.bq-on-head)::after {
      inset-block-start: auto;
      height: 2px;
      border-image: conic-gradient(var(--bq-head-line) 0 0) fill 0 / 0 / 0 100vw;
    }

    .head {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      column-gap: var(--bq-space-3);
      align-items: start;
    }

    .lead {
      grid-column: 1;
      grid-row: 1 / span 3;
    }

    .name {
      grid-column: 2;
      grid-row: 1;
    }

    .lines {
      grid-column: 2 / -1;
    }

    /* Without a picture the name starts at the edge of the card. */
    .head:has(> .lead:empty) {
      grid-template-columns: minmax(0, 1fr) auto;
    }

    .head:has(> .lead:empty) .lead {
      display: none;
    }

    .head:has(> .lead:empty) .name {
      grid-column: 1;
    }

    .head:has(> .lead:empty) .lines {
      grid-column: 1 / -1;
    }

    .head:has(> .lead:empty) .marks {
      grid-column: 2;
    }

    .marks {
      display: flex;
      grid-column: 3;
      grid-row: 1;
      align-items: center;
      gap: calc(var(--bq-space-1) / 2);
      min-height: calc(var(--bq-space-6) + var(--bq-space-1));
    }

    /* 22/600, at most 34; broken between words only. */
    h2 {
      margin: 0;
      font-size: var(--bq-type-detail-name);
      font-weight: 600;
      line-height: var(--bq-leading-heading);
      color: var(--bq-text-primary);
      hyphens: manual;
      overflow-wrap: normal;
    }

    .word {
      white-space: nowrap;
    }

    /* 14 in the second ink; a part keeps its line. */
    p {
      margin: calc(var(--bq-space-1) / 2) 0 0;
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
    }

    .part {
      white-space: nowrap;
    }

    /* Too narrow for a word of the name: the name takes the width. */
    :host(.bare) .head {
      display: flex;
      flex-direction: column;
    }

    :host(.bare) .lead {
      display: none;
    }

    :host(.bare) .marks {
      order: 3;
      margin-block-start: var(--bq-space-2);
    }

    :host(.bare) :is(.word, .part) {
      white-space: normal;
      overflow-wrap: anywhere;
    }

    /* While measuring: the head beside the picture, each word on one line;
       as strong as the rules of a bare head, after them. */
    :host .head.measuring {
      display: grid;
    }

    :host .head.measuring .lead {
      display: block;
    }

    :host .head.measuring .word {
      white-space: nowrap;
    }

    :host .head.measuring .marks {
      order: 0;
      margin-block-start: 0;
    }
  `,
  template: `
    <div #head class="head">
      <span class="lead" aria-hidden="true"
        ><ng-content select="[bqLead]"
      /></span>
      <h2 class="name" [attr.id]="titleId()">
        <!-- prettier-ignore -->
        @for (word of words(); track $index; let last = $last) {<span class="word">{{ word }}</span>{{ last ? '' : ' ' }}}
      </h2>
      @for (line of lines(); track $index) {
        <p class="lines" [style.--row]="$index + 3">
          @for (part of line; track $index; let last = $last) {
            <!-- prettier-ignore -->
            <span class="part">{{ part }}@if (!last) {<span aria-hidden="true">&#160;·</span><span class="visually-hidden">,</span>}</span
            >{{ last ? '' : ' ' }}
          }
        </p>
      }
      <span class="marks"><ng-content select="[bqMarks]" /></span>
    </div>
    <ng-content select="[bqBelow]" />
  `,
})
export class DetailHeadComponent {
  public readonly name = input.required<string>();
  /** The lines below the name, each in parts. */
  public readonly lines = input<readonly (readonly string[])[]>([]);
  /** Id of the name, for a region it names. */
  public readonly titleId = input<string | null>(null);

  /** Goes on with the dark head of the page, in its content. */
  public readonly dark = input(false, { transform: booleanAttribute });
  /** Whether it has rolled away under the bar. */
  public readonly rolled: Signal<boolean>;

  private readonly head = viewChild.required<ElementRef<HTMLElement>>('head');
  private readonly textScale = appTextScale();
  private readonly windowSize = windowSizes();

  protected readonly large = largeTextOfApp();
  protected readonly words = computed(() =>
    this.name()
      .split(/\s+/)
      .filter((word) => word !== ''),
  );
  /** A word did not fit beside the picture when last measured. */
  private readonly tooLong = signal(false);
  protected readonly bare = computed(
    () => this.tooLong() || valuesAsList(this.textScale()),
  );

  public constructor() {
    // The bar says the name once it has rolled away.
    this.rolled = rollsAwayUnderBar(this).rolled;
    afterRenderEffect(() => {
      this.words();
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
    head.classList.remove('measuring');
    const tooLong = widest > column + 0.5;
    if (tooLong !== this.tooLong()) {
      this.tooLong.set(tooLong);
    }
  }
}
