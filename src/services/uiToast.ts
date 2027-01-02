import { DestroyRef, inject, Service } from '@angular/core';

import { ToastButton, ToastController, ToastOptions } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  arrowUndoOutline,
  checkmarkCircleOutline,
  closeOutline,
  informationCircleOutline,
  warningOutline,
} from 'ionicons/icons';

import { TranslateService } from '@ngx-translate/core';

import { appTextScale, isLargeText } from '../classes/angular/text-scale';
import { largeText } from '../components/ui/cell-grid/cell-grid-layout';
import type { MessageHost } from '../interfaces/overlay/message-host';
import { Announcer } from './a11y/announcer.service';
import { focusWhenShown, isKeptInPlace } from './a11y/focus-when-shown';
import type { AnnouncementPoliteness } from './a11y/live-region';
import { ScreenReaderState } from './a11y/screen-reader-state.service';
import { keepAtFoot } from './toast-place';

export const INFO_TOAST_DURATION_MS = 4000;
/** A long message stays longer: this much for each of its letters. */
export const MS_PER_LETTER = 90;
/** With two keys to choose from. */
export const TWO_KEYS_TOAST_MS = 20000;
/** Only one of those that say something and go: a newer message of any kind takes its place. */
const INFO_KEY = 'info';
/** Once its time is over while somebody is on it: how long after they left it goes. */
const AFTER_USE_MS = 1500;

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

