import { DestroyRef, inject, Service } from '@angular/core';

import { ToastButton, ToastController, ToastOptions } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline } from 'ionicons/icons';

import { TranslateService } from '@ngx-translate/core';

import { appTextScale, isLargeText } from '../classes/angular/text-scale';
import type { MessageHost } from '../interfaces/overlay/message-host';
import { Announcer } from './a11y/announcer.service';
import { focusWhenShown } from './a11y/focus-when-shown';
import { ScreenReaderState } from './a11y/screen-reader-state.service';

export const INFO_TOAST_DURATION_MS = 2000;

type Box = Pick<DOMRect, 'top' | 'bottom' | 'left' | 'right'>;

/**
 * How far `focus` has to move up to be clear of `toast`; 0 where they do not
 * meet.
 */
export function coveredBy(focus: Box, toast: Box): number {
  const meets =
    focus.left < toast.right &&
    focus.right > toast.left &&
    focus.top < toast.bottom &&
    focus.bottom > toast.top;
  return meets ? Math.ceil(focus.bottom - toast.top) : 0;
}

/** A further button of a message with "Undo", e.g. "Copy IDs". */
export interface ToastAction {
  readonly text: string;
  /** Shown in place of `text` once it has run. */
  readonly done: string;
  /** Said once it has run. */
  readonly said: string;
  /** Resolves whether it worked. */
  readonly run: () => Promise<boolean>;
  /** It leads on elsewhere: the toast closes and `run` is not awaited. */
  readonly closes?: true;
}

/** A message at the foot of the screen, such as one with "Undo". */
export interface FootMessage {
  /** Closes it with that screen, as there is nothing left there to take back. */
  readonly until?: DestroyRef;
  /**
   * It leaves this free, e.g. the bar of a form, else the "+" of the list shown or the tab bar.
   * What still moves at the time of the call is given by a function, asked as the message is shown.
   */
  readonly above?: HTMLElement | (() => HTMLElement | undefined);
  /** It takes the place of the message with that key that is still shown. */
  readonly key?: string;
  /**
   * Its keys are easy to see and to reach: they look like keys and are as large as any other,
   * Tab and a screen reader come to them from a dialog, too, and give the focus back from there.
   */
  readonly inReach?: boolean;
}

/**
 * An info toast stays this long while VoiceOver or TalkBack is on. The toast
 * is spoken through the app's live region, and a polite message waits until
 * the screen reader has finished what it is saying; the user then needs time
 * to swipe to the toast or its close button (WCAG 2.2.1).
 */
export const INFO_TOAST_DURATION_SCREEN_READER_MS = 7000;

/**
 * A message with "Undo" stays this long, and longer while a screen reader is
 * on: the user has to reach the button before it is gone (W12, WCAG 2.2.1).
 */
export const UNDO_TOAST_MS = 8000;
export const UNDO_TOAST_SCREEN_READER_MS = 15000;

/**
 * Live regions in the shadow root of an Ionic toast. Ionic 9 renders one, the
 * role="status" element around the message; the selector also catches others
 * a later version might add.
 */
const OWN_LIVE_REGIONS =
  '[aria-live], [role="status"], [role="alert"], [role="log"]';

/**
 * Ionic's toast announces itself: once it has appeared, it puts the message
 * into a polite live region in its shadow root. The app announces the message
 * through its own live region instead (see `Announcer`), so this one is
 * turned off; screen readers would otherwise speak every toast twice. Ionic
 * has no option for it, and `htmlAttributes` only reach the host. The message
 * and the buttons stay readable by touch and swipe. Ionic re-renders the toast
 * but only writes attributes whose rendered value changes, so the setting
 * holds until the toast is removed.
 */
function turnOffOwnLiveRegion(toast: HTMLElement): void {
  toast.shadowRoot
    ?.querySelectorAll(OWN_LIVE_REGIONS)
    .forEach((region) => region.setAttribute('aria-live', 'off'));
}

