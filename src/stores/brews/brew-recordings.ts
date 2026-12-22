import { Service } from '@angular/core';

/**
 * Which brews are recorded right now: a new or an edited one, the barista
 * mode. Another brew form opened over one of them would tare its scale.
 */
@Service()
export class BrewRecordings {
  private readonly forms = new Set<object>();

  /** A form tells whether its brew runs, and when it closes that it ended. */
  public note(form: object, running: boolean): void {
    if (running) {
      this.forms.add(form);
    } else {
      this.forms.delete(form);
    }
  }

  public any(): boolean {
    return this.forms.size > 0;
  }
}
