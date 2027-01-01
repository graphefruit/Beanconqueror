import { Service } from '@angular/core';

/**
 * What a stored brew has still to ask. The next one begins only once that is answered: its form
 * would lie below the question, and an answer can take the bean away that it has begun with.
 */
@Service()
export class OpenQuestions {
  private open: Promise<unknown> = Promise.resolve();

  /** The next brew waits until this has ended, however it does. */
  public hold(asking: Promise<unknown>): void {
    this.open = Promise.allSettled([this.open, asking]);
  }

  /** Resolves once nothing is left to answer. */
  public async answered(): Promise<void> {
    let awaited: Promise<unknown> | undefined;
    while (awaited !== this.open) {
      awaited = this.open;
      await awaited;
    }
  }
}
