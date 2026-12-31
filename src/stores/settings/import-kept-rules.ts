/**
 * Settings that answer for this device, not for the data: the answer to the
 * analytics question (with its pseudonymous id, so the tracking of this
 * device is not joined to that of the device the backup came from).
 */
const DEVICE_ANSWERS = [
  'matomo_analytics',
  'matomo_analytics_id',
  'matomo_analytics_last_question',
] as const;

type PlainObject = Record<string, unknown>;

function isPlainObject(value: unknown): value is PlainObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * The settings of a backup as they are imported onto a device that already
 * holds settings (`device`): the device keeps its answer to the analytics
 * question, so an answer given just before is never replaced by an older one,
 * also not by "yes", and which news of "What's new" it has seen. A device
 * that never answered is asked again. The welcome is never shown again after
 * an import. Without settings on the device (all data lost) the answers of
 * the backup are taken. The given objects are left untouched.
 */
export function keptOnImport<T>(imported: T, device: unknown): T {
  if (!isPlainObject(imported)) {
    return imported;
  }
  const kept: PlainObject = { ...imported, welcome_page_showed: true };
  if (!isPlainObject(device)) {
    return kept as T;
  }
  for (const key of DEVICE_ANSWERS) {
    if (key in device) {
      kept[key] = device[key];
    } else {
      delete kept[key];
    }
  }
  const deviceUser = device.user;
  if (isPlainObject(deviceUser) && 'whats_new_seen' in deviceUser) {
    kept.user = {
      ...(isPlainObject(kept.user) ? kept.user : {}),
      whats_new_seen: deviceUser.whats_new_seen,
    };
  }
  return kept as T;
}
