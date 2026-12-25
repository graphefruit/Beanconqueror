import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';

import { CellGridComponent } from '../../../../components/ui/cell-grid/cell-grid.component';
import type { FieldView } from '../../../../stores/brews/field-view';
import { BrewFieldComponent } from '../fields/brew-field.component';
import { EarlierGrindsComponent } from '../plate/earlier-grinds.component';
import type { EarlierGrinds } from '../plate/grind-view';
import { hasEarlier } from '../plate/grind-view-rules';
import type { Told } from '../told';

/** A grind size that is a sentence, which leads no plate: its box, and below it those before it. */
@Component({
  selector: 'app-grind-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BrewFieldComponent, CellGridComponent, EarlierGrindsComponent],
  host: { '[class.with-earlier]': 'hasEarlier()' },
  template: `
    <app-cell-grid box>
      <app-brew-field [view]="size()" (told)="told.emit($event)" />
    </app-cell-grid>
    @if (hasEarlier()) {
      <app-earlier-grinds
        inWords
        [grinds]="earlier()"
        (told)="told.emit($event)"
      />
    }
  `,
  styleUrl: './grind-card.component.scss',
})
export class GrindCardComponent {
  public readonly size = input.required<FieldView>();
  public readonly earlier = input.required<EarlierGrinds>();
  public readonly told = output<Told>();

  protected readonly hasEarlier = computed(() => hasEarlier(this.earlier()));
}
