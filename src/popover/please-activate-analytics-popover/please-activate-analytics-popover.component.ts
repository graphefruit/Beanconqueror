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

import { Settings } from '../../classes/settings/settings';
import { UIAlert } from '../../services/uiAlert';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIBeanStorage } from '../../services/uiBeanStorage';
import { UIBrewStorage } from '../../services/uiBrewStorage';
import { UISettingsStorage } from '../../services/uiSettingsStorage';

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
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly platform = inject(Platform);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiBeanStorage = inject(UIBeanStorage);
  private readonly uiBrewStorage = inject(UIBrewStorage);
  private readonly uiAlert = inject(UIAlert);
  private readonly destroyRef = inject(DestroyRef);

  public static POPOVER_ID: string = 'please-activate-analytics-popover';
  private readonly settings: Settings;

  /** Seconds before declining is possible. */
  public readonly delayCounter = signal(10);
  public readonly finishButtonDisabled = computed(
    () => this.delayCounter() > 0,
  );
  public readonly brewsCount: number;
  public readonly beansCount: number;
  constructor() {
    this.settings = this.uiSettingsStorage.getSettings();
    this.beansCount = this.uiBeanStorage.getAllEntries().length;
    this.brewsCount = this.uiBrewStorage.getAllEntries().length;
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
    await this.uiAlert.showLoadingSpinner();
    this.settings.matomo_analytics = false;
    this.uiAnalytics.disableTracking();
    await this.uiSettingsStorage.saveSettings(this.settings);
    this.uiAlert.hideLoadingSpinner();
    this.finish();
  }

  public async understoodAnalytics() {
    await this.uiAlert.showLoadingSpinner();
    await this.uiAnalytics.enableTracking();
    /**Enable link tracking will generate a new tracking id, thats why we need to get the settings here again and set the matomo analtics to true**/
    const tmpSettings = this.uiSettingsStorage.getSettings();
    tmpSettings.matomo_analytics = true;
    await this.uiSettingsStorage.saveSettings(tmpSettings);
    this.uiAlert.hideLoadingSpinner();
    this.finish();
  }

  public async finish() {
    this.settings.matomo_analytics_last_question = moment().unix();
    await this.uiSettingsStorage.saveSettings(this.settings);

    this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      PleaseActivateAnalyticsPopoverComponent.POPOVER_ID,
    );
  }
}
