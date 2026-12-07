import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  linkedSignal,
  output,
  viewChildren,
} from '@angular/core';

/** One row of a choice; `label` and `hint` are shown as they are. */
export interface ChoiceRowsOption<T> {
  readonly value: T;
  readonly label: string;
  readonly hint?: string;
}

/**
 * A single choice as rows with a radio mark (V5 bqChoiceRows), for a sheet
 * or a choice that has no room for a pill. A tap, Space or Enter chooses a
 * row; the arrow keys only move the focus between the rows, so nothing is
 * chosen while a keyboard or switch control reads them (WCAG 3.2.2). Ionic's
 * radio group chooses on the arrow keys, which is why this is no
 * ion-radio-group. As a pill (`pill`) two short words stand side by side
 * like a segment, and turn into rows again where they no longer fit, e.g. at
 * large text sizes.
 */
@Component({
  selector: 'app-choice-rows',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="rows"
      role="radiogroup"
      [attr.aria-labelledby]="labelledBy()"
      (keydown)="key($event)"
    >
      @for (option of options(); track $index; let index = $index) {
        <div
          #row
          class="row"
          role="radio"
          [attr.aria-checked]="index === chosenIndex()"
          [attr.tabindex]="index === focusIndex() ? 0 : -1"
          (focus)="focusIndex.set(index)"
          (click)="choose(index)"
        >
          <span class="mark" aria-hidden="true"></span>
          <span class="text">
            <span class="label">{{ option.label }}</span>
            @if (option.hint) {
              &ngsp;
              <span class="hint">{{ option.hint }}</span>
            }
          </span>
        </div>
      }
    </div>
  `,
  styleUrl: './choice-rows.component.scss',
  host: { '[class.pill]': 'pill()' },
})
export class ChoiceRowsComponent<T> {
  public readonly options = input.required<readonly ChoiceRowsOption<T>[]>();
  /** The chosen value. */
  public readonly value = input<T>();
  /** Id of the text that names the choice. */
  public readonly labelledBy = input<string | null>(null);
  /** Two short words side by side while they fit. */
  public readonly pill = input(false);
  /** A row was chosen by a tap, Space or Enter, also the one chosen before. */
  public readonly chosen = output<T>();

  private readonly rows = viewChildren<ElementRef<HTMLElement>>('row');

  protected readonly chosenIndex = computed(() =>
    this.options().findIndex((option) => option.value === this.value()),
  );
  /** The one row a Tab reaches: the chosen one, else the first. */
  protected readonly focusIndex = linkedSignal(() =>
    Math.max(0, this.chosenIndex()),
  );

  /** Brings the chosen row whole into view, e.g. when its sheet opens. */
  public reveal(): void {
    this.rows()[this.focusIndex()]?.nativeElement.scrollIntoView({
      block: 'nearest',
    });
  }

  /** Puts the focus on the row of `value`, else on the reachable one. */
  public focus(value?: T): void {
    const index = this.options().findIndex((option) => option.value === value);
    this.moveTo(index >= 0 ? index : this.focusIndex());
  }

  protected choose(index: number): void {
    this.focusIndex.set(index);
    this.chosen.emit(this.options()[index].value);
  }

  protected key(event: KeyboardEvent): void {
    const count = this.options().length;
    const current = this.focusIndex();
    let next: number | undefined;
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowRight':
        next = (current + 1) % count;
        break;
      case 'ArrowUp':
      case 'ArrowLeft':
        next = (current - 1 + count) % count;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = count - 1;
        break;
      case ' ':
      case 'Enter':
        event.preventDefault();
        this.choose(current);
        return;
      default:
        return;
    }
    event.preventDefault();
    this.moveTo(next);
  }

  private moveTo(index: number): void {
    this.focusIndex.set(index);
    this.rows()[index]?.nativeElement.focus();
  }
}
