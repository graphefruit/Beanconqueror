type CanDismiss = (data: unknown, role?: string) => Promise<boolean>;

const always: CanDismiss = () => Promise.resolve(true);

/** The modal around the form of a brew, as far as Ionic closes it. */
export class FormModal {
  /** How often it has closed. */
  public closed = 0;
  public readonly element = Object.assign(document.createElement('div'), {
    canDismiss: always,
    /** By the form itself. */
    dismiss: () => {
      this.close();
      return Promise.resolve(true);
    },
  });

  /** It has slid in. */
  public present(): void {
    this.element.dispatchEvent(new CustomEvent('ionModalDidPresent'));
  }

  /** Back on the phone, Escape and a tap beside a dialog are all the same to Ionic. */
  public async goBack(
    role: 'backdrop' | 'gesture' = 'backdrop',
  ): Promise<void> {
    if (await this.element.canDismiss(undefined, role)) {
      this.close();
    }
  }

  private close(): void {
    this.closed++;
    this.element.dispatchEvent(new CustomEvent('ionModalWillDismiss'));
  }
}
