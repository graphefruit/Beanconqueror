import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  OnInit,
} from '@angular/core';

import {
  IonButton,
  IonCol,
  IonContent,
  IonFooter,
  IonHeader,
  IonRow,
  IonTitle,
  ModalController,
  Platform,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';
import moment from 'moment/moment';

import { storedOrReported } from '../../classes/storedOrReported';
import { UIAlert } from '../../services/uiAlert';
import { UIAnalytics } from '../../services/uiAnalytics';
import { analyticsAnswer } from '../../stores/settings/analytics-rules';
import { SettingsStore } from '../../stores/settings/settings.store';

@Component({
  selector: 'analytics-popover',
  templateUrl: './analytics-popover.component.html',
  styleUrls: ['./analytics-popover.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IonHeader,
    IonTitle,
    IonContent,
    IonFooter,
    IonRow,
    IonCol,
    IonButton,
  ],
})
export class AnalyticsPopoverComponent implements OnInit {
  private readonly modalController = inject(ModalController);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly settingsStore = inject(SettingsStore);
  private readonly uiAlert = inject(UIAlert);
  private readonly platform = inject(Platform);
  private readonly destroyRef = inject(DestroyRef);

  public static POPOVER_ID: string = 'analytics-popover';

  public ngOnInit() {
    // Hardware back must not skip the question.
    const hardwareBack = this.platform.backButton.subscribeWithPriority(
      9999,
      () => undefined,
    );
    this.destroyRef.onDestroy(() => hardwareBack.unsubscribe());
  }

  public async dontActivate() {
    this.uiAnalytics.disableTracking();
    await this.answer(false);
  }

  /** Tracks only once the consent is stored. */
  public async finish() {
    if (await this.answer(true)) {
      await this.uiAnalytics.enableTracking();
    }
  }

  /**
   * Closes also when the answer could not be saved: the user is told, and the
   * question is asked again at the next start.
   */
  private async answer(consent: boolean): Promise<boolean> {
    const saved = await storedOrReported(this.uiAlert, () =>
      this.settingsStore.update((draft) =>
        Object.assign(draft, analyticsAnswer(consent, moment().unix())),
      ),
    );
    void this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      AnalyticsPopoverComponent.POPOVER_ID,
    );
    return saved;
  }
}
