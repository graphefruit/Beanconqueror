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

import { TranslatePipe } from '@ngx-translate/core';

import { refitOnResize } from '../../../classes/angular/refit-on-resize';
import { appTextScale } from '../../../classes/angular/text-scale';
import { largeTextOfApp } from '../cell-grid/large-text';

/** A value with its label, a translation key; '–' stands for no value. */
export interface ValuePair {
  readonly label: string;
  readonly value: string;
  /** Small behind a number: "g". */
  readonly unit?: string;
  /** The value as a screen reader says it, e.g. with its unit in words. */
  readonly said?: string;
  /** A rating: a star in brass leads the number. */
  readonly star?: boolean;
  /** A date, which is text: the digits font is for figures. */
  readonly date?: boolean;
  /** Quiet below its label, e.g. the speed the grinder ran at; and as said. */
  readonly note?: { readonly shown: string; readonly said: string };
}

/**
 * Values side by side, each a small label over the value, without boxes. At
 * large text sizes they move below each other instead of being cut off. In the dark head of a
 * detail (`inHead`, in the place `[bqBelow]` of `app-detail-head`) up to three stand large over
 * their labels, a line between them, or one per line where a word is wider than its column.
 */
@Component({
  selector: 'app-value-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  styleUrl: './value-row.component.scss',
  host: {
    '[class.head]': 'inHead()',
    '[class.large]': 'large()',
    '[class.noted]': 'noted()',
  },
  template: `
    @for (pair of values(); track pair.label) {
      <span #pair class="pair">
        <span class="label">{{ pair.label | translate }}</span>
        <!-- prettier-ignore -->
        <span class="value" [class.date]="pair.date"><span [attr.aria-hidden]="pair.said ? 'true' : null">@if (pair.star) {<span class="star">★</span>&ngsp;}@if (pair.unit) {<span class="bq-figure">{{ pair.value }}<small>&#160;{{ pair.unit }}</small></span>} @else {{{ pair.value }}}</span>@if (pair.said) {<span class="visually-hidden">{{ pair.said }}</span>}</span>
        @if (pair.note; as note) {
          <span class="note"
            ><span aria-hidden="true">{{ note.shown }}</span
            ><span class="visually-hidden">{{ note.said }}</span></span
          >
        }
      </span>
    }
  `,
})
export class ValueRowComponent {
  public readonly values = input.required<readonly ValuePair[]>();
  public readonly inHead = input(false, { transform: booleanAttribute });

  protected readonly noted = computed(() =>
    this.values().some((pair) => pair.note !== undefined),
  );

  /** The first one: its width follows that of the head and, in a row, the words of all. */
  private readonly first = viewChild<ElementRef<HTMLElement>>('pair');
  private readonly textScale = appTextScale();
  private readonly largeText = largeTextOfApp();
  /** A word did not fit its column in the head when last measured. */
  private readonly tooWide = signal(false);
  protected readonly large = computed(
    () => this.inHead() && (this.largeText() || this.tooWide()),
  );

  public constructor() {
    afterRenderEffect(() => {
      this.values();
      this.textScale();
      untracked(() => this.fit());
    });
    refitOnResize(this.first, () => this.fit());
    afterNextRender(() => {
      void document.fonts?.ready.then(() => this.fit());
    });
  }

  /** Whether the columns of the head, none narrower than its words, fit side by side. */
  private fit(): void {
    const host = this.first()?.nativeElement.parentElement;
    if (!host || !this.inHead()) {
      return;
    }
    const stacked = host.classList.contains('large');
    host.classList.remove('large');
    const room = host.getBoundingClientRect().width;
    const columns = [...host.querySelectorAll('.pair')].reduce(
      (sum, pair) => sum + pair.getBoundingClientRect().width,
      0,
    );
    host.classList.toggle('large', stacked);
    this.tooWide.set(columns > room + 0.5);
  }
}
