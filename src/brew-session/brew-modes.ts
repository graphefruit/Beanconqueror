/**
 * What differs between the screens. The parts ask these values, never which screen it
 * is.
 */
export interface BrewMode {
  /**
   * 'series': its machine begins each shot and the session listens from the connection
   * on; a report tares the scale, and after each stop the next shot is looked for.
   * Nobody starts or resumes one. It is an espresso.
   */
  readonly shots: 'single' | 'series';
  /**
   * A stored brew lies in it: no device is heard or told anything before its start or
   * its reset.
   */
  readonly stored: boolean;
  /**
   * Whose weight stops the shot. 'followsPlan': another one counts as soon as the plan
   * has it.
   */
  readonly stopWeight: 'heldAtStart' | 'followsPlan' | 'ofProgram';
  readonly webhook: boolean;
  /** Whether the brew is recorded on after its stop at the weight. */
  readonly lastDrips: 'asSet' | 'always';
  /** The weight below which a dry coffee does not end it. */
  readonly endsAbove: 'dose' | 'target';
  /**
   * The view hears more of the devices than what the brew records of them: what they measure
   * before it, and that its machine answers no more. The old form shows neither.
   */
  readonly tellsOfDevices: boolean;
  /**
   * The protection against a cup that is lifted or put down. Its values were found at
   * machines, so only a trial at one can change them.
   */
  readonly cup: {
    /**
     * Grams between two readings that are taken for coffee. A turbo shot gains 7 to 8 g a
     * second, 2.3 g at once on a scale with three readings a second. For a form it is 10 and
     * no longer 5, as a shot that went from 0 to 5.5 g was recorded no further. The machine
     * of a series brews no turbo shots.
     */
    readonly maxRise: number;
    /**
     * Seconds from the start in which every weight is taken and none stops the shot;
     * null for none.
     */
    readonly settleSeconds: number | null;
    /** A cup changed in that time is tared again. */
    readonly taresNewOne: boolean;
  };
}

export const BREW_FORM: BrewMode = {
  shots: 'single',
  stored: false,
  stopWeight: 'followsPlan',
  webhook: true,
  lastDrips: 'asSet',
  endsAbove: 'dose',
  tellsOfDevices: true,
  cup: { maxRise: 10, settleSeconds: null, taresNewOne: false },
};

/**
 * Of the page that edits; a form that serves two pages gets their session as an input
 * and opens none.
 */
export const STORED_BREW: BrewMode = { ...BREW_FORM, stored: true };

export const BARISTA_SERIES: BrewMode = {
  shots: 'series',
  stored: false,
  stopWeight: 'ofProgram',
  webhook: false,
  lastDrips: 'always',
  endsAbove: 'target',
  tellsOfDevices: true,
  cup: { maxRise: 5, settleSeconds: 6, taresNewOne: true },
};
