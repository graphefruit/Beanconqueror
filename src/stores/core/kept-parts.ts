import { isEqual, isPlainObject, mapValues } from 'lodash';

/**
 * `now` with each part of it that is still the same as `before`: whoever was given that part
 * gets nothing new and has nothing to do. For plain data.
 */
export function keptParts<T>(before: T | undefined, now: T): T {
  if (isEqual(before, now)) {
    return before;
  }
  if (Array.isArray(before) && Array.isArray(now)) {
    return now.map((part: unknown, index) =>
      keptParts<unknown>(before[index], part),
    ) as T;
  }
  if (isPlainObject(before) && isPlainObject(now)) {
    return mapValues(now as object, (part: unknown, key) =>
      keptParts((before as Record<string, unknown>)[key], part),
    ) as T;
  }
  return now;
}
