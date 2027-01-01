import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { arrowForwardOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { largeTextOfApp } from '../../../components/ui/cell-grid/large-text';
import { DetailGroupComponent } from '../../../components/ui/detail/detail-group.component';
import { IMill } from '../../../interfaces/mill/iMill';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { DeepReadonly } from '../../../stores/core/read-only';
import { grindScaleOf } from '../../../stores/mills/grind-scale';
import { hasMicronScale } from '../../../stores/mills/grinder-view-rules';
import { modelChanges } from './grinder-texts';

/**
 * Asks whether a grinder takes over the model of the device that was connected:
 * what would change, and what stays. The wizard has the answers in its foot.
 */
@Component({
  selector: 'app-grinder-model',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, TranslatePipe, DetailGroupComponent],
  host: { '[class.large-text]': 'largeText()' },
  styleUrl: './grinder-model.component.scss',
  template: `
    <app-detail-group
      icon="beanconqueror-nodo-coffee-grinder"
      [heading]="'GRINDER.MODEL_QUESTION' | translate"
    >
      <p>{{ 'GRINDER.MODEL_TEXT' | translate }}</p>
      <dl>
        @for (change of changes(); track change.label) {
          <div>
            <dt>{{ change.label | translate }}</dt>
            <dd>
              <span class="visually-hidden">{{ change.said }}</span>
              <span aria-hidden="true"
                >{{ change.before }}
                <ion-icon name="arrow-forward-outline" [flipRtl]="true" />&ngsp;
                <b>{{ change.after }}</b></span
              >
            </dd>
          </div>
        }
      </dl>
      <p class="keeps">
        @for (key of keeps(); track key) {
          {{ key | translate }}
        }
      </p>
    </app-detail-group>
  `,
})
export class GrinderModelComponent {
  private readonly text = appText();
  private readonly language = appLanguage();

  public readonly mill = input.required<DeepReadonly<IMill>>();
  /** The id of the model. */
  public readonly model = input.required<string>();
  public readonly hasBrews = input.required<boolean>();

  protected readonly largeText = largeTextOfApp();
  protected readonly changes = computed(() =>
    modelChanges(this.mill(), this.model(), this.text, this.language()),
  );
  protected readonly keeps = computed(() => [
    'GRINDER.MODEL_KEEPS',
    ...(this.hasBrews() && grindScaleOf(this.mill()).kind === 'text'
      ? ['GRINDER.MODEL_KEEPS_TEXT']
      : []),
    ...(hasMicronScale(this.mill()) ? [] : ['GRINDER.MODEL_WITHOUT']),
  ]);

  public constructor() {
    addIcons({ arrowForwardOutline });
  }
}
