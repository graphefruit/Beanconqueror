import { Service } from '@angular/core';

/**
 * Which brews are recorded right now: a new or an edited one, the barista
 * mode. Another brew form opened over one of them would tare its scale.
 */
@Service()
export class BrewRecordings {
  private readonly forms = new Set<object>();
  private readonly waiting = new Set<() => void>();

  /** A form tells whether its brew runs, and when it closes that it ended. */
  public note(form: object, running: boolean): void {
    if (running) {
      this.forms.add(form);
    } else {
      this.forms.delete(form);
      this.tellWhoWaits();
    }
  }

  public any(): boolean {
    return this.forms.size > 0;
  }

  /** Calls `then` once, as soon as the last recording has ended; the returned function takes that back. */
  public whenLastEnds(then: () => void): () => void {
    this.waiting.add(then);
    return () => this.waiting.delete(then);
  }

  private tellWhoWaits(): void {
    if (this.any()) {
      return;
    }
    const waiting = [...this.waiting];
    this.waiting.clear();
    waiting.forEach((then) => then());
  }
}
