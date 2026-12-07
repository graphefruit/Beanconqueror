import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';

import {
  IonButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonInput,
  IonTitle,
  IonToolbar,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline, copyOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { Announcer } from '../../../services/a11y/announcer.service';
import { UILog } from '../../../services/uiLog';
import { typedCodeLink } from '../../../stores/beans/bean-scan-rules';
import { SCAN_PLUGINS } from './scan-plugins';

/** The role the sheet closes with when a link was loaded. */
const LOADED = 'loaded';

/**
 * "Enter code" over the camera of "Scan pack" (K12): a field "Code or link",
 * "Paste" and "Load". It closes with the link of the code; an error stays in
 * the sheet, below the field and spoken at once.
 */
@Component({
  selector: 'app-bean-scan-code-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonButton,
    IonIcon,
    IonTitle,
    IonContent,
    IonInput,
    IonFooter,
  ],
  styleUrl: './bean-scan-code-sheet.component.scss',
  template: `
    <ion-header>
      <ion-toolbar class="bq-head bq-head--sheet">
        <ion-buttons slot="start">
          <ion-button
            [attr.aria-label]="'CLOSE' | translate"
            (click)="close(undefined)"
          >
            <ion-icon
              slot="icon-only"
              name="close-outline"
              aria-hidden="true"
            />
          </ion-button>
        </ion-buttons>
        <ion-title>
          <span role="heading" aria-level="1">{{
            'SCAN_ENTER_CODE' | translate
          }}</span>
        </ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      <div class="bq-field-group">
        <span class="bq-field-label" id="bean-scan-code-label">{{
          'SCAN_CODE_FIELD' | translate
        }}</span>
        <ion-input
          class="bq-field"
          aria-labelledby="bean-scan-code-label"
          [attr.aria-describedby]="describedBy()"
          [attr.aria-invalid]="error() ? 'true' : null"
          [value]="text()"
          (ionInput)="type($event.detail.value)"
          (keyup.enter)="load()"
          autocapitalize="none"
          autocomplete="off"
          spellcheck="false"
          enterkeyhint="go"
        />
      </div>
      <p class="hint" id="bean-scan-code-hint">
        {{ 'SCAN_CODE_HINT' | translate }}
      </p>
      @if (error(); as key) {
        <p class="error" id="bean-scan-code-error">{{ key | translate }}</p>
      }
    </ion-content>
    <ion-footer>
      <div class="bq-btnline">
        <ion-button class="bq-secondary" fill="outline" (click)="paste()">
          <ion-icon slot="start" name="copy-outline" aria-hidden="true" />
          {{ 'SCAN_CODE_PASTE' | translate }}
        </ion-button>
        <ion-button class="bq-primary" color="accent" (click)="load()">
          {{ 'SCAN_CODE_LOAD' | translate }}
        </ion-button>
      </div>
    </ion-footer>
  `,
})
export class BeanScanCodeSheetComponent {
  private readonly plugins = inject(SCAN_PLUGINS);
  private readonly announcer = inject(Announcer);
  private readonly translate = inject(TranslateService);
  private readonly modalController = inject(ModalController);
  private readonly uiLog = inject(UILog);

  public static readonly COMPONENT_ID = 'bean-scan-code-sheet';

  protected readonly text = signal('');
  /** Translation key of the error below the field. */
  protected readonly error = signal<string | undefined>(undefined);
  protected readonly describedBy = computed(() =>
    this.error()
      ? 'bean-scan-code-hint bean-scan-code-error'
      : 'bean-scan-code-hint',
  );

  public constructor() {
    addIcons({ closeOutline, copyOutline });
  }

  /** Opens the sheet, a dialog on a tablet; resolves the link of the code, or nothing. */
  public static async ask(
    modalController: ModalController,
    translate: TranslateService,
    tablet: boolean,
  ): Promise<string | undefined> {
    const modal = await modalController.create({
      component: BeanScanCodeSheetComponent,
      id: BeanScanCodeSheetComponent.COMPONENT_ID,
      cssClass: 'bq-sheet',
      ...(tablet ? {} : { breakpoints: [0, 1], initialBreakpoint: 1 }),
      htmlAttributes: {
        'aria-label': translate.instant('SCAN_ENTER_CODE') as string,
      },
    });
    await modal.present();
    await modal.querySelector('ion-input')?.setFocus();
    const { data, role } = await modal.onWillDismiss<string>();
    return role === LOADED ? data : undefined;
  }

  protected type(value: string | null | undefined): void {
    this.text.set(value ?? '');
    this.error.set(undefined);
  }

  protected async paste(): Promise<void> {
    try {
      const { value } = await this.plugins.clipboard.read();
      if (value.trim() !== '') {
        this.type(value.trim());
        return;
      }
    } catch (error) {
      this.uiLog.warn('Clipboard could not be read', error);
    }
    this.fail('SCAN_CODE_PASTE_EMPTY');
  }

  protected load(): void {
    const result = typedCodeLink(this.text());
    if ('error' in result) {
      this.fail(result.error);
      return;
    }
    void this.close(result.link);
  }

  protected async close(link: string | undefined): Promise<void> {
    await this.modalController.dismiss(
      link,
      link === undefined ? 'cancel' : LOADED,
      BeanScanCodeSheetComponent.COMPONENT_ID,
    );
  }

  private fail(key: string): void {
    this.error.set(key);
    this.announcer.announce(this.translate.instant(key) as string, 'assertive');
  }
}
