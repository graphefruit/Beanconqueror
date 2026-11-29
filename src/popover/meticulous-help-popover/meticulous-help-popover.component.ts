import {
  ChangeDetectionStrategy,
  Component,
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

import { storedOrReported } from '../../classes/storedOrReported';
import { UIAlert } from '../../services/uiAlert';
import { SettingsCommands } from '../../stores/settings/settings-commands';

@Component({
  selector: 'app-meticulous-help-popover',
  templateUrl: './meticulous-help-popover.component.html',
  styleUrls: ['./meticulous-help-popover.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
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
export class MeticulousHelpPopoverComponent implements OnInit {
  private readonly modalController = inject(ModalController);
  private readonly settingsCommands = inject(SettingsCommands);
  private readonly uiAlert = inject(UIAlert);
  private readonly platform = inject(Platform);

  public static POPOVER_ID: string = 'meticulous-help-popover';
  private disableHardwareBack;
  public finishButtonDisabled: boolean = true;
  public delayCounter: number = 15;

  public ngOnInit() {
    try {
      this.disableHardwareBack = this.platform.backButton.subscribeWithPriority(
        9999,
        (processNextHandler) => {
          // Don't do anything.
        },
      );

      const delayIntv = setInterval(() => {
        this.delayCounter = this.delayCounter - 1;
        if (this.delayCounter <= 0) {
          this.finishButtonDisabled = false;
          clearInterval(delayIntv);
        } else {
        }
      }, 1000);
    } catch (ex) {}
  }

  public async finish() {
    try {
      this.disableHardwareBack.unsubscribe();
    } catch (ex) {}

    // When it was not stored the help shows again next time; it closes anyway.
    await storedOrReported(this.uiAlert, () =>
      this.settingsCommands.change({ meticulous_help_was_shown: true }),
    );

    this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      MeticulousHelpPopoverComponent.POPOVER_ID,
    );
  }
}
