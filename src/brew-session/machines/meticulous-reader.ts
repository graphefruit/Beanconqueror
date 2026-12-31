import { interval } from 'rxjs';

import type { MeticulousDevice } from '../../classes/preparationDevice/meticulous/meticulousDevice';
import type { MeticulousShotData } from '../../classes/preparationDevice/meticulous/meticulousShotData';
import { machineFlow } from '../../stores/brews/shot-end-rules';
import { roundedNumber } from '../../stores/core/rounded-number';
import type { MachineFrame } from './brew-machine';
import type { MachineListening } from './machine-listening';

/** It reports about as often; the driver keeps the last report and tells nobody. */
const READ_EVERY_MS = 100;

/** A report counts for so many looks, half a second, as the next one does not come on the dot. */
const LOOKS_PER_REPORT = 5;

/** A shot that brings nothing new for so many looks, four seconds, has lost its connection. */
const LOOKS_UNTIL_LOST = 40;

/** Looks from one attempt to connect to the next, three seconds. */
const LOOKS_PER_ATTEMPT = 30;

/** What is read of the driver. */
export type MeticulousReportSource = Pick<
  MeticulousDevice,
  'connectToSocket' | 'isConnected' | 'getActualShotData'
>;

/** What tells a report from the one before. While a shot runs, at least its time does. */
const VALUES = [
  'shotTime',
  'extracting',
  'loaded_profile',
  'pressure',
  'flow',
  'weight',
  'gravimetric_flow',
] as const;

/** What the driver holds now. It goes on changing that object, so a brew gets one of its own. */
export function frameOf(shot: MeticulousShotData): MachineFrame {
  const flow = machineFlow(shot.gravimetric_flow);
  return {
    pressure: roundedNumber(shot.pressure, 2),
    weight: {
      actual: shot.weight,
      old: shot.oldWeight,
      smoothed: shot.smoothedWeight,
      oldSmoothed: shot.oldSmoothedWeight,
      notMutatedWeight: shot.weight,
    },
    ...(flow !== undefined && { flow }),
  };
}

/** What a brew that listens knows of the machine by then. */
export interface MeticulousReading {
  /** The brew goes on, and knows its shot. */
  readonly resumed: boolean;
  /** The first attempt to connect was in vain, and the listener knows it. */
  readonly toldLost: boolean;
  /** That of the last brew that has listened. */
  readonly before: MeticulousReader | undefined;
}

/**
 * Reads a Meticulous for one listener: tells it each shot, and what the machine
 * measures while one runs. The driver holds the last report also while its
 * connection is away, so that counts only as long as it can be true. It has the
 * only timer for that.
 */
export class MeticulousReader {
  /**
   * With the last report; undefined while a brew that goes on has yet to learn
   * whether its shot still runs.
   */
  private shotRuns: boolean | undefined = false;
  /** What the driver held at the last look, in the order of VALUES. */
  private last: readonly unknown[] = [];
  /** Looks since there was a new report. */
  private quietFor = 0;
  /** Looks since there was a connection. */
  private awayFor: number;
  private readonly resumed: boolean;
  private toldLost: boolean;
  /** The last report is of a shot in which the machine was lost. */
  private lostInShot: boolean;

  public constructor(
    private readonly driver: MeticulousReportSource,
    private readonly listening: MachineListening,
    { resumed, toldLost, before }: MeticulousReading,
  ) {
    this.resumed = resumed;
    this.toldLost = toldLost;
    this.awayFor = toldLost ? 1 : 0;
    this.lostInShot = before?.isSilent() ?? false;
  }

  /**
   * It was lost in a shot and has reported nothing since, also after the end of the listening: what
   * the driver holds is none of now, though it can take the machine for connected.
   */
  public isSilent(): boolean {
    return this.lostInShot && !this.isNews(this.driver.getActualShotData());
  }

  public begin(): void {
    // From before: it says neither that a shot begins nor that one runs now.
    const held = this.driver.getActualShotData();
    this.noteReport(held);
    if (this.resumed && held?.extracting) {
      this.shotRuns = undefined;
    }
    this.listening.follow(interval(READ_EVERY_MS), () => this.read());
  }

  private read(): void {
    this.keepConnected();
    const report = this.driver.getActualShotData();
    if (this.noteReport(report)) {
      this.quietFor = 0;
      this.toldLost = false;
      this.lostInShot = false;
      this.noteShot(report);
    } else {
      this.quietFor++;
      this.noteSilence(report);
    }
    if (this.shotRuns && this.quietFor < LOOKS_PER_REPORT) {
      this.listening.current?.frame(frameOf(report));
    }
  }

  /**
   * The driver gives up with the first attempt in vain. So it is asked for the
   * next one at once, and then every three seconds.
   */
  private keepConnected(): void {
    if (this.driver.isConnected()) {
      this.awayFor = 0;
      return;
    }
    if (this.awayFor % LOOKS_PER_ATTEMPT === 0) {
      void this.driver.connectToSocket();
    }
    this.awayFor++;
  }

  /** Whether it is another one than at the last look. */
  private noteReport(report: MeticulousShotData | undefined): boolean {
    const isNews = this.isNews(report);
    if (isNews) {
      this.last = VALUES.map((value) => report?.[value]);
    }
    return isNews;
  }

  /** That shows only in its values, as the driver writes each into the same object. */
  private isNews(report: MeticulousShotData | undefined): boolean {
    return VALUES.some((value, i) => report?.[value] !== this.last[i]);
  }

  /**
   * The driver knows of a lost connection only once it has looked for the
   * machine again in vain. A shot that brings nothing new tells it as well; a
   * machine that stands may report the same all the time.
   */
  private noteSilence(report: MeticulousShotData | undefined): void {
    const inShot = report?.extracting === true;
    const isLost =
      this.awayFor > 0 || (inShot && this.quietFor >= LOOKS_UNTIL_LOST);
    if (!isLost) {
      return;
    }
    this.lostInShot ||= inShot;
    if (!this.toldLost) {
      this.toldLost = true;
      this.listening.current?.lost();
    }
  }

  private noteShot({ extracting, loaded_profile }: MeticulousShotData): void {
    const before = this.shotRuns;
    this.shotRuns = extracting ?? before;
    if (before === undefined || before === this.shotRuns) {
      return;
    }
    const listener = this.listening.current;
    if (this.shotRuns) {
      listener?.shotStarted(
        { profile: loaded_profile },
        'PREPARATION_DEVICE.TYPE_METICULOUS.SHOT_STARTED',
      );
      return;
    }
    this.listening.end();
    listener?.shotEnded();
    listener?.notice('PREPARATION_DEVICE.TYPE_METICULOUS.SHOT_ENDED');
  }
}
