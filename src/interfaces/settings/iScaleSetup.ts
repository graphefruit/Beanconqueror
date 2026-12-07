/** What a scale is used for: every brew, or only those of one kind. */
export type ScaleRole = 'all' | 'espresso' | 'filter';

/**
 * A scale the user set up, by its id among the known devices. The values
 * that differ between brands live here; one left out is the global setting
 * of the scale. Kept on the phone: iOS gives every phone its own id.
 */
export interface IScaleSetup {
  id: string;
  role: ScaleRole;
  stay_connected?: boolean;
  command_delay?: number;
  acaia_mode?: string;
  acaia_heartbeat?: number;
}
