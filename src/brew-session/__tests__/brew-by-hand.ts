import type { FormerForm, FormerFormSession } from '../former-form';
import { firstDripTime } from '../rules/first-drip';
import { countsFromZero } from '../rules/start-rules';
import type { ClockTime } from '../rules/timer-status';

const nothing = () => undefined;

/**
 * What the graph component still does of running a brew, done here for a session that has no form,
 * in the same order and as far as the played brews need it. Each step that the session takes over
 * from that component takes its part out of here as well, until nothing is left.
 */
export class BrewByHand implements FormerForm {
  /** That of this brew: the session does not keep it yet. */
  public drip: ClockTime | undefined;

  // What a view does with it.
  public readonly busy = nothing;
  public readonly deviceFollowed = nothing;
  public readonly goesOn = nothing;
  public readonly stops = nothing;
  public readonly isSetBack = () => Promise.resolve();
  public readonly listensForWeight = nothing;
  public readonly named = nothing;
  public readonly notice = nothing;
  public readonly silent = nothing;
  public readonly weightMadeUp = nothing;

  constructor(private readonly session: FormerFormSession) {
    session.follow(this);
    session.events$.subscribe((event) => {
      if (countsFromZero(event) || event.kind === 'reset') {
        this.drip = undefined;
      }
      if (event.kind === 'resetAtScale') {
        // Whoever is asked says yes, as in the form.
        session.progress.next(() => void session.reset());
      }
    });
  }

  public firstDrip(): void {
    const { clock, parts, progress } = this.session;
    const at = firstDripTime(clock.now());
    this.drip = at;
    parts.machineLink.firstDrip(at.seconds);
    progress.tell({ kind: 'marked', mark: 'firstDrip', at, by: 'scale' });
  }
}
