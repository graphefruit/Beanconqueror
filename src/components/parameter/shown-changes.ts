import { signal } from '@angular/core';

/**
 * The changes that a part of the page of the fields makes. A method keeps the same object
 * while it changes, so what is shown of it counts them (`count`). A change shows at once, as
 * the switch has turned by itself, and once more when it was stored: only a value that
 * changes back turns the switch back.
 */
export class ShownChanges {
  private readonly made = signal(0);
  /** Read by what is to follow every change. */
  public readonly count = this.made.asReadonly();
  /** A sheet is open, and something was changed meanwhile. */
  private sheetOpen = false;
  private untold = false;

  public constructor(private readonly tell: () => void) {}

  /** Shows what `write` is storing, and then what was stored. */
  public async show<T>(write: Promise<T>): Promise<T> {
    this.bump();
    try {
      return await write;
    } finally {
      this.bump();
    }
  }

  /** Tells of a change, once an open sheet has closed. */
  public changed(): void {
    if (this.sheetOpen) {
      this.untold = true;
    } else {
      this.tell();
    }
  }

  /**
   * Tells of what is changed in a sheet when it closes: a message with "Undo" would lie over
   * the switches that are still in use.
   */
  public async inSheet(sheet: () => Promise<void>): Promise<void> {
    this.sheetOpen = true;
    try {
      await sheet();
    } finally {
      this.sheetOpen = false;
      if (this.untold) {
        this.untold = false;
        this.tell();
      }
    }
  }

  private bump(): void {
    this.made.update((count) => count + 1);
  }
}
