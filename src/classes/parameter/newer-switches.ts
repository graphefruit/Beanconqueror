/** The fields that are younger than the sets of switches that somebody can have stored. */
type NewerField = 'mill_feed' | 'target_weight';

/**
 * A stored set of switches whose class has these fields on. A set stored
 * before a field existed lacks it, which reads as off, although nobody has
 * switched it off. A copy, so what was stored stays as it is.
 */
export function withNewerOn<
  F extends NewerField,
  T extends Readonly<Record<F, boolean>>,
>(set: T, ...fields: readonly F[]): T {
  const missing = set ? fields.filter((field) => set[field] === undefined) : [];
  return missing.length > 0
    ? {
        ...set,
        ...Object.fromEntries(missing.map((field) => [field, true])),
      }
    : set;
}
