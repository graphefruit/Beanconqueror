import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonButton,
  IonCard,
  IonCol,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonRow,
  IonSelect,
  IonSelectOption,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { clipboardOutline, download } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import BEAN_TRACKING from '../../../data/tracking/beanTracking';
import { SelectLabelDirective } from '../../../directive/select-label.directive';
import { BEAN_CODE_ACTION } from '../../../enums/beans/beanCodeAction';
import { environment } from '../../../environments/environment';
import { IBean } from '../../../interfaces/bean/iBean';
import { NfcService } from '../../../services/nfcService/nfc-service.service';
import { nfcTagLink } from '../../../services/nfcService/nfc-tag-link';
import { ShareService } from '../../../services/shareService/share-service.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIHelper } from '../../../services/uiHelper';
import { UILog } from '../../../services/uiLog';
import { BeanCommands } from '../../../stores/beans/bean-commands';
import { DeepReadonly } from '../../../stores/core/read-only';

@Component({
  selector: 'app-bean-internal-share-code-generator.',
  templateUrl: './bean-internal-share-code-generator.component.html',
  styleUrls: ['./bean-internal-share-code-generator.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    TranslatePipe,
    IonHeader,
    IonContent,
    IonCard,
    IonItem,
    IonSelect,
    SelectLabelDirective,
    IonSelectOption,
    IonLabel,
    IonButton,
    IonIcon,
    IonFooter,
    IonRow,
    IonCol,
  ],
})
export class BeanInternalShareCodeGeneratorComponent {
  private readonly modalController = inject(ModalController);
  private readonly shareService = inject(ShareService);
  private readonly uiHelper = inject(UIHelper);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiLog = inject(UILog);
  private readonly nfcService = inject(NfcService);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly beanCommands = inject(BeanCommands);

  public static COMPONENT_ID = 'bean-internal-share-code-generator-popover';

  /** Legacy callers hand in a `Bean`. */
  public readonly bean = input.required<DeepReadonly<IBean>>();

  public readonly action = signal<BEAN_CODE_ACTION>(
    BEAN_CODE_ACTION.START_BREW,
  );
  /** Empty until the bean's code is known. */
  public readonly code = signal('');
  public readonly qrData = computed(() =>
    this.code()
      ? `${environment.INTERNAL_CALLER}int/bean/${this.code()}/${this.action()}`
      : '',
  );
  public readonly imageSrc = signal('');

  constructor() {
    addIcons({ download, clipboardOutline });
    effect(() => {
      const data = this.qrData();
      if (!data) {
        return;
      }
      void this.drawQrCode(data);
    });
  }

  private async drawQrCode(data: string): Promise<void> {
    try {
      // Loaded on demand: the encoder is only needed here, not at app start.
      const QRCode = (await import('qrcode')).default;
      const url: string = await QRCode.toDataURL(data, {
        errorCorrectionLevel: 'L',
      });
      this.imageSrc.set(url);
    } catch (error) {
      this.uiLog.error('QR code not drawn', error);
      void this.uiAlert.showMessageWithDetails('ERROR_OCCURED', error);
    }
  }

  public async ionViewDidEnter(): Promise<void> {
    const uuid = this.bean().config.uuid;
    const code = await this.uiAlert.withLoadingSpinner(() =>
      this.beanCommands.shareCode(uuid),
    );
    if (code) {
      this.uiLog.log('Generate QR Code - ' + code);
      this.code.set(code);
    }
  }

  public download() {
    void this.shareService.shareImage(this.imageSrc());
  }

  public writeNFC() {
    this.uiAnalytics.trackEvent(
      BEAN_TRACKING.TITLE,
      BEAN_TRACKING.ACTIONS.NFC_WRITE,
    );
    void this.nfcService.writeNFCData(nfcTagLink(this.code(), this.action()));
  }

  public copyNotesToClipboard() {
    void this.uiHelper.copyToClipboard(this.qrData());
  }

  public async dismiss(): Promise<void> {
    await this.modalController.dismiss(
      undefined,
      undefined,
      BeanInternalShareCodeGeneratorComponent.COMPONENT_ID,
    );
  }

  protected readonly BEAN_CODE_ACTION = BEAN_CODE_ACTION;
}
