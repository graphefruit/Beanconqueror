import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { IonToggle } from '@ionic/angular';

import { EitherTextComponent } from '../either-text/either-text.component';

/**
 * A row with a switch in the middle of its name, and what the switch does below both: the
 * switch stays where it is when that text changes, comes or goes.
 */
@Component({
  selector: 'app-switch-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonToggle, EitherTextComponent],
  template: `
    <ion-toggle
      justify="space-between"
      [checked]="on()"
      (ionChange)="switched.emit($event.detail.checked)"
      ><span class="name" [class.grey]="grey()">{{ name() }}</span></ion-toggle
    >
    @if (hintOff()) {
      <app-either-text
        class="hint"
        [text]="hint()"
        [other]="hintOff()"
        [second]="!on()"
      />
    } @else if (hint()) {
      <p class="hint">{{ hint() }}</p>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      justify-content: center;
      box-sizing: border-box;
      min-height: var(--bq-row-height);
      padding: var(--bq-space-3) var(--bq-section-pad);
    }

    /* Its target reaches over the padding of the row. */
    ion-toggle {
      width: 100%;
      margin-block: calc(-1 * var(--bq-space-3));
      padding-block: var(--bq-space-3);

      &::part(label) {
        margin-block: 0;
      }
    }

    .name {
      font-size: var(--bq-type-body);
      font-weight: 500;
      line-height: var(--bq-leading-subhead);
      color: var(--bq-text-primary);
      hyphens: manual;

      &.grey {
        color: var(--bq-text-secondary);
      }
    }

    /* Not below the switch, where it would read as its label. */
    .hint {
      margin: var(--bq-space-1) 0 0;
      padding-inline-end: calc(var(--bq-toggle-width) + var(--bq-space-3));
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
    }
  `,
})
export class SwitchRowComponent {
  public readonly name = input.required<string>();
  /** What it does, below the name; while it is off `hintOff`, if there is one. */
  public readonly hint = input('');
  public readonly hintOff = input('');
  public readonly on = input.required<boolean>();
  /** What it switches does not show now. */
  public readonly grey = input(false, { transform: booleanAttribute });
  public readonly switched = output<boolean>();
}
