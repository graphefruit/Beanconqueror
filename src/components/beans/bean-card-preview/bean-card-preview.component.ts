import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import { BeanCardComponent } from '../../../app/beans/bean-card/bean-card.component';
import { IBean } from '../../../interfaces/bean/iBean';
import { CardLevel } from '../../../interfaces/parameter/iCardLevel';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import {
  previewBean,
  sampleBean,
} from '../../../stores/beans/bean-preview-rules';
import { BeanUsageStore } from '../../../stores/beans/bean-usage.store';
import { BeanStore, ingestBean } from '../../../stores/beans/bean.store';
import { DeepReadonly } from '../../../stores/core/read-only';
import { CardPreviewComponent } from '../../ui/card-preview/card-preview.component';

/**
 * The bean card in a view chosen with chips, only to look at: the card of
 * the list itself, of the bean brewed last, else of one there is. Without a
 * bean it shows example values and says so. It follows the stored views.
 */
@Component({
  selector: 'app-bean-card-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, CardPreviewComponent, BeanCardComponent],
  template: `
    <app-card-preview
      headId="bean-card-preview-title"
      [sample]="sample() ? ('BEAN_CARD_PREVIEW_SAMPLE' | translate) : ''"
      [(level)]="level"
    >
      <app-bean-card
        [bean]="bean()"
        [level]="level()"
        [expanded]="expanded()"
        [withActions]="false"
        (toggled)="expanded.set(!expanded())"
      />
    </app-card-preview>
  `,
  // The frame puts the card on the page gutter; the card of the list keeps
  // its own, which would take it twice.
  styles: `
    app-bean-card {
      --bq-gutter: 0px;
    }
  `,
})
export class BeanCardPreviewComponent {
  private readonly beans = inject(BeanStore);
  private readonly usage = inject(BeanUsageStore);
  private readonly t = appText();
  private readonly language = appLanguage();

  protected readonly level = signal<CardLevel>('standard');
  protected readonly expanded = signal(false);

  private readonly chosen = computed(() =>
    previewBean(this.beans.entries(), this.usage.usage()),
  );
  protected readonly sample = computed(() => this.chosen() === undefined);

  /** The bean shown, or the example bean in the language of the app. */
  protected readonly bean = computed((): DeepReadonly<IBean> => {
    const chosen = this.chosen();
    if (chosen) {
      return chosen;
    }
    this.language();
    return ingestBean(
      JSON.stringify(
        sampleBean(
          {
            name: this.t('BEAN_CARD_PREVIEW_NAME'),
            roaster: this.t('BEAN_CARD_PREVIEW_ROASTER'),
            country: this.t('BEAN_CARD_PREVIEW_COUNTRY'),
            processing: this.t('BEAN_CARD_PREVIEW_PROCESSING'),
            aromatics: this.t('BEAN_CARD_PREVIEW_AROMATICS'),
          },
          Date.now(),
        ),
      ),
    );
  });
}
