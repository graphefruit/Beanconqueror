import {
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

import {
  IonContent,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  ModalController,
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  checkmarkOutline,
  chevronDownOutline,
  copyOutline,
  downloadOutline,
  warningOutline,
} from 'ionicons/icons';

import { Device } from '@capacitor/device';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import {
  ChoiceSheetComponent,
  openChosen,
  type ChoiceOption,
} from '../../../components/ui/choice-sheet/choice-sheet.component';
import { SheetEdgeComponent } from '../../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../../components/ui/sheet-head/sheet-head.component';
import BEAN_TRACKING from '../../../data/tracking/beanTracking';
import { BEAN_CODE_ACTION } from '../../../enums/beans/beanCodeAction';
import { environment } from '../../../environments/environment';
import { IBean } from '../../../interfaces/bean/iBean';
import { Announcer } from '../../../services/a11y/announcer.service';
import { revealAfterRender } from '../../../services/a11y/focus-when-shown';
import { appText } from '../../../services/i18n/app-language';
import { nfcTagLink } from '../../../services/nfcService/nfc-tag-link';
import { NFC_PORT, NfcState } from '../../../services/ports/nfc-port';
import { ShareService } from '../../../services/shareService/share-service.service';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIHelper } from '../../../services/uiHelper';
import { UILog } from '../../../services/uiLog';
import { UIToast } from '../../../services/uiToast';
import { BeanCommands } from '../../../stores/beans/bean-commands';
import {
  nfcWriteProblem,
  nfcWrittenHint,
} from '../../../stores/beans/bean-scan-rules';
import { DeepReadonly } from '../../../stores/core/read-only';

const actionLabel = (action: BEAN_CODE_ACTION) => `BEAN_CODE_ACTION.${action}`;

const ACTIONS: readonly ChoiceOption<BEAN_CODE_ACTION>[] = Object.values(
  BEAN_CODE_ACTION,
).map((value) => ({ value, label: actionLabel(value) }));

/**
 * The sheet "QR code and NFC" of a bean: what its code does when it is scanned,
 * the code itself, and the ways to take it along: as an image, on an NFC tag
 * where the device writes tags, or as a link.
 */
@Component({
  selector: 'app-bean-internal-share-code-generator',
  templateUrl: './bean-internal-share-code-generator.component.html',
  styleUrls: ['./bean-internal-share-code-generator.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    IonContent,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
    SheetEdgeComponent,
    SheetHeadComponent,
  ],
})
export class BeanInternalShareCodeGeneratorComponent {
  private readonly modalController = inject(ModalController);
  private readonly shareService = inject(ShareService);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly uiHelper = inject(UIHelper);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiLog = inject(UILog);
  private readonly uiToast = inject(UIToast);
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
  protected readonly actionKey = computed(() => actionLabel(this.action()));
  /** Empty until the bean's code is known. */
  public readonly code = signal('');
  protected readonly linkOfBean = computed(
    () => `${environment.INTERNAL_CALLER}int/bean/${this.code()}/`,
  );
  public readonly qrData = computed(() =>
    this.code() ? this.linkOfBean() + this.action() : '',
  );
  /** The shown link in the parts between which it may break. */
  protected readonly linkParts = computed(
    () => this.qrData().match(/[^/_]+[/_]*/g) ?? [],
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
  private readonly nfcRow = viewChild<unknown, ElementRef<HTMLElement>>(
    'nfcRow',
    {
      read: ElementRef,
    },
  );
  private readonly injector = inject(Injector);
  /** Ends the wait for a tag once the page closes, so no later tag gets this code. */
  private write: AbortController | undefined;

  constructor() {
    addIcons({
      checkmarkOutline,
      chevronDownOutline,
      copyOutline,
      downloadOutline,
      warningOutline,
    });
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

  /** Before the sheet comes up, which is as high as what it shows. */
  public async ionViewWillEnter(): Promise<void> {
    const uuid = this.bean().config.uuid;
    const code = await this.beanCommands.shareCode(uuid);
    if (code) {
      this.uiLog.log('Generate QR Code - ' + code);
      this.code.set(code);
    }
  }

  protected async chooseAction(): Promise<void> {
    const chosen = await openChosen<BEAN_CODE_ACTION>(
      this.modalController,
      this.tabletLayout.tablet(),
      ChoiceSheetComponent,
      {
        title: this.text('BEAN_CODE_ACTION.TITLE'),
        options: ACTIONS,
        value: this.action(),
      },
    );
    if (chosen !== undefined && chosen !== this.action()) {
      // A tag gets the action that the sheet shows, and the outcome was for the old one.
      if (this.writing()) {
        this.write?.abort();
        this.say(
          'BEAN_CODE_NFC_WRITE_ENDED_BY_OTHER_ACTION_SCREEN_READER',
          'polite',
        );
      }
      this.written.set(undefined);
      this.action.set(chosen);
    }
  }

  public async download(): Promise<void> {
    if (!(await this.shareService.shareFile('', this.imageSrc()))) {
      await this.uiToast.showErrorToast('BEAN_QR_CODE_NOT_SHARED');
    }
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
      // At large text the hint is below the edge of the sheet.
      revealAfterRender(this.injector, () => this.nfcRow()?.nativeElement);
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
    revealAfterRender(this.injector, () => this.outcome()?.nativeElement);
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
}
