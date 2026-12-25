import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import type { FieldView } from '../../../../stores/brews/field-view';
import type { MachineLine } from '../../machines/machine-face';
import { BrewFieldComponent } from '../fields/brew-field.component';
import type { Told } from '../told';
import type { WebhookLine } from './webhook-line';

/** What happens at the machine: its row, that of the webhook, and the profile of the brew. */
@Component({
  selector: 'app-brewing-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BrewFieldComponent],
  template: `
    @if (machine(); as line) {
      <button
        type="button"
        (click)="told.emit({ do: 'open', sheet: 'machine' })"
      >
        {{ line.title }} {{ line.below }} {{ line.state }}
      </button>
    }
    @if (webhook(); as line) {
      <button
        type="button"
        (click)="told.emit({ do: 'open', sheet: 'webhook' })"
      >
        {{ line.title }} {{ line.below }}
      </button>
    }
    @if (profile(); as view) {
      <app-brew-field [view]="view" (told)="told.emit($event)" />
    }
  `,
})
export class BrewingCardComponent {
  /** Each is left out where the brew has nothing of it. */
  public readonly machine = input<MachineLine>();
  public readonly webhook = input<WebhookLine>();
  public readonly profile = input<FieldView>();
  public readonly told = output<Told>();
}