/** A message is always at the foot of the screen; this says more about where and for how long. */
export interface FootMessage {
  /** Closes it with that screen, as there is nothing left there to take back. */
  readonly until?: DestroyRef;
  /**
   * It leaves this free, too, e.g. the bar of a form. What still moves at the time of the call is
   * given by a function, asked as the message is shown.
   */
  readonly above?: HTMLElement | (() => HTMLElement | undefined);
  /** It takes the place of the message with that key that is still shown. */
  readonly key?: string;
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
 * What Ionic gives no part to style from outside: the place of the toast, which
 * `keepAtFoot` measures, and the row of its buttons, which never wraps.
 */
const OWN_LAYOUT = `
  .toast-wrapper.toast-bottom {
    bottom: var(--bq-toast-bottom, 0) !important;
    opacity: 1 !important;
    transform: none !important;
  }
  .toast-wrapper .toast-button-group.toast-button-group-end {
    margin: 0;
    gap: 8px;
  }
  .toast-button-inner { justify-content: center; gap: 6px; }
  .toast-button-icon { flex: none; font-size: 1.25rem; }
  .toast-layout-stacked .toast-button-group {
    flex: none;
    flex-wrap: wrap;
    width: auto;
  }
  :host(.bq-toast-large) .toast-layout-stacked .toast-button {
    flex: 1 1 100%;
  }
`;

export const STACKED_CLASS = 'bq-toast-stacked';
export const ERROR_CLASS = 'bq-toast-error';
export const LARGE_CLASS = 'bq-toast-large';
/** It has keys that do something about it. */
export const KEYS_CLASS = 'bq-toast-keys';

/** Buttons below the message where beside it they would squeeze it: two, or one at large text. */
export function isStacked(
  buttons: readonly ToastButton[],
  large: boolean,
): boolean {
  const actions = buttons.filter((button) => button.role !== 'cancel').length;
  return actions > 1 || (actions > 0 && large);
}

/** What is shown at the foot of the screen, beside where. */
interface ToastAtFoot {
  readonly message: string;
  /** The sign before it; none where a key leads. */
  readonly icon?: string;
  readonly header?: string;
  readonly buttons?: ToastButton[];
  /** Without it the toast stays until somebody closes it. */
  readonly duration?: number;
  /** What a screen reader hears instead of the message. */
  readonly said?: string;
  readonly isError?: boolean;
  /** For a button that changes the toast it stands in. */
  readonly made?: (toast: HTMLIonToastElement) => void;
}

/** The options of a toast whose buttons may have to go below its message. */
function layoutOf(
  buttons: ToastButton[],
  isError: boolean,
): Pick<ToastOptions, 'layout' | 'cssClass'> {
  const large = largeText(window.innerWidth, 16 * appTextScale()());
  const stacked = isStacked(buttons, large);
  const looks = [
    ...(large ? [LARGE_CLASS] : []),
    ...(stacked ? [STACKED_CLASS] : []),
    ...(isError ? [ERROR_CLASS] : []),
    ...(buttons.some(({ role }) => role !== 'cancel') ? [KEYS_CLASS] : []),
  ];
  return {
    ...(stacked && { layout: 'stacked' }),
    ...(looks.length > 0 && { cssClass: looks.join(' ') }),
  };
}

/** The time a message is shown for. */
interface ShownTime {
  /** It shows, or shows again. */
  run(): void;
  /** Another one lies over it. */
  stop(): void;
}

/**
 * Closes `toast` once it was shown for `duration`, without one never; not from
 * under a finger, the mouse or the focus, but a moment after they have left it.
 * It may appear under a mouse that rests: that counts once it moves.
 */
function shownFor(
  toast: HTMLIonToastElement,
  duration: number | undefined,
): ShownTime {
  let isOn = false;
  let rests = '';
  let left = duration;
  let since = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const place = ({ clientX, clientY }: PointerEvent) => `${clientX} ${clientY}`;
  const close = () => {
    timer = undefined;
    if (isOn || document.activeElement === toast) {
      left = AFTER_USE_MS;
      run();
      return;
    }
    left = undefined;
    void toast.dismiss(undefined, 'timeout');
  };
  const run = () => {
    if (left !== undefined && timer === undefined) {
      since = Date.now();
      timer = setTimeout(close, left);
    }
  };
  const stop = () => {
    if (left !== undefined && timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
      left = Math.max(0, left - (Date.now() - since));
    }
  };
  toast.addEventListener('pointerenter', (event) => (rests = place(event)));
  toast.addEventListener('pointermove', (event) => {
    isOn ||= place(event) !== rests;
  });
  toast.addEventListener('pointerdown', () => (isOn = true));
  toast.addEventListener('pointerleave', () => (isOn = false));
  void toast.onDidDismiss().then(() => {
    stop();
    left = undefined;
  });
  return { run, stop };
}

function addOwnLayout(toast: HTMLElement): void {
  const style = document.createElement('style');
  style.textContent = OWN_LAYOUT;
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

/**
 * The short messages of the app, all at the foot of the screen in one form.
 * What was done has a tick and goes by itself; what can be taken back has a key
 * for it and more time; what went wrong stays until somebody closes it.
 *
 * They are announced politely: they confirm what the user has just done or
 * report the state of a device. A polite message is spoken at once when the
 * screen reader is quiet; an assertive one would cut off what it is saying, for
 * example the control the user has just activated. Only an error does that.
 * Whatever needs a decision is shown as an alert, which takes the focus.
 */
@Service()
export class UIToast {
  private readonly translate = inject(TranslateService);
  private readonly toastController = inject(ToastController);
  private readonly announcer = inject(Announcer);
  private readonly screenReader = inject(ScreenReaderState);
  /** The toasts shown by their key, which a newer one replaces. */
  private readonly keyed = new Map<string, HTMLIonToastElement>();
  /** Those at the foot, from the oldest; only the last one shows (_bq-blocks.scss). */
  private readonly atFoot: ShownTime[] = [];

  public constructor() {
    addIcons({
      arrowUndoOutline,
      checkmarkCircleOutline,
      closeOutline,
      informationCircleOutline,
      warningOutline,
    });
  }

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
    at: FootMessage = {},
  ) {
    const message = this.textOf(_message, translate);
    this.tell('checkmark-circle-outline', message, said, at);
  }

  /** Tells of something that was not done or only is so, e.g. "already open": no tick. */
  public async showNoteToast(
    _message: string,
    translate: boolean = true,
    at: FootMessage = {},
  ) {
    const message = this.textOf(_message, translate);
    this.tell('information-circle-outline', message, undefined, at);
  }

  /** It goes by itself. */
  private tell(
    icon: string,
    message: string,
    said: string | undefined,
    at: FootMessage,
  ): void {
    const duration = this.infoToastDuration();
    void this.showAtFoot(
      { message, icon, duration, said },
      { key: INFO_KEY, ...at },
    );
  }

  /** Says what went wrong; it stays until it is closed. */
  public async showErrorToast(
    _message: string,
    translate: boolean = true,
    at: FootMessage = {},
  ) {
    const message = this.textOf(_message, translate);
    const header = this.textOf('TOAST_ERROR');
    void this.showAtFoot(
      {
        message,
        header,
        icon: 'warning-outline',
        buttons: [this.closeButton()],
        said: `${header}: ${message}`,
        isError: true,
      },
      // The same said again takes the place of the one still there.
      { key: message, ...at },
    );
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
      { text: undo, role: 'undo', icon: 'arrow-undo-outline' },
    ];
    const role = await this.showAtFoot(
      {
        message,
        buttons,
        duration: this.keysDuration(buttons.length),
        // Said with the keys, which a screen reader user has to find in time.
        said: this.saidWith(
          said ?? message,
          ...buttons.map(({ text }) => text),
        ),
        made: (toast) => (shown.toast = toast),
      },
      at,
    );
    return role === 'undo';
  }

