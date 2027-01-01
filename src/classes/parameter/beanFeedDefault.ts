/**
 * A stored set of switches whose class has the bean feed on. A set stored
 * before the field existed lacks it, which reads as off, although nobody has
 * switched it off. A copy, so what was stored stays as it is.
 */
export function withBeanFeedOn<T extends { mill_feed: boolean }>(set: T): T {
  return set && set.mill_feed === undefined ? { ...set, mill_feed: true } : set;
}
