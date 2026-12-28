import { SCALE_TIMER_COMMAND } from '../classes/devices/bluetoothDevice';
import type { AppOfBrew, BrewParts } from './brew-parts';
import { weighedAmount } from './rules/measured-weight';
import { scaleButtonStarts } from './rules/start-rules';
import type { WorkedBrew } from './worked-brew';

/** The brew that somebody works at its scale. */
export type BrewAtScale = Pick<
  WorkedBrew,
  'isAsStored' | 'progress' | 'resume' | 'start' | 'stop'
>;

/** What somebody presses at the scale does what the button of the app does. */
export class ScaleButtons {
  constructor(
    private readonly parts: Pick<
      BrewParts,
      'clock' | 'measuredValues' | 'readingPath' | 'scaleLink' | 'sources'
    >,
    private readonly brew: BrewAtScale,
    private readonly logError: AppOfBrew['logError'],
  ) {
    const { progress } = brew;
    parts.scaleLink.read({
      button: (command) => progress.pass(() => this.pressed(command)),
      tared: () => progress.pass(() => this.tared()),
    });
  }

  /** One of its timer; null where one button starts and stops. */
  private pressed(command: SCALE_TIMER_COMMAND | null): void {
    if (this.parts.sources().weight !== 'scale') {
      return;
    }
    const { running } = this.parts.clock.status();
    if (command === SCALE_TIMER_COMMAND.RESET) {
      // The timer of the scale is back at zero already; the brew follows only with a "yes".
      this.brew.progress.tell({ kind: 'resetAtScale' });
    } else if (running && command !== SCALE_TIMER_COMMAND.START) {
      this.brew.stop('scaleButton');
    } else if (!running && command !== SCALE_TIMER_COMMAND.STOP) {
      // Without a brew there is nothing to stop, nor to save.
      this.start();
    }
  }

  private start(): void {
    const { clock, sources } = this.parts;
    if (!scaleButtonStarts(sources())) {
      return;
    }
    if (clock.status().started) {
      this.brew.resume('scaleButton');
      return;
    }
    this.brew
      .start('scaleButton')
      .catch((error: unknown) =>
        this.logError('Brew - Start from the scale failed', error),
      );
  }

  /**
   * Neither a stored brew nor one that waits for its machine has weighed anything, and beside a
   * machine that weighs it was not the coffee.
   */
  private tared(): void {
    const { measuredValues, readingPath, sources } = this.parts;
    readingPath.scaleIsTared();
    const { kind, weight } = sources();
    const { progress } = this.brew;
    if (
      weight === 'scale' &&
      !this.brew.isAsStored() &&
      !progress.awaitsShot()
    ) {
      measuredValues.tared(weighedAmount(kind));
      progress.tell({ kind: 'tared', by: 'scale' });
    }
  }
}
