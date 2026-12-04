/**
 * Created by lars on 12/21/2017.
 */
import { IConfig } from '../objectConfig/iObjectConfig';

/** How the grind setting of a grinder is read; smaller is always finer. */
export type GrindScaleKind = 'number' | 'clicks' | 'turns' | 'micron' | 'text';

export interface IGrindScale {
  kind: GrindScaleKind;
  /** Number and micron: the step between two settings. Default 1. */
  step?: number;
  /** Number, clicks and micron: the finest and the coarsest setting. */
  min?: number;
  max?: number;
  /** Turns ("2.4.7"): the turns, the numbers per turn, the ticks per number. */
  turns?: number;
  numbers?: number;
  ticks?: number;
  /** Clicks: the grinder has the Red Clix adjustment. */
  rc?: boolean;
}

/** Revolutions per minute: the slowest, the fastest and the step. */
export interface ISpeedRange {
  min: number;
  max: number;
  step: number;
}

/**
 * A set of burrs, or a rebuild such as Red Clix, that changes what a grind
 * setting means. The first one of a grinder (the base burrs) has the uuid
 * of the grinder. Once stored it is only archived, never removed.
 */
export interface IMillBurr {
  /** `unix_timestamp`: when the burrs were added. */
  config: IConfig;
  name: string;
  archived: boolean;
  /** A copy taken when the burrs were added; never read from the grinder. */
  grind_scale: IGrindScale;
  speed_range?: ISpeedRange;
  /** Unix seconds of the last "Installed now". */
  installed_at?: number;
  note?: string;
}

export interface IMill {
  name: string;
  note: string;
  finished: boolean;
  config: IConfig;
  attachments: Array<string>;
  has_adjustable_speed: boolean;
  has_timer: boolean;
  /** Id in the model list (`mill-models.ts`) the grinder was set up from. */
  model?: string;
  /** Without one, the grind setting is free text, as it always was. */
  grind_scale?: IGrindScale;
  /** Revolutions per minute. */
  speed_range?: ISpeedRange;
  /**
   * Missing or empty: the grinder has one set of burrs. Once it has burrs,
   * its own scale and speed are only the template for new ones.
   */
  burrs?: IMillBurr[];
  /** Whether the grinder can connect; never a device id (it stays on the phone). */
  bluetooth?: boolean;
}