/**
 * Ionic keeps the buttons of a toast in one row that never wraps and gives
 * that row no part to style from outside, so a further button or large text
 * ran them out of the toast. Stacked (`STACKED_CLASS`, _bq-blocks.scss),
 * they stand below the message, and here they wrap into rows.
 */
const WRAPPED_BUTTONS =
  '.toast-layout-stacked .toast-button-group { flex-shrink: 0; flex-wrap: wrap; width: auto; }';

export const STACKED_CLASS = 'bq-toast-stacked';
export const IN_REACH_CLASS = 'bq-toast-in-reach';

/**
 * Buttons below the message where beside it they would squeeze it or not
 * fit: more than one besides "✕", or one with large text.
 */
export function isStacked(
  buttons: readonly ToastButton[],
  large: boolean,
): boolean {
  const actions = buttons.filter((button) => button.role !== 'cancel').length;
  return actions > 1 || (actions > 0 && large);
}

/** What is shown at the foot of the screen, beside where and for how long. */
interface ToastAtFoot {
  readonly message: string;
  readonly buttons: ToastButton[];
  readonly duration: number;
  /** What a screen reader hears instead of the message. */
  readonly said?: string;
  /** For a button that changes the toast it stands in. */
  readonly made?: (toast: HTMLIonToastElement) => void;
}

/** The options of a toast whose buttons may have to go below its message. */
function layoutOf(
  buttons: ToastButton[],
  inReach = false,
): Pick<ToastOptions, 'buttons' | 'layout' | 'cssClass'> {
  const stacked = isStacked(buttons, isLargeText(appTextScale()()));
  const looks = [
    ...(stacked ? [STACKED_CLASS] : []),
    ...(inReach ? [IN_REACH_CLASS] : []),
  ];
  return {
    buttons,
    ...(stacked && { layout: 'stacked' }),
    ...(looks.length > 0 && { cssClass: looks.join(' ') }),
  };
}

function wrapButtons(toast: HTMLElement): void {
  const style = document.createElement('style');
  style.textContent = WRAPPED_BUTTONS;
  toast.shadowRoot?.append(style);
}

/**
 * Tells whoever keeps the focus in a dialog that the keys of `toast` are in
 * use, too. As it closes, the focus goes back from there to what had it
 * before; on its way out of a dialog it passes a guard that nobody sees
 * (`OverlayStackA11yService`).
 */
function bringInReach(toast: HTMLIonToastElement): void {
  (toast as MessageHost).isInReach = true;
  let before: HTMLElement | undefined;
  const note = ({ target }: FocusEvent) => {
    if (
      target instanceof HTMLElement &&
      !target.closest('ion-toast, [aria-hidden="true"]')
    ) {
      before = target;
    }
  };
  document.addEventListener('focusout', note);
  toast.addEventListener('ionToastWillDismiss', () => {
    document.removeEventListener('focusout', note);
    if (document.activeElement === toast) {
      focusWhenShown(before);
    }
  });
}

/** Shown, and on the page shown, not one hidden below it. */
function shownOnPage(element: HTMLElement): boolean {
  return (
    element.getClientRects().length > 0 && !element.closest('.ion-page-hidden')
  );
}

/**
 * Where a message at the foot of the screen stands above: the place of the
 * "+" of the list shown, also while it is away, as it comes back as soon as
 * the list scrolls up; else the tab bar.
 */
function footAnchor(doc: Document): HTMLElement | undefined {
  return (
    [...doc.querySelectorAll<HTMLElement>('app-add-button')].find(
      shownOnPage,
    ) ?? [...doc.querySelectorAll<HTMLElement>('ion-tab-bar')].find(shownOnPage)
  );
}

/**
 * The head of the screen on top: modals come after the pages, a closed one is
 * not shown. Nor is one that is closing: Ionic takes the touches from it while
 * it slides away, and the action chosen in a card's menu sheet runs then. Below
 * that sheet's head, at the foot of the screen, the toast would be off screen.
 */
