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
  viewChildren,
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

/** At most this many suggestions. */
const SUGGESTIONS_MAX = 3;

/**
 * Several choices as chips that wrap into further lines, each pressed or
 * not (aria-pressed, a tick). Below them, under their quiet label, up to three
 * suggestions to add and last a chip for anything else. The chips are no group of
 * their own: the heading of the page names them. The page changes them on `toggled`
 * and opens its own way to add.
 */
@Component({
  selector: 'app-multi-chip-group',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet],
  template: `
    @if (chips().length) {
      <div class="chips">
        @for (one of chips(); track one.name) {
          <button
            #chip
            type="button"
            class="chip"
            [attr.data-chip]="one.name"
            [attr.aria-pressed]="one.pressed"
            (click)="toggled.emit(one.name)"
          >
            @if (one.pressed) {
              <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
            }
            {{ one.name }}
          </button>
        }
      </div>
    }
    @if (shownSuggestions().length) {
      <p class="suggest-label" aria-hidden="true">{{ suggestionsLabel() }}</p>
    }
    <div class="chips to-add">
      @if (shownSuggestions().length) {
        <div
          class="suggest"
          role="group"
          [attr.aria-label]="suggestionsLabel()"
        >
          @for (suggestion of shownSuggestions(); track suggestion.name) {
            <button
              type="button"
              class="chip"
              [attr.aria-label]="suggestion.say"
              (click)="take(suggestion.name)"
            >
              <ng-container [ngTemplateOutlet]="plus" />{{ suggestion.name }}
            </button>
          }
        </div>
      }
      <button type="button" class="chip add" (click)="add.emit()">
        <ng-container [ngTemplateOutlet]="plus" />{{ addLabel() }}
      </button>
    </div>

    <ng-template #plus>
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M12 5v14M5 12h14" />
      </svg>
    </ng-template>
  `,
  styleUrl: './multi-chip-group.component.scss',
})
export class MultiChipGroupComponent {
  public readonly chips = input.required<readonly MultiChip[]>();
  /** Text of the last chip, e.g. "Add accessory". */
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

  private readonly shown = viewChildren<ElementRef<HTMLElement>>('chip');
  /** A suggestion just taken: its chip gets the focus once it is there. */
  private readonly taken = signal<string | undefined>(undefined);

  constructor() {
    afterRenderEffect(() => {
      const name = this.taken();
      this.chips();
      if (name === undefined) {
        return;
      }
      this.taken.set(undefined);
      this.shown()
        .find(({ nativeElement }) => nativeElement.dataset.chip === name)
        ?.nativeElement.focus();
    });
  }

  /** Adds a suggestion; the focus follows it to its chip. */
  protected take(name: string): void {
    this.toggled.emit(name);
    this.taken.set(name);
  }
}
