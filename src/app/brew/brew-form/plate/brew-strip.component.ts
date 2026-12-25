import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import type { BeanLine } from '../../../../stores/brews/bean-line-rules';
import type { Told } from '../told';
import type { ChosenView } from './chosen-view';

/** Beans, method and grinder with their pictures, each a key to its chooser. */
@Component({
  selector: 'app-brew-strip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (bean of beans(); track $index) {
      <button
        type="button"
        [disabled]="locked()"
        (click)="told.emit({ do: 'open', sheet: 'bean', bean: $index })"
      >
        {{ bean.name }} {{ bean.rest?.text }}
      </button>
    }
    <button
      type="button"
      [disabled]="locked()"
      (click)="told.emit({ do: 'open', sheet: 'method' })"
    >
      {{ method().name }}
    </button>
    @if (mill(); as mill) {
      <button
        type="button"
        [disabled]="locked()"
        (click)="told.emit({ do: 'open', sheet: 'mill' })"
      >
        {{ mill.name }}
      </button>
    }
  `,
})
export class BrewStripComponent {
  public readonly beans = input.required<readonly BeanLine[]>();
  public readonly method = input.required<ChosenView>();
  /** Left out where the brew has no such field. */
  public readonly mill = input<ChosenView>();
  /** From the tap on "Start" until the shot is over. */
  public readonly locked = input(false);
  public readonly told = output<Told>();
}