function shownHeader(doc: Document): HTMLElement | undefined {
  return [...doc.querySelectorAll<HTMLElement>('ion-header')]
    .reverse()
    .find(
      (header) =>
        header.getClientRects().length > 0 &&
        !header.closest('.ion-page-hidden') &&
        header.closest<HTMLElement>('ion-modal')?.style.pointerEvents !==
          'none',
    );
}

/**
 * Toasts are announced politely, errors included: they confirm what the user
 * has just done or report the state of a device, none of them needs an answer,
 * and whatever needs a decision is shown as an alert, which takes focus. A
 * polite message is spoken at once when the screen reader is quiet; an
 * assertive one would cut off what it is saying, for example the control the
 * user has just activated.
 */
@Service()
export class UIToast {
  private readonly translate = inject(TranslateService);
  private readonly toastController = inject(ToastController);
  private readonly announcer = inject(Announcer);
  private readonly screenReader = inject(ScreenReaderState);
  /** The toasts shown by their key, which a newer one replaces. */
  private readonly keyed = new Map<string, HTMLIonToastElement>();

  /**
   * Only the first message is announced: one announcement per second of the
   * countdown would pile up in the screen reader and lag behind. `end` closes
   * it as "Cancel" does.
   */
  public async showAutomaticSaveTimer(_seconds: number, end: AbortSignal) {
    let message = this.translate.instant('SAVING_BREW_COUNTDOWN', {
      time: _seconds.toString(),
    });

    const toast = await this.toastController.create({
      message: message,
      duration: _seconds * 1000,
      position: 'top',
      animated: false,
      cssClass: 'toast-automatic-save-timer',
      buttons: [
        {
          text: this.translate.instant('CANCEL'),
          role: 'cancel',
        },
        {
          text: this.translate.instant('SAVE_NOW'),
          role: 'save',
        },
      ],
    });
    if (end.aborted) {
      // Ended while the toast was made.
      toast.remove();
      return 'cancel';
    }
    end.addEventListener(
      'abort',
      () => void toast.dismiss(undefined, 'cancel'),
    );
    await this.present(toast, message);
    let delayCounter = _seconds;

    let delayIntv = setInterval(() => {
      delayCounter = delayCounter - 1;
      if (delayCounter <= 0) {
        toast.message = this.translate.instant('SAVING_BREW_COUNTDOWN', {
          time: delayCounter.toString(),
        });
        clearInterval(delayIntv);
        delayIntv = undefined;
      } else {
        toast.message = this.translate.instant('SAVING_BREW_COUNTDOWN', {
          time: delayCounter.toString(),
        });
      }
    }, 1000);

    const responseToast = await toast.onDidDismiss();
    if (delayIntv) {
      clearInterval(delayIntv);
    }
    return responseToast.role;
  }
  /**
   * `said` is what a screen reader hears instead of the message, when the app
   * already says it so elsewhere. With `key`, it takes the place of the toast
   * with that key still shown, so hints in a row do not pile up; with
   * `until`, it closes with that screen, which it is about.
   */
  public async showInfoToast(
    _message: string,
    translate: boolean = true,
    said?: string,
    { key, until }: { key?: string; until?: DestroyRef } = {},
  ) {
    let message = _message;
    if (translate === true) {
      message = this.translate.instant(_message);
    }
    const toast = await this.toastController.create({
      message: message,
      duration: this.infoToastDuration(),
      position: 'top',
      // Below the head, so title and close button stay free.
      positionAnchor: shownHeader(document),
      animated: false,
      buttons: [this.closeButton()],
    });
    const untie = this.tie(toast, until);
    if (untie === false) {
      return;
    }
    this.replaceBy(toast, key);
    if (untie) {
      void toast.onDidDismiss().then(untie);
    }
    void this.present(toast, said ?? message);
  }

