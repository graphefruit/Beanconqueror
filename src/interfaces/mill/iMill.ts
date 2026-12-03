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

/** Zero point (or calibration), new burrs, or a changed scale. */
export type MillEventKind = 'zero' | 'burrs' | 'scale';

/** An event after which the settings of a grinder mean something else. */
export interface IMillEvent {
  id: string;
  kind: MillEventKind;
  /** Unix time in seconds, as the brews; 00:00 local time of its day when entered by hand. */
  at: number;
  note?: string;
  /** For `scale`: the scale before the change, for the brews before it. */
  old_scale?: IGrindScale;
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
  speed_range?: { min: number; max: number; step: number };
  events?: IMillEvent[];
  /** Whether the grinder can connect; never a device id (it stays on the phone). */
  bluetooth?: boolean;
}
