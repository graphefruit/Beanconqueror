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
  SaveProgress,
} from '../../../interfaces/brew/brew-bar';
import { MARK_FIELDS } from './brew-form-bar';
import { keyTold } from './key-told';
import type { Told } from './told';

/** The bar of the form, and the line that counts down to a brew that saves itself. */
@Component({
  selector: 'app-form-foot',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BrewBarComponent],
  styles: `
    :host {
      position: relative;
      display: block;
      background: var(--bq-surface-page);
    }
  `,
  template: `
    <app-brew-bar
      round
      [buttons]="bar()"
      [clock]="clock()"
      [progress]="progress()"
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
  /** What has come of a tap on "Save". */
  public readonly progress = input<SaveProgress>();
  public readonly told = output<Told>();

  protected press(key: BrewBarAction): void {
    const told = keyTold(key);
    if (told) {
      this.told.emit(told);
    }
  }

  protected correct(mark: BrewBarMark): void {
    this.told.emit({ do: 'open', sheet: 'mark', field: MARK_FIELDS[mark] });
  }
}