  /**
   * With `at`, it stands where a message with a button does, e.g. as the answer
   * to one.
   */
  public async showInfoToastBottom(_message: string, at?: FootMessage) {
    const message = this.translate.instant(_message);
    const buttons = [this.closeButton()];
    const duration = this.infoToastDuration();
    if (at) {
      void this.showAtFoot({ message, buttons, duration }, at);
      return;
    }
    const toast = await this.toastController.create({
      message,
      duration,
      position: 'bottom',
      animated: false,
      buttons,
    });
    void this.present(toast, message);
  }

  /**
   * Says what was just done and offers to take it back; resolves whether
   * "Undo" was chosen. The message stays in the overlay, so it is not lost
   * when the page under it renders again.
   */
  public async showUndoToast(
    _message: string,
    params?: Record<string, string>,
    {
      said,
      also,
      ...at
    }: FootMessage & {
      /**
       * What a screen reader hears instead of the message, when it tells more
       * than the short message shows.
       */
      said?: string;
      /** Buttons before "Undo", e.g. "Copy IDs". */
      also?: readonly ToastAction[];
    } = {},
  ): Promise<boolean> {
    const message = this.translate.instant(_message, params) as string;
    const undo = this.translate.instant('TOAST_UNDO_BUTTON') as string;
    const shown: { toast?: HTMLIonToastElement } = {};
    const buttons = [
      ...(also ?? []).map((action) =>
        this.actionButton(() => shown.toast, action),
      ),
      { text: undo, role: 'undo' },
      this.closeButton(),
    ];
    const role = await this.showAtFoot(
      {
        message,
        buttons,
        duration: this.undoSeconds() * 1000,
        // Said with the button, which a screen reader user has to find in time.
        said: `${said ?? message}, ${undo}`,
        made: (toast) => (shown.toast = toast),
      },
      at,
    );
    return role === 'undo';
  }

  /** Resolves to the role it closes with; undefined where its screen has closed already. */
  private async showAtFoot(
    { message, buttons, duration, said, made }: ToastAtFoot,
    { until, above, key, inReach }: FootMessage,
  ): Promise<string | undefined> {
    const toast = await this.toastController.create({
      message,
      duration,
      position: 'bottom',
      animated: false,
      ...layoutOf(buttons, inReach),
    });
    made?.(toast);
    const untie = this.tie(toast, until);
    if (untie === false) {
      return undefined;
    }
    this.replaceBy(toast, key);
    if (inReach) {
      bringInReach(toast);
    }
    toast.positionAnchor =
      typeof above === 'function' ? above() : (above ?? footAnchor(document));
    await this.present(toast, said ?? message);
    const { role } = await toast.onDidDismiss();
    untie?.();
    return role;
  }

  /**
   * Closes the toast with the screen `until`; returns what unties them, or
   * false, with the toast removed, when the screen has closed already. Checked
   * once the toast exists: the screen may close while it is made.
   */
  private tie(
    toast: HTMLIonToastElement,
    until: DestroyRef | undefined,
  ): (() => void) | undefined | false {
    if (until?.destroyed) {
      toast.remove();
      return false;
    }
    return until?.onDestroy(() => void toast.dismiss(undefined, 'cancel'));
  }

  /**
   * Shows `toast` in the place of the one with this key that is still shown.
   */
  private replaceBy(toast: HTMLIonToastElement, key: string | undefined): void {
    if (key === undefined) {
      return;
    }
    this.closeToast(key);
    this.keyed.set(key, toast);
    void toast.onDidDismiss().then(() => {
      if (this.keyed.get(key) === toast) {
        this.keyed.delete(key);
      }
    });
  }

  /** Closes the toast with this key, as if it had timed out: what it says is over. */
  public closeToast(key: string): void {
    void this.keyed.get(key)?.dismiss(undefined, 'cancel');
  }

  /**
   * Says what failed and offers to try again; resolves whether "Try again"
   * was chosen.
   */
  public showRetryToast(_message: string): Promise<boolean> {
    return this.showActionToast(_message, 'SHOT_IMPORT.RETRY');
  }

