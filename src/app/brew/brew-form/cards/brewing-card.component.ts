import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { powerOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { ChoiceRowComponent } from '../../../../components/ui/choice-row/choice-row.component';
import type { Suggest } from '../../../../interfaces/suggestion/iSuggestion';
import { CARD_HEADS } from '../../../../stores/brews/brew-card-heads';
import type { FieldView } from '../../../../stores/brews/field-view';
import type { MachineLine } from '../../machines/machine-face';
import type { Told } from '../told';
import { ProfileFieldComponent } from './profile-field.component';
import type { WebhookLine } from './webhook-line';

/**
 * What happens at the machine: its row, that of the webhook, and the profile of the brew. It has
 * a heading only with the profile; without that the rows say by themselves what they are about.
 */
@Component({
  selector: 'app-brewing-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChoiceRowComponent, IonIcon, ProfileFieldComponent, TranslatePipe],
  template: `
    <div
      class="card"
      role="group"
      [class.with-heading]="hasHeading()"
      [attr.aria-label]="hasHeading() ? null : (head.title | translate)"
      [attr.aria-labelledby]="hasHeading() ? 'brewing-card-title' : null"
    >
      @if (hasHeading()) {
        <h2 id="brewing-card-title">
          <ion-icon aria-hidden="true" [name]="head.icon" />{{
            head.title | translate
          }}
        </h2>
      }
      @if (hasRows()) {
        <div class="rows">
          @if (machine(); as line) {
            <app-choice-row
              strong
              controlId="brew-machine"
              [flush]="hasHeading()"
              [icon]="hasHeading() ? '' : head.icon"
              [label]="line.title"
              [description]="line.below"
              [valueLabel]="line.state"
              [warn]="line.warn"
              [said]="line.said"
              (opened)="told.emit({ do: 'open', sheet: 'machine' })"
            />
          }
          @if (webhook(); as line) {
            <app-choice-row
              strong
              controlId="brew-webhook"
              valueLabel=""
              [flush]="hasHeading()"
              [icon]="hasHeading() ? '' : 'power-outline'"
              [label]="line.title"
              [description]="line.below"
              (opened)="told.emit({ do: 'open', sheet: 'webhook' })"
            />
          }
        </div>
      }
      @if (profile(); as view) {
        <app-profile-field
          [view]="view"
          [suggest]="suggest()"
          (told)="told.emit($event)"
        />
      }
    </div>
  `,
  styleUrl: './brewing-card.component.scss',
})
export class BrewingCardComponent {
  /** Each is left out where the brew has nothing of it. */
  public readonly machine = input<MachineLine>();
  public readonly webhook = input<WebhookLine>();
  public readonly profile = input<FieldView>();
  /** The profiles of earlier brews. */
  public readonly suggest = input<Suggest>();
  public readonly told = output<Told>();

  protected readonly head = CARD_HEADS.brewing;
  protected readonly hasHeading = computed(() => !!this.profile());
  protected readonly hasRows = computed(
    () => !!this.machine() || !!this.webhook(),
  );

  public constructor() {
    addIcons({ powerOutline });
  }
}
