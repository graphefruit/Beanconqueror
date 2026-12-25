import type { DestroyRef } from '@angular/core';

import type { UIToast } from '../../../../services/uiToast';

interface Message {
  readonly text: string;
  readonly button?: string;
  readonly key?: string;
  readonly close: (isTapped: boolean) => void;
}

type Messages = Pick<
  UIToast,
  'showInfoToast' | 'showActionToast' | 'showUndoToast' | 'closeToast'
>;

/**
 * The messages of the app in the place of UIToast: each stands until somebody taps its button,
 * another one takes its place, its screen closes or it times out.
 */
export class ShownMessages implements Messages {
  private shown: Message[] = [];

  /** Those that stand there, "text · button". */
  public get texts(): string[] {
    return this.shown.map(({ text, button }) =>
      button ? `${text} · ${button}` : text,
    );
  }

  public tap(button: string): Promise<void> {
    const message = this.shown.find((one) => one.button === button);
    if (!message) {
      throw new Error(
        `There is no "${button}", only ${this.texts.join('; ') || 'nothing'}`,
      );
    }
    message.close(true);
    return this.heard();
  }

  public timeOut(): Promise<void> {
    this.shown.forEach(({ close }) => close(false));
    return this.heard();
  }

  public showInfoToast(
    ...[text, , , { key } = {}]: Parameters<UIToast['showInfoToast']>
  ): Promise<void> {
    void this.show(text, undefined, key);
    return Promise.resolve();
  }

  public showActionToast(
    text: string,
    button: string,
    { key }: { key?: string } = {},
  ): Promise<boolean> {
    return this.show(text, button, key);
  }

  public showUndoToast(
    ...[text, , { key, until } = {}]: Parameters<UIToast['showUndoToast']>
  ): Promise<boolean> {
    return this.show(text, 'TOAST_UNDO_BUTTON', key, until);
  }

  public closeToast(key: string): void {
    this.shown
      .filter((message) => message.key === key)
      .forEach(({ close }) => close(false));
  }

  private show(
    text: string,
    button?: string,
    key?: string,
    until?: DestroyRef,
  ): Promise<boolean> {
    if (key) {
      this.closeToast(key);
    }
    return new Promise((resolve) => {
      const message: Message = {
        text,
        button,
        key,
        close: (isTapped) => {
          this.shown = this.shown.filter((one) => one !== message);
          resolve(isTapped);
        },
      };
      this.shown.push(message);
      until?.onDestroy(() => message.close(false));
    });
  }

  /** Until whoever has shown a message has done what follows from its end. */
  private heard(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve));
  }
}
