// Imports nothing: the Settings class reads it, and an import from here would
// close a cycle through the devices and the settings storage.

/** The four device logs of the settings before the one Bluetooth log. */
const FORMER_DEVICE_LOGS = [
  'scale_log',
  'pressure_log',
  'temperature_log',
  'refractometer_log',
] as const;

/**
 * Whether the Bluetooth log is on in stored settings. Settings from before
 * the one switch, also from a backup, take it over from the four device logs:
 * on while any of them was on, so logging is not switched off unasked.
 */
export function storedBluetoothLog(stored: unknown): boolean {
  if (stored === null || typeof stored !== 'object') {
    return false;
  }
  const fields = stored as Record<string, unknown>;
  return typeof fields.bluetooth_log === 'boolean'
    ? fields.bluetooth_log
    : FORMER_DEVICE_LOGS.some((field) => fields[field] === true);
}
