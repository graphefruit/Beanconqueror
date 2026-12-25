import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import type { GrindStep } from '../../../../stores/brews/grind-step-rules';

/** Finer and coarser. Each says where it leads, and is left out where that is nowhere. */
@Component({
  selector: 'app-step-buttons',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (finer(); as grind) {
      <button type="button" (click)="stepped.emit(-1)">− {{ grind }}</button>
    }
    @if (coarser(); as grind) {
      <button type="button" (click)="stepped.emit(1)">+ {{ grind }}</button>
    }
  `,
})
export class StepButtonsComponent {
  public readonly finer = input<string>();
  public readonly coarser = input<string>();
  public readonly stepped = output<GrindStep>();
}
