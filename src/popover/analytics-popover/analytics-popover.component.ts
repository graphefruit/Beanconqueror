import { ChangeDetectionStrategy, Component, computed } from '@angular/core';

import { IonButton, IonContent } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { appText } from '../../services/i18n/app-language';
import { textParagraphs } from '../../stores/core/text-paragraphs';
import { analyticsPage } from './analytics-page';

/**
 * The analytics question for an installation that never answered it: a page
 * of its own with two answers alike, before the welcome of a new one.
 */
@Component({
  selector: 'analytics-popover',
  templateUrl: './analytics-popover.component.html',
  styleUrl: './analytics-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page analytics-page' },
  imports: [TranslatePipe, IonContent, IonButton],
})
export class AnalyticsPopoverComponent {
  public static readonly POPOVER_ID = 'analytics-popover';

  private readonly text = appText();
  protected readonly page = analyticsPage(AnalyticsPopoverComponent.POPOVER_ID);

  protected readonly paragraphs = computed(() =>
    textParagraphs(this.text('WELCOME_PAGE_ACTIVATE_ANALYTICS_DESCRIPTION')),
  );

  public answer(consent: boolean): Promise<void> {
    return this.page.answer(consent);
  }
}
