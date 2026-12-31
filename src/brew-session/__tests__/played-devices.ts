import { advance } from '../../test-utils/fake-clock';
import type { Recording } from './brew-session-driver';
import type { NearbyDevices } from './phone-bluetooth';
import type { RecordedPressure, RecordedScale } from './recorded-devices';

/** Scales and sensors report about ten times a second. */
export const REPORT_EVERY_MS = 100;

/** What a device tells, `ms` after the beginning of a recording. */
interface Report {
  readonly ms: number;
  readonly report: () => void;
}

/** The devices of a whole brew, which report as time passes. */
export class PlayedDevices {
  public scale: RecordedScale | undefined;
  public pressure: RecordedPressure | undefined;
  /** Those that speak in their own bytes. */
  public nearby: NearbyDevices = {};
  public scaleConnected = false;
  /** When the recording began that was played last, or the brew was opened. */
  public playedFrom = 0;

  /** See BrewSessionDriver. */
  public async play(
    recording: Recording,
    { from = 0, to = Infinity }: { from?: number; to?: number } = {},
  ): Promise<void> {
    const begin = Date.now() - from;
    this.playedFrom = begin;
    const played = this.reportsOf(recording).filter(
      ({ ms }) => ms >= from && ms < to,
    );
    const last = Math.max(from, ...played.map(({ ms }) => ms));
    const reports = [
      ...played,
      ...this.reportsBeside(recording, from, to === Infinity ? last : to),
    ].sort((a, b) => a.ms - b.ms);
    for (const { ms, report } of reports) {
      await advance(Math.max(0, begin + ms - Date.now()));
      report();
    }
    await advance(to === Infinity ? 0 : begin + to - Date.now());
  }

  /** Lets time pass; connected devices go on reporting what they last had. */
  public async wait(ms: number): Promise<void> {
    const until = Date.now() + ms;
    while (Date.now() < until) {
      await advance(Math.min(REPORT_EVERY_MS, until - Date.now()));
      this.reportWeight();
      this.pressure?.report();
      this.nearby.pressure?.report();
      this.nearby.thermometer?.report();
    }
    await advance();
  }

  private reportsOf({ readings = [], pressure = [] }: Recording): Report[] {
    const scale = this.scale ?? this.nearby.scale;
    const sensor = this.pressure ?? this.nearby.pressure;
    return [
      ...readings.map(([ms, brew]) => ({
        ms,
        report: () => {
          scale?.put({ brew });
          this.reportWeight();
        },
      })),
      ...pressure.map(([ms, bar]) => ({
        ms,
        report: () => {
          sensor?.put(bar);
          sensor?.report();
        },
      })),
    ];
  }

  /** What the devices tell meanwhile, as in wait(), of which the recording has no readings. */
  private reportsBeside(
    { readings, pressure }: Recording,
    from: number,
    to: number,
  ): Report[] {
    const { scale, pressure: sensor, thermometer } = this.nearby;
    const beside = [
      readings ? undefined : scale,
      pressure ? undefined : sensor,
      thermometer,
    ].filter((device) => device !== undefined);
    return beside.flatMap((device) =>
      Array.from({ length: (to - from) / REPORT_EVERY_MS }, (_, i) => ({
        ms: from + (i + 1) * REPORT_EVERY_MS,
        report: () => device.report(),
      })),
    );
  }

  private reportWeight(): void {
    if (this.scaleConnected) {
      this.scale.report();
    }
    this.nearby.scale?.report();
  }
}
