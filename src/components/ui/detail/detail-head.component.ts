import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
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

import { refitOnResize } from '../../../classes/angular/refit-on-resize';
import { appTextScale } from '../../../classes/angular/text-scale';
import { windowSizes } from '../../../classes/angular/window-size';
import { valuesAsList } from '../card-values/card-values-rules';

/**
 * The head of a detail, as the card of the entry in its list: the picture
 * (`[bqLead]`), the name as a heading, lines below it in parts ("Röster ·
 * Tag 16 nach Röstung") and the marks at the end (`[bqMarks]`: rating,
 * heart, trophy); what follows the head (`[bqBelow]`, the rest of a bag)
 * spans the card. The name is never cut: it wraps between words, and where
 * one word does not fit beside the picture, or at 200 % text, the picture
 * goes and the marks move below. A `link` name is the button that opens
 * what it names, with "›" after its last word, measured with it.
 */
@Component({
  selector: 'app-detail-head',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet],
  host: { '[class.bare]': 'bare()' },
  styles: `
    /* A card: 16 round, 14 by 16 inside. */
    :host {
      display: block;
      padding: calc(var(--bq-space-3) + var(--bq-space-1) / 2) var(--bq-space-4);
      border-radius: var(--bq-radius-card);
      background: var(--bq-surface-card);
      box-shadow:
        var(--bq-shadow-card),
        inset 0 0 0 1px var(--bq-border-card);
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

    /* 24/700, at most 36; broken between words only. */
    h2 {
      margin: 0;
      font-size: var(--bq-type-detail-name);
      font-weight: 700;
      line-height: var(--bq-leading-heading);
      color: var(--bq-text-primary);
      hyphens: manual;
      overflow-wrap: normal;
    }

    .link {
      display: inline;
      padding: 0;
      border: 0;
      background: transparent;
      color: inherit;
      font: inherit;
      text-align: start;
      cursor: pointer;
    }

    .link:focus-visible {
      outline: var(--bq-focus-ring-width) solid var(--bq-focus-ring);
      outline-offset: var(--bq-focus-ring-offset);
    }

    /* "›" after the last word of a link: an empty inline box, so no line
       breaks before it, and it adds nothing to the text of the name. */
    .arrow::after {
      content: '';
      margin-inline-start: var(--bq-space-1);
      padding-inline-start: 0.7em;
      background-color: var(--bq-text-secondary);
      mask: url('data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><path fill="none" stroke="black" stroke-linecap="round" stroke-linejoin="round" stroke-width="48" d="M184 112l144 144-144 144"/></svg>')
        no-repeat center / 0.7em 0.7em;
    }

    :host-context([dir='rtl']) .arrow::after {
      transform: scaleX(-1);
    }

    @media (forced-colors: active) {
      .arrow::after {
        forced-color-adjust: none;
        background-color: CanvasText;
      }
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

    :host(.bare) .word {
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
        @if (link()) {
          <button type="button" class="link" (click)="opened.emit()">
            <ng-container *ngTemplateOutlet="wordsOfName" />
          </button>
        } @else {
          <ng-container *ngTemplateOutlet="wordsOfName" />
        }
      </h2>
      @for (line of lines(); track $index) {
        <p class="lines">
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
    <ng-template #wordsOfName>
      <!-- prettier-ignore -->
      @for (word of words(); track $index; let last = $last) {<span class="word" [class.arrow]="last && link()">{{ word }}</span>{{ last ? '' : ' ' }}}
    </ng-template>
  `,
})
export class DetailHeadComponent {
  public readonly name = input.required<string>();
  /** The lines below the name, each in parts. */
  public readonly lines = input<readonly (readonly string[])[]>([]);
  /** The name opens what it names. */
  public readonly link = input(false);
  /** Id of the name, for a region it names. */
  public readonly titleId = input<string | null>(null);
  public readonly opened = output<void>();

  private readonly head = viewChild.required<ElementRef<HTMLElement>>('head');
  private readonly textScale = appTextScale();
  private readonly windowSize = windowSizes();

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
