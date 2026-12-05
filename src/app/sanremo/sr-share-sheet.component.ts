import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';

import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import QRCode from 'qrcode';

import { ShareService } from '../../services/shareService/share-service.service';
import { UIHelper } from '../../services/uiHelper';
import { UILog } from '../../services/uiLog';
import { UIToast } from '../../services/uiToast';
import { sanremoProfileFile } from '../../stores/sanremo/own-profile-rules';
import {
  encodeYmr1,
  sanremoProfileLink,
  SanremoRecipe,
} from '../../stores/sanremo/profile-share';
import { stagesText } from '../../stores/sanremo/profile-text-rules';
import { closeSrSheet } from './sr-sheet';
import { srText } from './sr-text';

/**
 * "Profil teilen": a QR code of the link, sharing or copying the link and
 * saving it as a file. The link holds name and stages behind "#", no device
 * or account data; nothing of it is tracked.
 */
@Component({
  selector: 'app-sr-share-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    IonButton,
    IonButtons,
    IonContent,
    IonHeader,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
    IonToolbar,
  ],
  styleUrl: './sr-sheet.scss',
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar class="sr-sheet-head">
        <ion-buttons slot="start">
          <ion-button
            [attr.aria-label]="'CLOSE' | translate"
            (click)="close($event.target)"
          >
            <ion-icon
              slot="icon-only"
              name="close-outline"
              aria-hidden="true"
            />
          </ion-button>
        </ion-buttons>
        <h1 class="sr-sheet-title">
          {{ 'SANREMO_PROFILE_SHARE_TITLE' | translate }}
        </h1>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="sr-body">
        <p class="sr-text">
          <b>{{ recipe().name }}</b> · {{ stages() }}
        </p>
        @if (qr(); as image) {
          <img class="qr" [src]="image" [alt]="qrSaid()" />
        }
        <ion-list class="bq-rows" inset>
          <ion-item
            button
            detail="true"
            aria-haspopup="dialog"
            data-sr-focus
            (click)="shareLink()"
          >
            <ion-label>
              <span class="sr-label">{{
                'SANREMO_PROFILE_SHARE_LINK' | translate
              }}</span>
              <span class="sr-value">{{
                'SANREMO_PROFILE_SHARE_LINK_HINT' | translate
              }}</span>
            </ion-label>
          </ion-item>
          <ion-item button detail="true" (click)="copyLink()">
            <ion-label>
              <span class="sr-label">{{
                'SANREMO_PROFILE_COPY_LINK' | translate
              }}</span>
              <span class="sr-value link">{{ shownLink }}</span>
            </ion-label>
          </ion-item>
          <ion-item
            button
            detail="true"
            aria-haspopup="dialog"
            (click)="saveFile()"
          >
            <ion-label>
              <span class="sr-label">{{
                'SANREMO_PROFILE_SAVE_FILE' | translate
              }}</span>
              <span class="sr-value">{{
                'SANREMO_PROFILE_SAVE_FILE_HINT' | translate
              }}</span>
            </ion-label>
          </ion-item>
        </ion-list>
        <p class="sr-note">{{ 'SANREMO_PROFILE_SHARE_NOTE' | translate }}</p>
      </div>
    </ion-content>
  `,
  styles: `
    .sr-text {
      margin-top: var(--bq-space-4);
    }

    /* Black on white in both modes, so every camera reads it. */
    .qr {
      display: block;
      width: 160px;
      height: 160px;
      margin: var(--bq-space-3) auto;
      border-radius: var(--bq-radius-field);
      background: var(--bq-palette-white);
      image-rendering: pixelated;
    }

    .link {
      overflow-wrap: anywhere;
    }
  `,
})
export class SrShareSheetComponent {
  private readonly translate = inject(TranslateService);
  private readonly shareService = inject(ShareService);
  private readonly uiHelper = inject(UIHelper);
  private readonly uiToast = inject(UIToast);
  private readonly uiLog = inject(UILog);

  public readonly recipe = input.required<SanremoRecipe>();

  protected readonly shownLink =
    'beanconqueror.com/app/sanremo-you-profile/#YMR1…';
  private readonly link = computed(() =>
    sanremoProfileLink(encodeYmr1(this.recipe())),
  );
  protected readonly stages = computed(() =>
    srText(this.translate, stagesText(this.recipe().profile.stages.length)),
  );
  protected readonly qrSaid = computed(
    () =>
      this.translate.instant('SANREMO_PROFILE_QR_SAID', {
        name: this.recipe().name,
      }) as string,
  );
  protected readonly qr = signal<string | undefined>(undefined);

  public constructor() {
    addIcons({ closeOutline });
    afterNextRender(() => void this.drawQr());
  }

  private async drawQr(): Promise<void> {
    try {
      this.qr.set(
        await QRCode.toDataURL(this.link(), {
          errorCorrectionLevel: 'L',
          margin: 2,
          width: 320,
        }),
      );
    } catch (error) {
      this.uiLog.error(
        'Sanremo YOU - QR code not drawn',
        error instanceof Error ? error.name : typeof error,
      );
    }
  }

  protected async shareLink(): Promise<void> {
    if (!(await this.shareService.shareLink(this.link()))) {
      await this.uiToast.showInfoToast('SANREMO_PROFILE_SHARE_FAILED');
    }
  }

  protected copyLink(): Promise<void> {
    return this.uiHelper.copyToClipboard(this.link());
  }

  protected async saveFile(): Promise<void> {
    const json = sanremoProfileFile(this.recipe());
    const bytes = new TextEncoder().encode(json);
    let binary = '';
    bytes.forEach((byte) => (binary += String.fromCharCode(byte)));
    const written = await this.shareService.shareFile(
      this.recipe()
        .name.replace(/[^\p{L}\p{N} _-]/gu, '')
        .trim() || 'Sanremo YOU',
      'data:application/json;base64,' + btoa(binary),
    );
    if (!written) {
      await this.uiToast.showInfoToast('SANREMO_PROFILE_SHARE_FAILED');
    }
  }

  protected close(from: EventTarget | null): void {
    void closeSrSheet(from);
  }
}
