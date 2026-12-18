import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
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

import { appLanguage, appText } from '../../services/i18n/app-language';
import { numberText } from '../../stores/core/number-text';
import { pluralKey } from '../../stores/core/plural-key';
import { analyticsConsent } from '../analytics-popover/analytics-consent';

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
  host: { class: 'bq-page' },
  imports: [TranslatePipe, IonContent, IonButton],
})
export class PleaseActivateAnalyticsPopoverComponent implements OnInit {
  private readonly modalController = inject(ModalController);
  private readonly platform = inject(Platform);
  private readonly destroyRef = inject(DestroyRef);
  private readonly consent = analyticsConsent();
  private readonly language = appLanguage();
  private readonly text = appText();

  public static POPOVER_ID = 'please-activate-analytics-popover';

  /** The stored beans and brews, counted by the start check that opens it. */
  public readonly beans = input.required<number>();
  public readonly brews = input.required<number>();

  protected readonly figures = computed(() => {
    const language = this.language();
    const figure = (count: number, key: string) => ({
      number: numberText(count, language, { max: 0 }),
      label: this.text(key, { count }),
    });
    return [
      figure(
        this.beans(),
        pluralKey('ANALYTICS.REMINDER_BEANS', this.beans(), language),
      ),
      figure(
        this.brews(),
        pluralKey('ANALYTICS.REMINDER_BREWS', this.brews(), language),
      ),
    ];
  });

  public ngOnInit() {
    // Hardware back must not skip the question.
    const hardwareBack = this.platform.backButton.subscribeWithPriority(
      9999,
      () => undefined,
    );
    this.destroyRef.onDestroy(() => hardwareBack.unsubscribe());
  }

  /**
   * The answer and when it was given are saved together. Closes also when
   * that failed: the user is told, and the reminder comes again.
   */
  public async answer(consent: boolean): Promise<void> {
    await this.consent(consent, moment().unix());
    void this.modalController.dismiss(
      { dismissed: true },
      undefined,
      PleaseActivateAnalyticsPopoverComponent.POPOVER_ID,
    );
  }
}
