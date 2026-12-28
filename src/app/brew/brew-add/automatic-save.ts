import type { Subscription } from 'rxjs';

import type {
  BrewEvent,
  BrewSession,
} from '../../../brew-session/brew-session';

/** What the countdown asks the page of the brew. */
export interface AutomaticSaveOptions {
  /** Seconds from the stop to the save; undefined where the user saves by hand. */
  readonly delay: () => number | undefined;
  /** The brew is being saved, which ends one that still runs. */
  readonly isSaving: () => boolean;
  /**
   * Shows the seconds that are left. Resolves with false once somebody has put the save off, or
   * `end` was aborted, which takes it away.
   */
  readonly countDown: (seconds: number, end: AbortSignal) => Promise<boolean>;
  readonly save: () => void;
  /** Somebody has put the save off, so the brew goes on in the form. */
  readonly putOff: () => void;
}

/**
 * "Save brew automatically": a new brew that has stopped, by hand or by itself, is saved once a
 * countdown has run out. Whatever ends that, the brew is not saved by it any more.
 */
export class AutomaticSave {
  private countdown: AbortController | undefined;

  constructor(private readonly options: AutomaticSaveOptions) {}

  /** The stop of its brew begins the countdown. */
  public follow(session: Pick<BrewSession, 'events$'>): Subscription {
    return session.events$.subscribe((event) => this.hear(event));
  }

  /** Somebody saves or closes the form, or another shot takes the place of the brew. */
  public stop(): void {
    this.countdown?.abort();
    this.countdown = undefined;
  }

  private hear(event: BrewEvent): void {
    if (event.kind === 'resumed' || event.kind === 'reset') {
      this.stop();
    } else if (
      event.kind === 'stopped' &&
      // Also of one that makes room for an imported shot.
      event.shot.stoppedBy !== 'saving'
    ) {
      void this.begin();
    }
  }

  private async begin(): Promise<void> {
    const seconds = this.options.delay();
    if (seconds === undefined || this.countdown || this.options.isSaving()) {
      return;
    }
    const countdown = new AbortController();
    this.countdown = countdown;
    let hasRunOut: boolean;
    try {
      hasRunOut = await this.options.countDown(seconds, countdown.signal);
    } finally {
      if (this.countdown === countdown) {
        this.countdown = undefined;
      }
    }
    // Also where it ends in the very moment in which it runs out.
    if (countdown.signal.aborted) {
      return;
    }
    if (hasRunOut) {
      this.options.save();
    } else {
      this.options.putOff();
    }
  }
}
