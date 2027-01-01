import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addOutline, checkmark } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { PiecesComponent } from '../../../components/ui/pieces/pieces.component';
import { ThumbComponent } from '../../../components/ui/thumb/thumb.component';
import type { IBean } from '../../../interfaces/bean/iBean';
import { appText } from '../../../services/i18n/app-language';
import {
  beanChoiceRow,
  type ChoiceWords,
} from '../../../stores/beans/bean-choice-rules';
import type { BeanUsage } from '../../../stores/beans/bean-usage.store';
import type { DeepReadonly } from '../../../stores/core/read-only';

/**
 * A bean that can be chosen: its mark, its picture, its name, and below that what tells it from
 * the others. The row itself is the radio, or the box where several can be ticked.
 */
@Component({
  selector: 'app-bean-choice-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, PiecesComponent, ThumbComponent, TranslatePipe],
  styleUrl: './bean-choice-row.component.scss',
  host: {
    '[attr.role]': "adds() ? 'button' : isMultiple() ? 'checkbox' : 'radio'",
    '[attr.aria-checked]': 'adds() ? null : isPicked()',
    '[attr.aria-label]': 'adds() ? null : said()',
    '[attr.data-bean]': 'row().uuid',
  },
  template: `
    @if (!adds()) {
      <span class="mark" [class.box]="isMultiple()">
        @if (isMultiple() && isPicked()) {
          <ion-icon name="checkmark" />
        }
      </span>
    }
    <app-thumb
      size="row"
      icon="beanconqueror-nodo-coffee-bean"
      [photo]="row().photo"
      [roast]="row().roast"
    />
    <span class="words">
      <span class="name">{{ row().name }}</span>
      &ngsp;<app-pieces class="facts" [pieces]="facts()" [accentAt]="lowAt()" />
    </span>
    @if (last(); as grind) {
      &ngsp;<span class="last" aria-hidden="true">
        {{ 'BREW_GRIND.LAST' | translate }}
        <b class="bq-figure">{{ grind }}</b>
      </span>
    }
    @if (adds()) {
      &ngsp;<span class="visually-hidden">{{
        'BEAN_BLEND.ADD_SAID' | translate
      }}</span>
      <ion-icon class="plus" name="add-outline" aria-hidden="true" />
    }
  `,
})
export class BeanChoiceRowComponent {
  public readonly bean = input.required<DeepReadonly<IBean>>();
  public readonly usage = input<BeanUsage>();
  public readonly words = input.required<ChoiceWords>();
  /** From the archive, but not in its group. */
  public readonly isApart = input(false);
  public readonly isPicked = input(false);
  public readonly isMultiple = input(false);

  /** A tap takes one more, in the place of a choice between them. */
  public readonly adds = input(false);

  /** The last grind size of the one that the brew has; '' for none. */
  public readonly last = input('');
  protected readonly said = computed(() =>
    [
      this.row().said,
      this.last() && `${this.t('BREW_GRIND.LAST')} ${this.last()}`,
    ]
      .filter(Boolean)
      .join(', '),
  );
  private readonly t = appText();

  protected readonly row = computed(() =>
    beanChoiceRow(this.bean(), this.usage(), this.words(), this.isApart()),
  );
  protected readonly facts = computed(() =>
    this.row().parts.map(({ text }) => text),
  );
  protected readonly lowAt = computed(() =>
    this.row().parts.findIndex(({ tone }) => tone === 'low'),
  );

  public constructor() {
    addIcons({ addOutline, checkmark });
  }
}
