import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

/** A chip that is pressed while its value is chosen. */
export interface MultiChip {
  readonly name: string;
  readonly pressed: boolean;
}

/**
 * Several choices as chips that wrap into further lines, each pressed or
 * not (aria-pressed), with a chip to add one first. The group says what is
 * chosen; the page changes it on `toggled` and opens its own way to add.
 */
@Component({
  selector: 'app-multi-chip-group',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div role="group" [attr.aria-label]="label()">
      <button type="button" class="chip add" (click)="add.emit()">
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="M12 5v14M5 12h14" /></svg
        >{{ addLabel() }}
      </button>
      @for (chip of chips(); track chip.name) {
        <button
          type="button"
          class="chip"
          [attr.aria-pressed]="chip.pressed"
          (click)="toggled.emit(chip.name)"
        >
          {{ chip.name }}
        </button>
      }
    </div>
  `,
  styleUrl: './multi-chip-group.component.scss',
})
export class MultiChipGroupComponent {
  /** Name of the group for screen readers, e.g. "Accessories". */
  public readonly label = input.required<string>();
  public readonly chips = input.required<readonly MultiChip[]>();
  /** Text of the first chip, e.g. "Add accessory". */
  public readonly addLabel = input.required<string>();
  /** A chip was tapped: the page presses or releases it. */
  public readonly toggled = output<string>();
  /** The add chip was tapped. */
  public readonly add = output();
}
