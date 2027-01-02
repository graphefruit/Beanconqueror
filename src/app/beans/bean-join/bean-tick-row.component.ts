import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { checkmark } from 'ionicons/icons';

import { PiecesComponent } from '../../../components/ui/pieces/pieces.component';
import type { JoinRow } from './bean-join-texts';

/** A bag to tick: its box, its name, and below that what tells it from the others. */
@Component({
  selector: 'app-bean-tick-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, PiecesComponent],
  template: `
    <button
      type="button"
      role="checkbox"
      [attr.aria-checked]="ticked()"
      [attr.data-bag]="row().key"
      (click)="toggled.emit()"
    >
      <span class="box" aria-hidden="true">
        @if (ticked()) {
          <ion-icon name="checkmark" />
        }
      </span>
      <!-- In its content: the name of a button has to hold the words that it shows. -->
      <span class="visually-hidden">{{ row().said }}</span>
      <span class="words" aria-hidden="true">
        <span class="name">{{ row().name }}</span>
        <app-pieces [pieces]="row().parts" />
      </span>
    </button>
  `,
  styleUrl: './bean-tick-row.component.scss',
})
export class BeanTickRowComponent {
  public readonly row = input.required<JoinRow>();
  public readonly ticked = input.required<boolean>();
  public readonly toggled = output<void>();

  public constructor() {
    addIcons({ checkmark });
  }
}
