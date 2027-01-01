import type { FootMessage, UIToast } from '../../../../services/uiToast';

interface Message extends Pick<FootMessage, 'above' | 'key'> {
  readonly text: string;
  readonly button?: string;
  readonly close: (isTapped: boolean) => void;
}

type Messages = Pick<
  UIToast,
  | 'showInfoToast'
  | 'showNoteToast'
  | 'showActionToast'
  | 'showUndoToast'
  | 'closeToast'
  | 'closeHint'
  | 'announceUndone'
>;

/** The key of those without a button: only the last one of them stands there. */
const HINT = 'hint';

/**
 * The messages of the app in the place of UIToast: each stands at the foot of the screen until
 * somebody taps its button, another one takes its place, its screen closes or it times out.
 */
export class ShownMessages implements Messages {
  private shown: Message[] = [];
  /** How often a screen reader was told that something is back. */
  public undone = 0;

  /** Those that stand there, "text · button". */
  public get texts(): string[] {
    return this.shown.map(({ text, button }) =>
      button ? `${text} · ${button}` : text,
    );
  }

  /** What each of them leaves free; undefined for the "+" of the list. */
  public get above(): (HTMLElement | undefined)[] {
    return this.shown.map(({ above }) =>
      typeof above === 'function' ? above() : above,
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
    ...[text, , , at]: Parameters<UIToast['showInfoToast']>
  ): Promise<void> {
    void this.show(text, undefined, { key: HINT, ...at });
    return Promise.resolve();
  }

  public showNoteToast(
    ...[text, , at]: Parameters<UIToast['showNoteToast']>
  ): Promise<void> {
    void this.show(text, undefined, { key: HINT, ...at });
    return Promise.resolve();
  }

  public showActionToast(
    text: string,
    button: string,
    at?: FootMessage,
  ): Promise<boolean> {
    return this.show(text, button, at);
  }

  public showUndoToast(
    ...[text, , at]: Parameters<UIToast['showUndoToast']>
  ): Promise<boolean> {
    return this.show(text, 'TOAST_UNDO_BUTTON', at);
  }

  public announceUndone(): void {
    this.undone++;
  }

  public closeToast(key: string): void {
    this.shown
      .filter((message) => message.key === key)
      .forEach(({ close }) => close(false));
  }

  public closeHint(): void {
    this.closeToast(HINT);
  }

  private show(
    text: string,
    button: string | undefined,
    { until, ...at }: FootMessage = {},
  ): Promise<boolean> {
    if (at.key) {
      this.closeToast(at.key);
    }
    return new Promise((resolve) => {
      const message: Message = {
        ...at,
        text,
        button,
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