  /**
   * Says something and offers one thing to do about it, `_action`, such as
   * "Discard" of a draft that was kept; resolves whether that was chosen.
   * Stays as long as a message with "Undo", the time to reach the button.
   */
  public async showActionToast(
    _message: string,
    _action: string,
    at: FootMessage = {},
  ): Promise<boolean> {
    const message = this.translate.instant(_message) as string;
    const action = this.translate.instant(_action) as string;
    const role = await this.showAtFoot(
      {
        message,
        buttons: [{ text: action, role: 'action' }, this.closeButton()],
        duration: this.undoSeconds() * 1000,
        said: `${message}, ${action}`,
      },
      at,
    );
    return role === 'action';
  }

  /** How long a message with "Undo" stays, which a question may tell. */
  public undoSeconds(): number {
    return (
      (this.screenReader.on() ? UNDO_TOAST_SCREEN_READER_MS : UNDO_TOAST_MS) /
      1000
    );
  }

  /** After "Undo" was carried out: the toast is gone, so this is said. */
  public announceUndone(): void {
    this.announcer.announce(
      this.translate.instant('TOAST_UNDONE_A11Y') as string,
    );
  }

  /**
   * The button of `action`: once it has run, it shows `done` in its place
   * and says `said`; the toast stays, so "Undo" can still be reached.
   */
  private actionButton(
    toast: () => HTMLIonToastElement | undefined,
    action: ToastAction,
  ): ToastButton {
    const button: ToastButton = {
      text: action.text,
      handler: async () => {
        if (action.closes) {
          void action.run();
          return true;
        }
        const shown = toast();
        if ((await action.run()) && shown) {
          shown.buttons = shown.buttons?.map((one) =>
            one === button ? { ...button, text: action.done } : one,
          );
          this.announcer.announce(action.said);
        }
        return false;
      },
    };
    return button;
  }

  /**
   * Closes with the symbol of every other "✕" (V5 4 #13); screen readers
   * say what it does, in the app language.
   */
  private closeButton(): ToastButton {
    addIcons({ closeOutline });
    return {
      side: 'end',
      icon: 'close-outline',
      role: 'cancel',
      htmlAttributes: { 'aria-label': this.translate.instant('CLOSE') },
    };
  }

  private infoToastDuration(): number {
    return this.screenReader.on()
      ? INFO_TOAST_DURATION_SCREEN_READER_MS
      : INFO_TOAST_DURATION_MS;
  }

  private present(toast: HTMLIonToastElement, message: string): Promise<void> {
    turnOffOwnLiveRegion(toast);
    wrapButtons(toast);
    const presented = toast.present();
    this.announcer.announce(message);
    if (isLargeText(appTextScale()())) {
      void presented.then(() => keepFocusClear(toast));
    }
    return presented;
  }
}

/**
 * With large text a toast grows tall: what does not fit into its height
 * scrolls within it (the message alone, when stacked), reached by Tab, and
 * the page moves the focused element up from under it, now and whenever the
 * focus moves while it is shown.
 */
function keepFocusClear(toast: HTMLIonToastElement): void {
  const clear = () => {
    const inside = [
      ...(toast.shadowRoot?.querySelectorAll<HTMLElement>(
        '.toast-content, .toast-container',
      ) ?? []),
    ].find((element) => element.scrollHeight > element.clientHeight);
    if (inside) {
      inside.tabIndex = 0;
    }
    const focused = document.activeElement;
    const box = toast.shadowRoot
      ?.querySelector('.toast-wrapper')
      ?.getBoundingClientRect();
    if (!(focused instanceof HTMLElement) || toast.contains(focused) || !box) {
      return;
    }
    const by = coveredBy(focused.getBoundingClientRect(), box);
    if (by > 0) {
      void focused.closest('ion-content')?.scrollByPoint(0, by, 0);
    }
  };
  clear();
  document.addEventListener('focusin', clear);
  void toast
    .onDidDismiss()
    .then(() => document.removeEventListener('focusin', clear));
}
