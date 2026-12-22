import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

import { IonButton, IonContent } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { appLanguage, appText } from '../../services/i18n/app-language';
import { countKey } from '../../stores/core/count-key';
import { numberText } from '../../stores/core/number-text';
import { countFigure } from '../../stores/core/value-text';
import { analyticsPage } from '../analytics-popover/analytics-page';

/**
 * Reminds someone who said no to analytics, once they use the app a lot:
 * their beans and brews, why it helps, and two answers alike.
 */
@Component({
  selector: 'app-please-activate-analytics-popover',
  templateUrl: './please-activate-analytics-popover.component.html',
  styleUrls: [
    '../analytics-popover/analytics-page.scss',
    './please-activate-analytics-popover.component.scss',
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page analytics-page' },
  imports: [TranslatePipe, IonContent, IonButton],
})
export class PleaseActivateAnalyticsPopoverComponent {
  public static readonly POPOVER_ID = 'please-activate-analytics-popover';

  private readonly language = appLanguage();
  private readonly text = appText();
  protected readonly page = analyticsPage(
    PleaseActivateAnalyticsPopoverComponent.POPOVER_ID,
  );

  /** The stored beans and brews, counted by the start check that opens it. */
  public readonly beans = input.required<number>();
  public readonly brews = input.required<number>();

  /** Each count as one text ("4.210 Brühungen"), its number set larger. */
  protected readonly figures = computed(() => {
    const language = this.language();
    // The number in the text is the one written with the app's grouping.
    const figure = (key: string, count: number) => {
      const number = numberText(count, language, { max: 0 });
      return countFigure(this.text(key, { count: number }), number);
    };
    const beans = this.beans();
    const brews = this.brews();
    return [
      figure(countKey('ANALYTICS.REMINDER_BEANS', beans, language).key, beans),
      figure(countKey('ANALYTICS.REMINDER_BREWS', brews, language).key, brews),
    ];
  });

  /** The privacy text in parts; the name of the app is never hyphenated. */
  protected readonly privacy = computed(() =>
    this.text('ANALYTICS.REMINDER_PRIVACY')
      .split(/(BeanConqueror)/)
      .filter((part) => part !== '')
      .map((part) => ({ text: part, name: part === 'BeanConqueror' })),
  );

  public answer(consent: boolean): Promise<void> {
    return this.page.answer(consent);
  }
}
