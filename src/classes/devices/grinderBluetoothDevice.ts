import { Signal } from '@angular/core';

import { PeripheralData } from './ble.types';

export interface GrinderValues {
  grind: number;
  speed: number;
  feed: number;
}

/** What a grinder told; a value it never told is missing. */
export type GrinderReading = Readonly<Partial<GrinderValues>>;

/** The values the app may set. The grind size is set by hand. */
export type SentValue = 'speed' | 'feed';

export interface GrinderLimit {
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

export abstract class GrinderDevice {
  public readonly device_id: string;
  public readonly device_name: string;
  /** What the grinder last told. */
  public abstract readonly reading: Signal<GrinderReading>;
  /** What may be sent now; a value without a limit may not. */
  public abstract readonly limits: Signal<
    Readonly<Partial<Record<SentValue, GrinderLimit>>>
  >;
  /** False while a preset is chosen on the grinder; undefined when that is not known. */
  public abstract readonly takesValues: Signal<boolean | undefined>;
  /** The burrs are being turned; a value told now is one on the way. */
  public abstract readonly isTurning: Signal<boolean>;
  /** The grinder leaves writes without an answer; only a new connection helps. */
  public abstract readonly isStuck: Signal<boolean>;

  protected constructor(data: PeripheralData) {
    this.device_id = data.id;
    this.device_name = data.name || '';
  }

  /**
   * True once the grinder has told how it is set, which need not be all of its
   * values. It is connected only then.
   */
  public abstract start(): Promise<boolean>;
  /** Never rejects; what was being started is over as well. */
  public abstract stop(): Promise<void>;
  /**
   * False when nothing or not all of it was written; never rejects. True says
   * nothing about what the grinder made of it: that is in `reading`.
   */
  public abstract write(
    values: Readonly<Partial<Pick<GrinderValues, SentValue>>>,
  ): Promise<boolean>;
}
