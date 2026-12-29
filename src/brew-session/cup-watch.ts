import type { BrewParts } from './brew-parts';

/** So many readings in turn say whether the scale stands still. */
const READINGS = 4;

/**
 * Whoever pulls a shot of a series may lift the cup or put down another one in its first
 * seconds: the scale is tared then. By the last readings it sees that. Its values were found at
 * machines, as those of `BrewMode.cup`.
 *
 * To be made before anything else reads the weight: the brew has to hear the 0 g of a tare
 * before the reading that it answers.
 */
export class CupWatch {
  private lastWeights: number[] = [];
  private taredAt = 0;

  constructor(private readonly parts: Pick<BrewParts, 'clock' | 'scaleLink'>) {
    parts.scaleLink.read({ weight: ({ actual }) => this.weighs(actual) });
  }

  /** A scale has come, of which nothing is known yet. */
  public forget(): void {
    this.lastWeights = [];
  }

  private weighs(weight: number): void {
    this.lastWeights.push(weight);
    if (this.lastWeights.length > READINGS) {
      this.lastWeights.shift();
    }
    // Without a shot somebody may weigh beans, or something else.
    if (!this.parts.clock.status().running) {
      return;
    }
    const { seconds } = this.parts.clock.now();
    if (
      seconds >= 0 &&
      seconds <= 6 &&
      this.lastWeights.length >= READINGS &&
      this.hasChanged()
    ) {
      this.tare();
      this.lastWeights = [];
    }
  }

  /** The scale stands still, and no coffee weighs that much. */
  private hasChanged(): boolean {
    const [first] = this.lastWeights;
    const last = this.lastWeights[READINGS - 1];
    const change = last - first;
    return change >= -0.5 && change <= 0.5 && (last < -2 || last > 100);
  }

  private tare(): void {
    if (Date.now() - this.taredAt < 1000) {
      return;
    }
    void this.parts.scaleLink.tare();
    this.taredAt = Date.now();
  }
}
