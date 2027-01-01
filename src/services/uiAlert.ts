import { inject, Service } from '@angular/core';

import { AlertController, ModalController } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import { AppEvent } from '../classes/appEvent/appEvent';
import { AppEventType } from '../enums/appEvent/appEvent';
import { sentenceText, type Sentence } from '../interfaces/i18n/sentence';
import { FilesystemErrorPopoverComponent } from '../popover/filesystem-error-popover/filesystem-error-popover.component';
import {
  LoadingPopoverComponent,
  type LoadingState,
} from '../popover/loading-popover/loading-popover.component';
import { countsSentence } from '../stores/core/counts-sentence';
import { Announcer, ProgressAnnouncement } from './a11y/announcer.service';
import { describeError } from './describe-error';
import { EventQueueService } from './queueService/queue-service.service';

export type ConfirmationDialogResult = 'YES' | 'NO';

@Service()
export class UIAlert {
  private readonly alertController = inject(AlertController);
  private readonly translate = inject(TranslateService);
  private readonly modalController = inject(ModalController);
  private eventQueue = inject(EventQueueService);
  private readonly announcer = inject(Announcer);

  private static instance: UIAlert;
  public static getInstance(): UIAlert {
    if (UIAlert.instance) {
      return UIAlert.instance;
    }

    return undefined;
  }

  constructor() {
    if (UIAlert.instance === undefined) {
      UIAlert.instance = this;
    }
  }

  private existingLoadingSpinners: HTMLIonModalElement[] = [];
  /** Announces the message of the open loading spinner popup. */
  private loadingAnnouncement: ProgressAnnouncement | undefined;

  /**
   * Starts presenting a loading spinner popup.
   * Resolves when the loading spinner popup has started showing.
   *
   * Use `hideLoadingSpinner()` to hide the spinner popup again.
   */
  public async showLoadingSpinner(
    message = 'PLEASE_WAIT',
    translate = true,
  ): Promise<void> {
    await this.showLoadingMessage(message, translate, false);
  }

  /**
   * Executes the given action while showing a loading spinner. This function
   * internally handles the try-finally construct for removing the spinner
   * afterwards. If the given action returns a Promise, it will be awaited
   * before the spinner is removed.
   *
   * @param action the action to run while the spinner is shown. If it returns
   *               a Promise, it will be awaited before the spinner is removed.
   *               If it returns a value, this function's promise will resolve
   *               to that value.
   */
  public async withLoadingSpinner<T>(
    action: () => Promise<T> | T,
    message = 'PLEASE_WAIT',
    translate = true,
  ): Promise<T> {
    try {
      await this.showLoadingSpinner(message, translate);
      return await action();
    } finally {
      await this.hideLoadingSpinner();
    }
  }

  /**
   * Updates the message displayed in all active loading spinner popups.
   * Screen readers hear the new message at most every few seconds, and not
   * at all without `announce`.
   */
  public setLoadingSpinnerMessage(
    message: string,
    translate = false,
    announce = true,
  ): void {
    this.updateLoading(
      { message: translate ? this.translate.instant(message) : message },
      announce,
    );
  }

  /**
   * As `setLoadingSpinnerMessage`, with how many of `total` are done: not the
   * one on its way, which `message` can name. The bar fills with it until the
   * next message without a number.
   */
  public setLoadingProgress(
    message: Sentence,
    done: number,
    total: number,
  ): void {
    this.updateLoading({ message, done, total }, true);
  }

  /**
   * Starts presenting the popup for `total` things done one after the other.
   * `key` names `done` and `total`; `single` is the text, without a number,
   * where there is only one.
   */
  public async showLoadingCount(
    key: string,
    total: number,
    single: string,
  ): Promise<void> {
    if (total < 2) {
      await this.showLoadingSpinner(single);
      return;
    }
    await this.openLoading({
      message: this.countText(key, 0, total),
      done: 0,
      total,
    });
  }

  /** As `setLoadingProgress`, by a key that names `done` and `total`; nothing where there is only one. */
  public setLoadingCount(key: string, done: number, total: number): void {
    if (total >= 2) {
      this.setLoadingProgress(this.countText(key, done, total), done, total);
    }
  }

  private countText(key: string, done: number, total: number): Sentence {
    return countsSentence(
      (text, params) => this.translate.instant(text, params) as string,
      this.translate.getCurrentLang() ?? 'en',
      key,
      { done, total },
    );
  }

  private updateLoading(state: LoadingState, announce: boolean): void {
    if (this.existingLoadingSpinners.length === 0) {
      return;
    }
    this.eventQueue.dispatch(
      new AppEvent(AppEventType.UPDATE_LOADING_SPINNER_MESSAGE, state),
    );
    if (announce) {
      this.loadingAnnouncement?.update(sentenceText(state.message));
    }
  }

  public isLoadingSpinnerShown(): boolean {
    return this.existingLoadingSpinners?.length > 0;
  }

