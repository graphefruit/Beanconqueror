import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { CellGridComponent } from '../../../../components/ui/cell-grid/cell-grid.component';
import type { FieldView } from '../../../../stores/brews/field-view';
import { BrewFieldComponent } from '../fields/brew-field.component';
import type { Told } from '../told';
import { UnitsLineComponent } from './units-line.component';

/** A card of fields: its heading, and below that the box of each. */
@Component({
  selector: 'app-fields-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    BrewFieldComponent,
    CellGridComponent,
    IonIcon,
    TranslatePipe,
    UnitsLineComponent,
  ],
  template: `
    @if (title(); as title) {
      <h2>
        <ion-icon [name]="icon()" aria-hidden="true" />{{ title | translate }}
      </h2>
    }
    <app-cell-grid box [maxColumns]="2">
      @for (view of views(); track view.key) {
        <app-brew-field [view]="view" (told)="told.emit($event)" />
      }
    </app-cell-grid>
    @if (endsWithUnits()) {
      <app-units-line (told)="told.emit($event)" />
    }
  `,
  styleUrl: './fields-card.component.scss',
})
export class FieldsCardComponent {
  /** The key of its heading; '' for a card without one. */
  public readonly title = input('');
  /** The sign before the heading. */
  public readonly icon = input('');
  public readonly views = input.required<readonly FieldView[]>();
  /** Its last line leads to the units of the amounts. */
  public readonly endsWithUnits = input(false);
  public readonly told = output<Told>();
}
