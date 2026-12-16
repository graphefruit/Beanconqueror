import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
} from '@angular/core';

import {
  IonButton,
  IonCheckbox,
  IonCol,
  IonContent,
  IonFooter,
  IonHeader,
  IonItem,
  IonRow,
  IonTitle,
  ModalController,
  Platform,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { SettingsEditor } from '../../app/settings/settings-editor';
import { UIAnalytics } from '../../services/uiAnalytics';

@Component({
  selector: 'app-qr-code-scanner-popover',
  templateUrl: './qr-code-scanner-popover.component.html',
  styleUrls: ['./qr-code-scanner-popover.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IonHeader,
    IonTitle,
    IonContent,
    IonFooter,
    IonItem,
    IonCheckbox,
    IonRow,
    IonCol,
    IonButton,
  ],
})
export class QrCodeScannerPopoverComponent {
  private readonly modalController = inject(ModalController);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly editor = new SettingsEditor();
  private readonly platform = inject(Platform);

  public static POPOVER_ID: string = 'qr-code-scanner-popover';
  public readonly settings = this.editor.settings;

  // The hardware back button must not close the information unread.
  private readonly disableHardwareBack =
    this.platform.backButton.subscribeWithPriority(9999, () => undefined);

  public constructor() {
    inject(DestroyRef).onDestroy(() => this.disableHardwareBack.unsubscribe());
  }

  public dontShowAgain(dontShow: boolean): Promise<boolean> {
    return this.editor.change({ qr_scanner_information: dontShow });
  }

  public async finish(): Promise<void> {
    this.disableHardwareBack.unsubscribe();
    await this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      QrCodeScannerPopoverComponent.POPOVER_ID,
    );
  }
}
