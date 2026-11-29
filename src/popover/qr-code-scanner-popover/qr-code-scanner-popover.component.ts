import {
  ChangeDetectionStrategy,
  Component,
  inject,
  OnInit,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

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
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    FormsModule,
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
export class QrCodeScannerPopoverComponent implements OnInit {
  private readonly modalController = inject(ModalController);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly editor = new SettingsEditor();
  private readonly platform = inject(Platform);

  public static POPOVER_ID: string = 'qr-code-scanner-popover';
  public readonly settings = this.editor.settings;

  private disableHardwareBack;

  public ngOnInit() {
    try {
      this.disableHardwareBack = this.platform.backButton.subscribeWithPriority(
        9999,
        (processNextHandler) => {
          // Don't do anything.
        },
      );
    } catch (ex) {}
  }

  public dontShowAgain(dontShow: boolean): Promise<boolean> {
    return this.editor.change({ qr_scanner_information: dontShow });
  }

  public async finish() {
    try {
      this.disableHardwareBack.unsubscribe();
    } catch (ex) {}

    this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      QrCodeScannerPopoverComponent.POPOVER_ID,
    );
  }
}
