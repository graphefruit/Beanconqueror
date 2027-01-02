import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  model,
  viewChild,
  viewChildren,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import { largeText } from '../cell-grid/cell-grid-layout';
import { ChoiceOption } from '../choice-sheet/choice-sheet.component';
import { chooseByKey, radioTabStop } from '../radio-keys/radio-keys';

let nextId = 0;

/**
 * A single choice among two to five short words as the segment of the app: a
 * pill as wide as its row with the chosen option filled. Where the
 * form allows no choice ("unknown"), a tap on the chosen option takes it
 * back. Tab reaches the chosen option, the arrow keys choose a neighbour. A
 * hint of the chosen option shows below it ("Omni: for filter and
 * espresso"). At large text, and where the options do not fit side by
 * side, they stand below each other in the same frame.
 */
@Component({
  selector: 'app-segment',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  styleUrl: './segment.component.scss',
  template: `
    <div
      #track
      class="track"
      role="radiogroup"
      [attr.aria-label]="label() | translate: labelParams()"
      [attr.aria-describedby]="describedBy()"
    >
      @for (option of options(); track option.value) {
        <button
          #option
          type="button"
          role="radio"
          [attr.aria-checked]="option.value === value()"
          [attr.aria-describedby]="
            option.value === value() && hint() ? hintId : null
          "
          [tabIndex]="option.value === focusable() ? 0 : -1"
          (click)="choose(option.value)"
          (keydown)="move($event, $index)"
        >
          {{ option.label | translate }}
        </button>
      }
    </div>
    @if (hint()) {
      <span class="hint" [id]="hintId">{{ hint() | translate }}</span>
    }
  `,
})
export class SegmentComponent<T> {
  /** Translation key of the name of the group, e.g. "Roast category". */
  public readonly label = input.required<string>();
  /** What that text asks for, e.g. the field whose unit is chosen. */
  public readonly labelParams = input<Readonly<Record<string, string>>>({});
  /** Id of a text beside it that says more about the choice. */
  public readonly describedBy = input<string | null>(null);
  /** Labels and hints are translation keys. */
  public readonly options = input.required<readonly ChoiceOption<T>[]>();
  /** null for no choice. */
  public readonly value = model<T | null>(null);
  /** A tap on the chosen option takes the choice back. */
  public readonly deselectable = input(false);

  protected readonly hintId = `bq-segment-${nextId++}-hint`;

  private readonly track = viewChild.required<ElementRef<HTMLElement>>('track');
  private readonly buttons =
    viewChildren<ElementRef<HTMLButtonElement>>('option');

  protected readonly hint = computed(
    () =>
      this.options().find((option) => option.value === this.value())?.hint ??
      '',
  );

  private readonly values = computed(() =>
    this.options().map((option) => option.value),
  );
  /** The option Tab reaches: the chosen one, else the first. */
  protected readonly focusable = computed(() =>
    radioTabStop(this.values(), this.value()),
  );

  public constructor() {
    // Width and text size change what fits; both change the size of the track.
    afterRenderEffect((onCleanup) => {
      const track = this.track().nativeElement;
      let frame = 0;
      // Stacking changes the size it observes: in the next frame, not inside
      // the observer, which would report a loop.
      const resize = new ResizeObserver(() => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => this.fit(track));
      });
      resize.observe(track);
      onCleanup(() => {
        cancelAnimationFrame(frame);
        resize.disconnect();
      });
    });
    afterRenderEffect(() => {
      this.options();
      this.fit(this.track().nativeElement);
    });
  }

  /** Focuses the option Tab reaches, e.g. after a question about it was cancelled. */
  public focus(): void {
    this.buttons()
      .find(({ nativeElement }) => nativeElement.tabIndex === 0)
      ?.nativeElement.focus();
  }

  protected choose(value: T): void {
    this.value.set(
      this.deselectable() && value === this.value() ? null : value,
    );
  }

  protected move(event: KeyboardEvent, at: number): void {
    chooseByKey(
      event,
      at,
      this.values(),
      (value) => this.value.set(value),
      this.buttons(),
    );
  }

  /**
   * Side by side, or below each other at large text and where a label
   * would be cut. Straight on the element: measuring needs the track drawn
   * each way.
   */
  private fit(track: HTMLElement): void {
    track.classList.remove('stacked');
    const fontSize = parseFloat(getComputedStyle(track).fontSize);
    if (largeText(window.innerWidth, fontSize)) {
      track.classList.add('stacked');
      return;
    }
    const cut = [...track.children].some(
      (button) => button.scrollWidth > button.clientWidth + 1,
    );
    if (cut || track.scrollWidth > track.clientWidth + 1) {
      track.classList.add('stacked');
    }
  }
}
