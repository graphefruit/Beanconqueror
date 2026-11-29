import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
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

import { Settings } from '../../classes/settings/settings';
import { UISettingsStorage } from '../../services/uiSettingsStorage';

@Component({
  selector: 'app-meticulous-help-popover',
  templateUrl: './meticulous-help-popover.component.html',
  styleUrls: ['./meticulous-help-popover.component.scss'],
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
export class MeticulousHelpPopoverComponent {
  private readonly modalController = inject(ModalController);
  private readonly uiSettingsStorage = inject(UISettingsStorage);

  public static POPOVER_ID = 'meticulous-help-popover';
  private readonly settings: Settings = this.uiSettingsStorage.getSettings();

  /** Seconds until the help can be closed. */
  protected readonly delayCounter = signal(15);
  protected readonly finishButtonDisabled = computed(
    () => this.delayCounter() > 0,
  );

  constructor() {
    const destroyRef = inject(DestroyRef);
    try {
      // The help is read to its end, the back button does not close it.
      const hardwareBack = inject(Platform).backButton.subscribeWithPriority(
        9999,
        () => undefined,
      );
      destroyRef.onDestroy(() => hardwareBack.unsubscribe());
    } catch {
      // Without a back button there is nothing to hold back.
    }

    const delay = setInterval(() => {
      this.delayCounter.update((_seconds) => _seconds - 1);
      if (this.delayCounter() <= 0) {
        clearInterval(delay);
      }
    }, 1000);
    destroyRef.onDestroy(() => clearInterval(delay));
  }

  public async finish() {
    this.settings.meticulous_help_was_shown = true;
    await this.uiSettingsStorage.saveSettings(this.settings);

    void this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      MeticulousHelpPopoverComponent.POPOVER_ID,
    );
  }
}
