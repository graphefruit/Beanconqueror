import type { BrewParts } from './brew-parts';
import type { BrewProgress } from './brew-progress';
import type { BrewEvent } from './brew-session';
import { firstDripTime } from './rules/first-drip';

type Marked = Extract<BrewEvent, { kind: 'marked' }>;

/** The times of a brew that are taken while it runs: when it has bloomed, and its first drip. */
export class TakenTimes {
  constructor(
    private readonly parts: Pick<
      BrewParts,
      'clock' | 'findsFirstDrip' | 'machineLink' | 'measuredValues'
    >,
    private readonly progress: BrewProgress,
  ) {}

  /** By default it is as late as the clock says now. */
  public take(
    mark: Marked['mark'],
    by: Marked['by'],
    now = this.parts.clock.now(),
  ): void {
    const { machineLink, measuredValues } = this.parts;
    const at = mark === 'firstDrip' ? firstDripTime(now) : now;
    this.progress.pass(() => {
      measuredValues.mark({ [mark]: at });
      if (mark === 'firstDrip') {
        // A machine can have a script for it.
        machineLink.firstDrip(at.seconds);
      }
      this.progress.tell({ kind: 'marked', mark, at, by });
    });
  }

  /**
   * Somebody has taken the first drip back: the scale finds it anew. Where that does not look for
   * it, the time stays taken, and the button for it does not come back.
   */
  public clearFirstDrip(): void {
    if (this.parts.findsFirstDrip()) {
      this.parts.measuredValues.forgetTimes(['firstDrip']);
    }
  }

  /** The seconds of both, 0 for one that was not taken. */
  public seconds(): readonly number[] {
    const { bloom, firstDrip } = this.parts.measuredValues.takenTimes();
    return [bloom, firstDrip].map((time) => time?.seconds ?? 0);
  }
}
