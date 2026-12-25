import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForwardOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { appLanguage, appText } from '../../../services/i18n/app-language';
import type { ShotRow } from '../../../stores/baristamode/barista-view-rules';
import { AppClock } from '../../../stores/core/app-clock';
import { countKey } from '../../../stores/core/count-key';
import { NO_VALUE } from '../../../stores/core/number-text';
import { shotTexts } from './barista-texts';

let nextId = 0;

/** The shots of today as rows, the newest on top; each opens its graph. */
@Component({
  selector: 'app-shots-today',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, TranslatePipe],
  styleUrl: './shots-today.component.scss',
  template: `
    <h2 [id]="titleId">
      {{ 'TODAY' | translate }} <span class="count">{{ count() }}</span>
    </h2>
    @if (rows().length > 0) {
      <ul role="list" [attr.aria-labelledby]="titleId">
        @for (row of rows(); track row.uuid) {
          <li>
            <button
              type="button"
              aria-haspopup="dialog"
              [attr.aria-label]="row.said"
              (click)="opened.emit(row.uuid)"
            >
              <span class="values">
                <span class="time bq-figure">{{ row.time }}</span>
                <span class="program">{{ row.program }}</span>
                @if (row.grams) {
                  <span class="grams bq-figure"
                    >{{ row.grams }}<small> g</small></span
                  >
                } @else {
                  <span class="grams">{{ none }}</span>
                }
                <span class="miss bq-figure">{{ row.miss }}</span>
                <span class="duration bq-figure">{{ row.duration }}</span>
              </span>
              <ion-icon name="chevron-forward-outline" aria-hidden="true" />
            </button>
          </li>
        }
      </ul>
    }
  `,
})
export class ShotsTodayComponent {
  private readonly t = appText();
  private readonly language = appLanguage();
  private readonly today = inject(AppClock).today;

  /** See machineShots(). */
  public readonly shots = input.required<readonly ShotRow[]>();
  /** The graph of the shot with this uuid is to open. */
  public readonly opened = output<string>();

  protected readonly titleId = `shots-today-${nextId++}`;
  protected readonly none = NO_VALUE;
  protected readonly count = computed(() => {
    const count = this.shots().length;
    if (count === 0) {
      return this.t('BARISTA_LIVE.SHOTS_NONE');
    }
    const { key, params } = countKey(
      'BARISTA_LIVE.SHOTS',
      count,
      this.language(),
    );
    return this.t(key, params);
  });
  protected readonly rows = computed(() => {
    const words = {
      t: this.t,
      language: this.language(),
      today: this.today(),
    };
    return this.shots().map((shot) => ({
      ...shotTexts(shot, words),
      uuid: shot.uuid,
    }));
  });

  public constructor() {
    addIcons({ chevronForwardOutline });
  }
}
