import type { BrewAction, Shot } from '../brew-session/brew-session';
import type { BrewFlow } from '../classes/brew/brewFlow';
import { StandInSession } from './stand-in-session';

/**
 * A stand-in that does what its keys ask for, as far as that needs no device: for a test that plays
 * a brew through the whole form and looks at what is stored of it.
 */
export class BrewingSession extends StandInSession {
  /** What a scale records of each brew. */
  private recording: BrewFlow | undefined;

  private readonly answers: Partial<Record<BrewAction, () => void>> = {
    start: () => this.start(),
    finish: () => this.stop(),
    resume: () => this.resume(),
    reset: () => this.reset(),
  };

  public override press(action: BrewAction): void {
    super.press(action);
    this.answers[action]?.();
  }

  /** The scale has recorded this, and does so again in every brew to come. */
  public records(flow: BrewFlow): void {
    this.recording = flow;
    this.load({ measured: {}, ...this.shotSoFar(), flow });
  }

  protected override recorded(): Partial<Shot> {
    return {
      beganAt: this.clock.beganAt(),
      ...(this.recording && { flow: this.recording }),
    };
  }
}
