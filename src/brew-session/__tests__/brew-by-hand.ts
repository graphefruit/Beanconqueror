import { SCALE_TIMER_COMMAND } from '../../classes/devices/bluetoothDevice';
import type { FormerForm, FormerFormSession } from '../former-form';
import { firstDripTime } from '../rules/first-drip';
import { scaleButtonStarts } from '../rules/start-rules';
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
    session.parts.scaleLink.read({
      button: (command) =>
        session.progress.pass(() => this.scaleButtonPressed(command)),
    });
    session.events$.subscribe((event) => {
      const waited = event.kind === 'started' && event.waitedFor === 'machine';
      if (waited || event.kind === 'countsAnew' || event.kind === 'reset') {
        this.drip = undefined;
      }
    });
  }

  public scaleCame(): void {
    const { parts, clock } = this.session;
    parts.brewSources.follow();
    parts.readingPath.followDevices();
    parts.scaleLink.followScale();
    if (clock.status().running) {
      parts.readingPath.recordScale();
    } else {
      parts.readingPath.showScale();
    }
  }

  public scaleWent(): void {
    const { parts, progress } = this.session;
    progress.pass(() => {
      parts.brewSources.follow();
      parts.readingPath.followDevices();
      parts.scaleLink.followScale();
      parts.readingPath.leaveScale();
      parts.readingPath.takeLastAmount();
      parts.measuredValues.tell();
    });
  }

  public firstDrip(): void {
    const { clock, parts, progress } = this.session;
    const at = firstDripTime(clock.now());
    this.drip = at;
    parts.machineLink.firstDrip(at.seconds);
    progress.tell({ kind: 'marked', mark: 'firstDrip', at, by: 'scale' });
  }

  /** Null where one button starts and stops. */
  private scaleButtonPressed(command: SCALE_TIMER_COMMAND | null): void {
    const { clock, progress, sources } = this.session;
    const { running, started } = clock.status();
    if (sources().weight !== 'scale') {
      return;
    }
    if (command === SCALE_TIMER_COMMAND.RESET) {
      progress.tell({ kind: 'resetAtScale' });
      // Whoever is asked says yes, as in the form.
      void this.session.reset();
    } else if (running && command !== SCALE_TIMER_COMMAND.START) {
      this.session.stop('scaleButton');
    } else if (
      !running &&
      command !== SCALE_TIMER_COMMAND.STOP &&
      scaleButtonStarts(sources())
    ) {
      if (started) {
        this.session.resume('scaleButton');
      } else {
        void this.session.start('scaleButton');
      }
    }
  }
}
