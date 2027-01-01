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

/**
 * The user's own second scale, which weighs the drink of a filter brew while
 * the scale for filter weighs the water. No role, as an older version drops
 * the entry of a role it does not know. Its values count only while it has no
 * role; one left out is the global setting. Kept on the phone, as the setups.
 */
export type IDrinkScale = Omit<IScaleSetup, 'role' | 'stay_connected'>;
