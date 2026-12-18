import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  OnInit,
} from '@angular/core';

import {
  IonButton,
  IonContent,
  ModalController,
  Platform,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';
import moment from 'moment';

import { appText } from '../../services/i18n/app-language';
import { textParagraphs } from '../../stores/settings/analytics-rules';
import { analyticsConsent } from './analytics-consent';

/**
 * The analytics question for an installation that never answered it: a page
 * of its own with two answers alike.
 */
@Component({
  selector: 'analytics-popover',
  templateUrl: './analytics-popover.component.html',
  styleUrl: './analytics-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [TranslatePipe, IonContent, IonButton],
})
export class AnalyticsPopoverComponent implements OnInit {
  private readonly modalController = inject(ModalController);
  private readonly platform = inject(Platform);
  private readonly destroyRef = inject(DestroyRef);
  private readonly consent = analyticsConsent();
  private readonly text = appText();

  public static POPOVER_ID = 'analytics-popover';

  protected readonly paragraphs = computed(() =>
    textParagraphs(this.text('ANALYTICS_INFORMATION_DESCRIPTION')),
  );

  public ngOnInit() {
    // Hardware back must not skip the question.
    const hardwareBack = this.platform.backButton.subscribeWithPriority(
      9999,
      () => undefined,
    );
    this.destroyRef.onDestroy(() => hardwareBack.unsubscribe());
  }

  /**
   * Closes also when the answer could not be saved: the user is told, and the
   * question is asked again at the next start.
   */
  public async answer(consent: boolean): Promise<void> {
    await this.consent(consent, moment().unix());
    void this.modalController.dismiss(
      { dismissed: true },
      undefined,
      AnalyticsPopoverComponent.POPOVER_ID,
    );
  }
}
