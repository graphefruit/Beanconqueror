import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

/** A chip that is pressed while its value is chosen. */
export interface MultiChip {
  readonly name: string;
  readonly pressed: boolean;
}

/** A value offered to add, with what a screen reader says for it. */
export interface ChipSuggestion {
  readonly name: string;
  /** e.g. "Add Melodrip" */
  readonly say: string;
}

/** At most this many suggestions, in one line. */
const SUGGESTIONS_MAX = 3;

/**
 * Several choices as chips that wrap into further lines, each pressed or
 * not (aria-pressed, a tick), with a chip to add one first. Above them a
 * quiet line of its label and up to three suggestions; those that do not
 * fit into the line are left out. When none fits beside the label, the label
 * goes above them, and the line goes when none fits at all. The chips are no
 * group of their own: the heading of the page names them. The page changes
 * them on `toggled` and opens its own way to add.
 */
@Component({
  selector: 'app-multi-chip-group',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div #box>
      @if (shownSuggestions().length) {
        <div
          #line
          class="suggest"
          role="group"
          [attr.aria-label]="suggestionsLabel()"
        >
          <span class="suggest-label" aria-hidden="true">{{
            suggestionsLabel()
          }}</span>
          <div class="suggest-line">
            @for (suggestion of shownSuggestions(); track suggestion.name) {
              <button
                type="button"
                class="chip quiet"
                [attr.aria-label]="suggestion.say"
                (click)="take(suggestion.name)"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                  <path d="M12 5v14M5 12h14" /></svg
                >{{ suggestion.name }}
              </button>
            }
          </div>
        </div>
      }
      <div class="chips">
        <button type="button" class="chip add" (click)="add.emit()">
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M12 5v14M5 12h14" /></svg
          >{{ addLabel() }}
        </button>
        @for (chip of chips(); track chip.name) {
          <button
            type="button"
            class="chip"
            [attr.data-chip]="chip.name"
            [attr.aria-pressed]="chip.pressed"
            (click)="toggled.emit(chip.name)"
          >
            @if (chip.pressed) {
              <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
            }
            {{ chip.name }}
          </button>
        }
      </div>
    </div>
  `,
  styleUrl: './multi-chip-group.component.scss',
})
export class MultiChipGroupComponent {
  public readonly chips = input.required<readonly MultiChip[]>();
  /** Text of the first chip, e.g. "Add accessory". */
  public readonly addLabel = input.required<string>();
  /** Values to add, best first. */
  public readonly suggestions = input<readonly ChipSuggestion[]>([]);
  /** Shown and said above them, e.g. "Suggestions for V60 02". */
  public readonly suggestionsLabel = input('');
  /** A chip or a suggestion was tapped: the page presses or releases it. */
  public readonly toggled = output<string>();
  /** The add chip was tapped. */
  public readonly add = output();

  protected readonly shownSuggestions = computed(() =>
    this.suggestions().slice(0, SUGGESTIONS_MAX),
  );

  private readonly box = viewChild.required<ElementRef<HTMLElement>>('box');
  private readonly line = viewChild<ElementRef<HTMLElement>>('line');
  /** A suggestion just taken: its chip gets the focus once it is there. */
  private readonly taken = signal<string | undefined>(undefined);

  constructor() {
    // A font that comes later changes the width of the suggestions, not of the box.
    afterRenderEffect((onCleanup) => {
      let live = true;
      void document.fonts?.ready.then(() => live && this.fit());
      onCleanup(() => (live = false));
    });
    afterRenderEffect(() => {
      this.shownSuggestions();
      this.fit();
    });
    // Width and text size change what fits; both change the size of the box.
    afterRenderEffect((onCleanup) => {
      const resize = new ResizeObserver(() => this.fit());
      resize.observe(this.box().nativeElement);
      onCleanup(() => resize.disconnect());
    });
    afterRenderEffect(() => {
      const name = this.taken();
      this.chips();
      if (name === undefined) {
        return;
      }
      this.taken.set(undefined);
      [...this.box().nativeElement.querySelectorAll<HTMLElement>('[data-chip]')]
        .find((chip) => chip.dataset['chip'] === name)
        ?.focus();
    });
  }

  /** Adds a suggestion; the focus follows it to its chip. */
  protected take(name: string): void {
    this.toggled.emit(name);
    this.taken.set(name);
  }

  /**
   * Hides the suggestions from the first that runs past the line on; puts
   * the label above them when none fits beside it, and hides the line when
   * none fits at all.
   */
  private fit(): void {
    const line = this.line()?.nativeElement;
    const row = line?.querySelector('.suggest-line');
    if (!line || !row) {
      return;
    }
    const buttons = [...row.querySelectorAll('button')];
    line.hidden = false;
    line.classList.remove('stacked');
    for (const button of buttons) {
      button.hidden = false;
    }
    const overflowing = () => {
      const box = row.getBoundingClientRect();
      return buttons.findIndex((button) => {
        const own = button.getBoundingClientRect();
        return own.right > box.right + 0.5 || own.left < box.left - 0.5;
      });
    };
    let overflows = overflowing();
    if (overflows === 0) {
      line.classList.add('stacked');
      overflows = overflowing();
    }
    if (overflows >= 0) {
      buttons.slice(overflows).forEach((button) => (button.hidden = true));
    }
    line.hidden = overflows === 0;
  }
}
