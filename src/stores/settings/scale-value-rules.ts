import { DeepReadonly } from '../core/read-only';
import type {
  ScaleSetupSettings,
  ScaleSetupValues,
  ScaleValues,
} from './scale-role-rules';

function finiteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value
    : undefined;
}

/** The values of a stored entry that can be used. */
export function storedValues(entry: Record<string, unknown>): ScaleValues {
  const values: ScaleValues = {};
  if (typeof entry.stay_connected === 'boolean') {
    values.stay_connected = entry.stay_connected;
  }
  const commandDelay = finiteNumber(entry.command_delay);
  if (commandDelay !== undefined) {
    values.command_delay = commandDelay;
  }
  if (typeof entry.acaia_mode === 'string' && entry.acaia_mode !== '') {
    values.acaia_mode = entry.acaia_mode;
  }
  const heartbeat = finiteNumber(entry.acaia_heartbeat);
  if (heartbeat !== undefined) {
    values.acaia_heartbeat = heartbeat;
  }
  return values;
}

/** The values of one scale, a missing one being the global setting. */
export function valuesOrGlobal(
  settings: ScaleSetupSettings,
  values: DeepReadonly<ScaleValues>,
): ScaleSetupValues {
  return {
    stayConnected:
      values.stay_connected ?? settings.bluetooth_scale_stay_connected,
    commandDelay: values.command_delay ?? settings.bluetooth_command_delay,
    acaiaMode:
      values.acaia_mode ?? settings.bluetooth_scale_acaia_connection_mode,
    acaiaHeartbeat:
      values.acaia_heartbeat ?? settings.acaia_heartbeat_command_delay,
  };
}
