import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  viewChild,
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
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { checkmark, clipboardOutline, download } from 'ionicons/icons';

import { Device } from '@capacitor/device';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import BEAN_TRACKING from '../../../data/tracking/beanTracking';
import { SelectLabelDirective } from '../../../directive/select-label.directive';
import { BEAN_CODE_ACTION } from '../../../enums/beans/beanCodeAction';
import { environment } from '../../../environments/environment';
import { IBean } from '../../../interfaces/bean/iBean';
import { Announcer } from '../../../services/a11y/announcer.service';
import { appText } from '../../../services/i18n/app-language';
import { nfcTagLink } from '../../../services/nfcService/nfc-tag-link';
import { NFC_PORT, NfcState } from '../../../services/ports/nfc-port';
import { ShareService } from '../../../services/shareService/share-service.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIHelper } from '../../../services/uiHelper';
import { UILog } from '../../../services/uiLog';
import { BeanCommands } from '../../../stores/beans/bean-commands';
import {
  nfcWriteProblem,
  nfcWrittenHint,
} from '../../../stores/beans/bean-scan-rules';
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
  private readonly nfc = inject(NFC_PORT);
  private readonly platform = inject(Platform);
  private readonly announcer = inject(Announcer);
  private readonly translate = inject(TranslateService);
  private readonly text = appText();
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
  /** "Write NFC tag" shows only where the device reads tags. */
  public readonly nfcState = signal<NfcState>('none');
  public readonly writing = signal(false);
  /** What the last write ended with, as translation keys; nothing after closing the sheet. */
  public readonly written = signal<
    { readonly ok: boolean; readonly text: string } | undefined
  >(undefined);
  protected readonly android = this.platform.is('android');
  private readonly outcome = viewChild<ElementRef<HTMLElement>>('outcome');
  private readonly injector = inject(Injector);
  /** Ends the wait for a tag once the page closes, so no later tag gets this code. */
  private write: AbortController | undefined;

  constructor() {
    addIcons({ download, clipboardOutline, checkmark });
    inject(DestroyRef).onDestroy(() => this.write?.abort());
    void this.nfc.state().then((state) => this.nfcState.set(state));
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

  /** Writes the link of the code to the next tag; the outcome heads the sheet, in words. */
  public async writeNFC(): Promise<void> {
    if (this.writing()) {
      return;
    }
    this.uiAnalytics.trackEvent(
      BEAN_TRACKING.TITLE,
      BEAN_TRACKING.ACTIONS.NFC_WRITE,
    );
    this.writing.set(true);
    this.written.set(undefined);
    if (this.android) {
      this.say('NFC_WRITE_HOLD', 'polite');
    }
    const write = (this.write = new AbortController());
    const result = await this.nfc.writeUri(
      nfcTagLink(this.code(), this.action()),
      this.translate.instant('NFC_WRITE_HOLD') as string,
      write.signal,
    );
    this.writing.set(false);
    if (write.signal.aborted) {
      return;
    }
    this.uiLog.log(result.ok ? 'NFC tag written' : 'NFC tag not written');
    // Without strictNullChecks only a comparison narrows the result.
    if (result.ok === false) {
      const problem = nfcWriteProblem(result.error);
      if (problem) {
        this.show({ ok: false, text: problem });
        this.say(problem, 'assertive');
      }
      return;
    }
    const model = this.android ? '' : (await Device.getInfo()).model;
    const text = nfcWrittenHint(this.android ? 'android' : 'ios', model);
    if (write.signal.aborted) {
      return;
    }
    this.show({ ok: true, text });
    // How to use the tag is the point; it is said with the outcome.
    this.announcer.announce(
      `${this.text('NFC_WRITTEN')}. ${this.text(text)}`,
      'polite',
    );
  }

  /** At 320 pt with large text the top of the sheet is scrolled away by then. */
  private show(outcome: { readonly ok: boolean; readonly text: string }): void {
    this.written.set(outcome);
    afterNextRender(
      () => this.outcome()?.nativeElement.scrollIntoView({ block: 'nearest' }),
      { injector: this.injector },
    );
  }

  private say(key: string, politeness: 'polite' | 'assertive'): void {
    this.announcer.announce(this.text(key), politeness);
  }

  public copyNotesToClipboard() {
    void this.uiHelper.copyToClipboard(this.qrData());
  }

  public async dismiss(): Promise<void> {
    this.write?.abort();
    await this.modalController.dismiss(
      undefined,
      undefined,
      BeanInternalShareCodeGeneratorComponent.COMPONENT_ID,
    );
  }

  protected readonly BEAN_CODE_ACTION = BEAN_CODE_ACTION;
}
