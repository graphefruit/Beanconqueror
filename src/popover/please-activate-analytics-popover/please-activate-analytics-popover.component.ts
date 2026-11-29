import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  OnInit,
  signal,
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
import { UIBeanStorage } from '../../services/uiBeanStorage';
import { UIBrewStorage } from '../../services/uiBrewStorage';
import { analyticsAnswer } from '../../stores/settings/analytics-rules';
import { SettingsStore } from '../../stores/settings/settings.store';

@Component({
  selector: 'app-please-activate-analytics-popover',
  templateUrl: './please-activate-analytics-popover.component.html',
  styleUrls: ['./please-activate-analytics-popover.component.scss'],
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
export class PleaseActivateAnalyticsPopoverComponent implements OnInit {
  private readonly modalController = inject(ModalController);
  private readonly settingsStore = inject(SettingsStore);
  private readonly platform = inject(Platform);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiBeanStorage = inject(UIBeanStorage);
  private readonly uiBrewStorage = inject(UIBrewStorage);
  private readonly uiAlert = inject(UIAlert);
  private readonly destroyRef = inject(DestroyRef);

  public static POPOVER_ID: string = 'please-activate-analytics-popover';

  /** Seconds before declining is possible. */
  public readonly delayCounter = signal(10);
  public readonly finishButtonDisabled = computed(
    () => this.delayCounter() > 0,
  );
  public readonly brewsCount: number;
  public readonly beansCount: number;
  constructor() {
    this.beansCount = this.uiBeanStorage.getAllEntries().length;
    this.brewsCount = this.uiBrewStorage.getRawEntries().length;
  }

  public ngOnInit() {
    // Hardware back must not skip the question.
    const hardwareBack = this.platform.backButton.subscribeWithPriority(
      9999,
      () => undefined,
    );
    const countdown = setInterval(() => {
      this.delayCounter.update((seconds) => seconds - 1);
      if (!this.finishButtonDisabled()) {
        clearInterval(countdown);
      }
    }, 1000);
    this.destroyRef.onDestroy(() => {
      hardwareBack.unsubscribe();
      clearInterval(countdown);
    });
  }

  public async dontActivateAnalytics() {
    this.uiAnalytics.disableTracking();
    await this.answer(false);
  }

  /** Tracks only once the consent is stored. */
  public async understoodAnalytics() {
    if (await this.answer(true)) {
      await this.uiAnalytics.enableTracking();
    }
  }

  /**
   * The answer and when it was given are saved together. Closes also when
   * that failed: the user is told, and the question comes again.
   */
  private async answer(consent: boolean): Promise<boolean> {
    await this.uiAlert.showLoadingSpinner();
    const saved = await storedOrReported(this.uiAlert, () =>
      this.settingsStore
        .update((draft) =>
          Object.assign(draft, analyticsAnswer(consent, moment().unix())),
        )
        // Before a message on a failure, which the spinner would cover.
        .finally(() => this.uiAlert.hideLoadingSpinner()),
    );
    void this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      PleaseActivateAnalyticsPopoverComponent.POPOVER_ID,
    );
    return saved;
  }
}