  /**
   * Hides all active loading spinner popups.
   * Resolves after all loading spinners have been hidden.
   */
  public async hideLoadingSpinner(): Promise<void> {
    this.loadingAnnouncement?.end();
    this.loadingAnnouncement = undefined;
    if (this.existingLoadingSpinners.length > 0) {
      for (const spinner of this.existingLoadingSpinners) {
        await spinner.dismiss();
      }
      this.existingLoadingSpinners = [];
    }
  }

  /**
   * Shows the modal dialog for a critical error during app startup.
   * Resolves after the modal was dismissed.
   */
  public async showAppShetItSelfMessage(): Promise<void> {
    const modal = await this.modalController.create({
      component: FilesystemErrorPopoverComponent,
      cssClass: 'half-bottom-modal',
      showBackdrop: true,
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  /**
   * Shows an alert dialog with the given message and an OK button.
   * Resolves after the alert modal was dismissed.
   */
  public async showMessage(
    _message: string,
    _title?: string,
    _ok?: string,
    _translate?: boolean,
  ): Promise<void> {
    let okText = this.translate.instant('OK');
    if (_translate === true) {
      _message = this.translate.instant(_message);

      if (_title) {
        _title = this.translate.instant(_title);
      }
      if (_ok) {
        _ok = this.translate.instant(_ok);
      }
    }
    if (_ok) {
      okText = _ok;
    }
    const alert = await this.alertController.create({
      header: _title,
      message: _message,
      buttons: [{ text: okText }],
    });
    await alert.present();
    await alert.onDidDismiss();
  }

  /**
   * Shows `_message`, a key, with the technical cause of the error below it,
   * set apart under "Technical details:", for users to pass on to support.
   * Without details (undefined) only the message is shown; `_title`, a key,
   * goes above it.
   * Resolves after the alert was dismissed.
   */
  public async showMessageWithDetails(
    _message: string,
    _details: unknown,
    _title?: string,
  ): Promise<void> {
    const alert = await this.alertController.create({
      ...(_title ? { header: this.translate.instant(_title) } : {}),
      message: this.translate.instant(_message),
      buttons: [{ text: this.translate.instant('OK') }],
    });
    if (_details !== undefined) {
      const cause = alert.ownerDocument.createElement('p');
      cause.textContent = describeError(_details);
      this.appendBelowMessage(alert, 'TECHNICAL_DETAILS', cause);
    }
    await alert.present();
    await alert.onDidDismiss();
  }

  /**
   * Shows `_message` under `_title`, both keys, and below it `_label`, a key,
   * with `_items` as a list, which a screen reader announces as a list with
   * the number of its items. Resolves after the alert was dismissed.
   */
  public async showMessageWithList(
    _message: string,
    _title: string,
    _label: string,
    _items: string[],
  ): Promise<void> {
    const alert = await this.alertController.create({
      header: this.translate.instant(_title),
      message: this.translate.instant(_message),
      buttons: [{ text: this.translate.instant('OK') }],
    });
    const list = alert.ownerDocument.createElement('ul');
    for (const item of _items) {
      const entry = alert.ownerDocument.createElement('li');
      entry.textContent = item;
      list.append(entry);
    }
    this.appendBelowMessage(alert, _label, list);
    await alert.present();
    await alert.onDidDismiss();
  }

  /**
   * Adds `_content` under `_label`, a key, set apart below the message of the
   * alert. Ionic shows the message as text only, so they are elements of
   * their own, after the message in reading order.
   */
  private appendBelowMessage(
    _alert: HTMLIonAlertElement,
    _label: string,
    _content: HTMLElement,
  ): void {
    const details = _alert.ownerDocument.createElement('div');
    details.className = 'alert-details';
    const label = _alert.ownerDocument.createElement('p');
    label.className = 'alert-details-label';
    label.textContent = this.translate.instant(_label);
    details.append(label, _content);
    // Without the element (a changed Ionic) the message alone is still shown.
    _alert.querySelector('.alert-message')?.append(details);
  }

  /**
   * Shows an alert modal for iOS IndexedDB failures. The modal will reload
   * the page when its button is pressed, so it never resolves.
   */
  public async showIOSIndexedDBIssues(
    _message: string,
    _title?: string,
    _translate?: boolean,
  ): Promise<void> {
    if (_translate === true) {
      _message = this.translate.instant(_message);

      if (_title) {
        _title = this.translate.instant(_title);
      }
    }

    const alert = await this.alertController.create({
      header: _title,
      message: _message,
      cssClass: 'ios-indexeddbissues',
      backdropDismiss: false,
      buttons: [
        {
          text: this.translate.instant('IOS_DATABASE_ISSUE_RELOAD_VIEW_BUTTON'),
          handler: () => {
            window.location.reload();
            return false;
          },
        },
      ],
    });
    await alert.present();
    await alert.onDidDismiss();
  }

  /**
   * `showConfirm` with a message of several translated texts, one after the
   * other.
   */
  public async showConfirmOfTexts(
    _texts: readonly { key: string; params?: Record<string, unknown> }[],
    _title: string,
  ): Promise<ConfirmationDialogResult> {
    return await this.showConfirm(
      _texts
        .map(
          (_text) => this.translate.instant(_text.key, _text.params) as string,
        )
        .join(' '),
      this.translate.instant(_title),
    );
  }

  /**
   * Shows a modal confirmation dialog with a message and 'OK' and 'Cancel'
   * buttons.
   *
   * Resolves when the modal has been dismissed and returns the choice.
   */
  public async showConfirm(
    _message: string,
    _title?: string,
    _translate?: boolean,
    _translateParams?: Record<string, unknown>,
  ): Promise<ConfirmationDialogResult> {
    return await this.showConfirmWithYesNoTranslation(
      _message,
      _title,
      undefined,
      undefined,
      _translate,
      _translateParams,
    );
  }

  /**
   * Shows a modal confirmation dialog with a message and 'Yes' and 'No'
   * buttons. The button text can be customized using the arguments; the
   * parameters are for the message and the title.
   *
   * Resolves when the modal has been dismissed and returns the choice.
   */
  public async showConfirmWithYesNoTranslation(
    _message: string,
    _title?: string,
    _yesText?: string,
    _noText?: string,
    _translate?: boolean,
    _translateParams?: Record<string, unknown>,
  ): Promise<ConfirmationDialogResult> {
    let yesText = this.translate.instant('YES');
    let noText = this.translate.instant('NO');
    if (_translate === true) {
      _message = this.translate.instant(_message, _translateParams);

      if (_title) {
        _title = this.translate.instant(_title, _translateParams);
      }
      if (_yesText) {
        yesText = this.translate.instant(_yesText);
      }
      if (_noText) {
        noText = this.translate.instant(_noText);
      }
    }

    const alert = await this.alertController.create({
      header: _title,
      subHeader: _message,
      backdropDismiss: false,
      buttons: [
        {
          text: noText,
          role: 'cancel',
        },
        {
          text: yesText,
        },
      ],
    });
    await alert.present();
    const { role } = await alert.onDidDismiss();
    if (role === 'cancel') {
      return 'NO';
    } else {
      return 'YES';
    }
  }

  /**
   * Shows an alert dialog with the given message and an OK button.
   * Resolves after the alert modal was dismissed.
   */
  public async presentCustomPopover(
    _title: string,
    _description: string,
    _okText: string,
  ): Promise<void> {
    await this.showMessage(_description, _title, _okText, true);
  }

  /**
   * Starts presenting a loading spinner popup. Optionally, the popup can be
   * configured to allow showing a dismiss button after a timeout.
   *
   * Resolves when the loading spinner popup has started showing.
   *
   * Use `hideLoadingSpinner()` to hide the spinner popup again.
   */
  public async showLoadingMessage(
    message = 'PLEASE_WAIT',
    translate = true,
    showDismissAfterSpecificTimeout = false,
  ): Promise<void> {
    await this.openLoading(
      { message: translate ? this.translate.instant(message) : message },
      {
        showDismissAfterSpecificTimeout,
        warns: message === 'PLEASE_WAIT_DO_NOT_CLOSE_APP',
      },
    );
  }

  private async openLoading(
    state: LoadingState,
    options: Record<string, unknown> = {},
  ): Promise<void> {
    if (this.existingLoadingSpinners.length > 0) {
      await this.hideLoadingSpinner();
    }
    const text = sentenceText(state.message);
    const modal = await this.createLoadingModal(text, { ...options, ...state });
    await this.presentLoadingModal(modal, text);
  }

  /**
   * The loading spinner popup is a status message (WCAG 4.1.3): its message is
   * announced through the live region, and the popup does not take focus.
   * Ionic would otherwise move focus to its dialog once it has opened, and a
   * screen reader would speak the message there a second time after the
   * announcement. With `keyboardClose: false` Ionic leaves focus on the
   * control that opened the popup and only puts it back there if it has
   * been lost to the page body by the time the popup closes.
   *
   * The dialog is named after its first message for whoever reaches it by
   * touch or swipe; Ionic moves the label from `htmlAttributes` to its
   * role="dialog" element.
   */
  private createLoadingModal(
    message: string,
    componentProps: Record<string, unknown>,
  ): Promise<HTMLIonModalElement> {
    return this.modalController.create({
      component: LoadingPopoverComponent,
      cssClass: 'loading-modal',
      animated: false,
      backdropDismiss: false,
      showBackdrop: true,
      keyboardClose: false,
      htmlAttributes: { 'aria-label': message },
      componentProps,
    });
  }

  /**
   * Announces the message, then its updates, until the popup starts to close,
   * whether through `hideLoadingSpinner()` or its own key. Closing says
   * nothing.
   */
  private async presentLoadingModal(
    modal: HTMLIonModalElement,
    message: string,
  ): Promise<void> {
    this.existingLoadingSpinners.push(modal);
    this.loadingAnnouncement?.end();
    const announcement = this.announcer.startProgress(message);
    this.loadingAnnouncement = announcement;
    void modal.onWillDismiss().then(() => {
      announcement.end();
      if (this.loadingAnnouncement === announcement) {
        this.loadingAnnouncement = undefined;
      }
    });
    await modal.present();
  }
}
