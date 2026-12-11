import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
} from '@angular/core';

import {
  IonButton,
  IonButtons,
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

import { UILog } from '../../../services/uiLog';
import { typedCodeLink } from '../../../stores/beans/bean-scan-rules';
import { SCAN_PLUGINS } from './scan-plugins';

/** The role the sheet closes with when a link was loaded. */
const LOADED = 'loaded';

/**
 * "Enter code" over the camera of "Scan pack" (K12): a field "Code or link"
 * with a hint below, "Paste" and "Load". It closes with the link of the code;
 * an error stays in the sheet below the hint, marks the field invalid,
 * describes it and is said at once (role alert).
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
    <!-- No ion-content: Ionic would pad it by a guessed keyboard height when
      the field takes focus, and the sheet, as high as its content, would grow
      by that much. The web view makes room for the keyboard itself. -->
    <div class="body">
      <div class="bq-field-group">
        <span class="bq-field-label" id="bean-scan-code-label">{{
          'SCAN_CODE_FIELD' | translate
        }}</span>
        <!-- The invalid classes give the field aria-invalid. A frame after
          each blur, Ionic sets its ion- classes anew from its ng- classes; the
          tap on Load is such a blur. Ionic reads the aria attributes once, so
          both lines below are always there. -->
        <ion-input
          class="bq-field"
          [class.ion-invalid]="error() !== undefined"
          [class.ion-touched]="error() !== undefined"
          [class.ng-invalid]="error() !== undefined"
          [class.ng-touched]="error() !== undefined"
          aria-labelledby="bean-scan-code-label"
          aria-describedby="bean-scan-code-hint bean-scan-code-error"
          [value]="text()"
          (ionInput)="type($event.detail.value)"
          (keyup.enter)="load()"
          autocapitalize="none"
          autocomplete="off"
          spellcheck="false"
          enterkeyhint="go"
        />
        <p class="hint" id="bean-scan-code-hint">
          {{ 'SCAN_CODE_HINT' | translate }}
        </p>
        <!-- Always there, so the alert is said when its text comes. -->
        <p class="error" id="bean-scan-code-error" role="alert">
          @if (error(); as key) {
            {{ key | translate }}
          }
        </p>
      </div>
    </div>
    <ion-footer>
      <div class="bq-btnline">
        <ion-button class="bq-secondary paste" fill="outline" (click)="paste()">
          <ion-icon slot="start" name="copy-outline" aria-hidden="true" />
          {{ 'SCAN_CODE_PASTE' | translate }}
        </ion-button>
        <ion-button class="bq-primary load" color="accent" (click)="load()">
          {{ 'SCAN_CODE_LOAD' | translate }}
        </ion-button>
      </div>
    </ion-footer>
  `,
})
export class BeanScanCodeSheetComponent {
  private readonly plugins = inject(SCAN_PLUGINS);
  private readonly modalController = inject(ModalController);
  private readonly uiLog = inject(UILog);

  public static readonly COMPONENT_ID = 'bean-scan-code-sheet';

  protected readonly text = signal('');
  /** Translation key of the error below the field. */
  protected readonly error = signal<string | undefined>(undefined);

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
    // Ionic gives focus back once the sheet is gone; the page moves it only after that.
    const { data, role } = await modal.onDidDismiss<string>();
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
  }
}
