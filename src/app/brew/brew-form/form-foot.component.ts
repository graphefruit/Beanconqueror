import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { BrewBarComponent } from '../../../components/ui/brew-bar/brew-bar.component';
import type {
  BrewBarAction,
  BrewBarButtons,
  BrewBarMark,
} from '../../../interfaces/brew/brew-bar';
import { sessionActionOf } from '../../../stores/brews/brew-bar-rules';
import { MARK_FIELDS } from './brew-form-bar';
import type { Told } from './told';

/** The bar of the form, and the line that counts down to a brew that saves itself. */
@Component({
  selector: 'app-form-foot',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BrewBarComponent],
  styles: `
    /* The line above it lies over the paper. */
    :host {
      position: relative;
      z-index: 1;
      display: block;
      background: var(--bq-surface-page);
    }
  `,
  template: `
    <app-brew-bar
      round
      [buttons]="bar()"
      [clock]="clock()"
      (pressed)="press($event)"
      (corrected)="correct($event)"
    />
  `,
})
export class FormFootComponent {
  public readonly bar = input.required<BrewBarButtons>();
  /** The time of the brew that runs, "0:24". */
  public readonly clock = input('0:00');
  /** Seconds until the brew saves itself; undefined while nothing is counted. */
  public readonly countdown = input<number>();
  public readonly told = output<Told>();

  protected press(button: BrewBarAction): void {
    const action = sessionActionOf(button);
    if (action) {
      this.told.emit({ do: 'press', action });
    } else if (button === 'save') {
      this.told.emit({ do: 'save' });
    } else if (button === 'import') {
      this.told.emit({ do: 'open', sheet: 'import' });
    }
  }

  protected correct(mark: BrewBarMark): void {
    this.told.emit({ do: 'open', sheet: 'mark', field: MARK_FIELDS[mark] });
  }
}