  /** Resolves to the role it closes with; undefined where its screen has closed already. */
  private async showAtFoot(
    {
      message,
      icon,
      header,
      buttons = [],
      duration,
      said,
      isError = false,
      made,
    }: ToastAtFoot,
    { until, above, key }: FootMessage,
  ): Promise<string | undefined> {
    const toast = await this.toastController.create({
      message,
      icon,
      header,
      buttons,
      // It closes itself (`shownFor`), as Ionic does not wait for a finger on it.
      duration: 0,
      position: 'bottom',
      animated: false,
      ...layoutOf(buttons, isError),
    });
    made?.(toast);
    const untie = this.tie(toast, until);
    if (untie === false) {
      return undefined;
    }
    this.closeToast(INFO_KEY);
    this.replaceBy(toast, key);
    if (buttons.length > 0) {
      bringInReach(toast);
    }
    const time = shownFor(
      toast,
      duration && Math.max(duration, message.length * MS_PER_LETTER),
    );
    this.atFoot.at(-1)?.stop();
    this.atFoot.push(time);
    time.run();
    const leave = keepAtFoot(
      toast,
      typeof above === 'function' ? above() : above,
    );
    await this.present(
      toast,
      said ?? message,
      isError ? 'assertive' : 'polite',
    );
    const { role } = await toast.onDidDismiss();
    this.atFoot.splice(this.atFoot.indexOf(time), 1);
    this.atFoot.at(-1)?.run();
    leave();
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

  /** Closes what goes by itself and has no button, where it would lie over something to be read. */
  public closeHint(): void {
    this.closeToast(INFO_KEY);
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
    { icon, ...at }: FootMessage & { readonly icon?: string } = {},
  ): Promise<boolean> {
    const message = this.translate.instant(_message) as string;
    const action = this.translate.instant(_action) as string;
    const role = await this.showAtFoot(
      {
        message,
        icon,
        buttons: [{ text: action, role: 'action' }],
        duration: this.keysDuration(1),
        said: this.saidWith(message, action),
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

  private keysDuration(keys: number): number {
    return Math.max(
      this.undoSeconds() * 1000,
      keys > 1 ? TWO_KEYS_TOAST_MS : 0,
    );
  }

  /** The message, and what can be done about it: "…. Show and Undo available". */
  private saidWith(message: string, ...keys: string[]): string {
    return keys.length > 1
      ? (this.translate.instant('TOAST_WITH_TWO_KEYS_SCREEN_READER', {
          message,
          firstKeyName: keys[0],
          secondKeyName: keys[1],
        }) as string)
      : (this.translate.instant('TOAST_WITH_ONE_KEY_SCREEN_READER', {
          message,
          keyName: keys[0],
        }) as string);
  }

  private textOf(message: string, translate = true): string {
    return translate ? (this.translate.instant(message) as string) : message;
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

  private present(
    toast: HTMLIonToastElement,
    message: string,
    politeness: AnnouncementPoliteness = 'polite',
  ): Promise<void> {
    turnOffOwnLiveRegion(toast);
    addOwnLayout(toast);
    const presented = toast.present();
    this.announcer.announce(message, politeness);
    if (isLargeText(appTextScale()())) {
      // Asked now: once the toast has slid in, the change has long settled.
      const stays = isKeptInPlace(document.activeElement);
      void presented.then(() => keepFocusClear(toast, stays));
    }
    return presented;
  }
}

/**
 * With large text a toast grows tall: what does not fit into its height
 * scrolls within it (the message alone, when stacked), reached by Tab, and
 * the page moves the focused element up from under it, now and whenever the
 * focus moves while it is shown. Only what was just tapped `stays` under the
 * finger.
 */
function keepFocusClear(toast: HTMLIonToastElement, stays: boolean): void {
  const clear = (moves: boolean) => {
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
    if (
      !moves ||
      !(focused instanceof HTMLElement) ||
      toast.contains(focused) ||
      !box
    ) {
      return;
    }
    const by = coveredBy(focused.getBoundingClientRect(), box);
    if (by > 0) {
      void focused.closest('ion-content')?.scrollByPoint(0, by, 0);
    }
  };
  clear(!stays);
  const focusMoved = () => clear(true);
  document.addEventListener('focusin', focusMoved);
  void toast
    .onDidDismiss()
    .then(() => document.removeEventListener('focusin', focusMoved));
}
