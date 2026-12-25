import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import type { Told } from '../told';
import type { GrindView } from './grind-view';
import { StepButtonsComponent } from './step-buttons.component';

/** The grind size with its grinder, those used last and the way finer or coarser. */
@Component({
  selector: 'app-grind-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StepButtonsComponent, TranslatePipe],
  template: `
    {{ grind().size.label | translate }}: {{ grind().size.text || '–' }}
    {{ grind().mill?.name }}
    <app-step-buttons
      [finer]="grind().finer"
      [coarser]="grind().coarser"
      (stepped)="told.emit({ do: 'step', by: $event })"
    />
  `,
})
export class GrindRowComponent {
  public readonly grind = input.required<GrindView>();
  public readonly told = output<Told>();
}
