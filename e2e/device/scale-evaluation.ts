/**
 * What happened between the app and its scale, and whether a brew has stored it. Nothing here talks
 * to the phone; the rules are tried in e2e/scale-evaluation.check.ts. Every time is one of the
 * phone's clock, in milliseconds since 1970.
 */

export type Order = 'TARE' | 'START' | 'STOP' | 'RESET';
/** The app asks for the connection, has it, hears that it broke, or gives it up. */
export type Link = 'connect' | 'connected' | 'lost' | 'disconnect';

export interface Reading {
  readonly at: number;
  readonly grams: number;
}

/** A weight the driver hands to the app, an order it gets, or what became of the connection. */
export type Entry =
  | Reading
  | { readonly at: number; readonly order: Order }
  | { readonly at: number; readonly link: Link };

/** Milliseconds between a reading and the entry it became: the app makes both in one go. */
const SAME_MS = 50;

export function readingsOf(journal: readonly Entry[]): Reading[] {
  return journal.filter((entry): entry is Reading => 'grams' in entry);
}

export function ordersOf(journal: readonly Entry[]): Order[] {
  return journal.flatMap((entry) => ('order' in entry ? [entry.order] : []));
}

export function linksOf(journal: readonly Entry[]): Link[] {
  return journal.flatMap((entry) => ('link' in entry ? [entry.link] : []));
}

/** The orders and what became of the connection, one after the other. */
export function stepsOf(journal: readonly Entry[]): (Order | Link)[] {
  return journal.flatMap((entry) => [
    ...ordersOf([entry]),
    ...linksOf([entry]),
  ]);
}

/** When each step of one kind was. */
export function timesOf(
  journal: readonly Entry[],
  step: Order | Link,
): number[] {
  return journal
    .filter((entry) => stepsOf([entry]).includes(step))
    .map(({ at }) => at);
}

/**
 * The readings that belong to a brew: from each start of its clock to the stop after it. The app
 * gives both orders to every scale, also to one without a clock of its own.
 */
export function brewedReadings(journal: readonly Entry[]): Reading[] {
  let runs = false;
  return journal.filter((entry): entry is Reading => {
    if ('order' in entry) {
      runs = entry.order === 'START' || (runs && entry.order !== 'STOP');
    }
    return runs && 'grams' in entry;
  });
}

/** The seconds a brew took without its pauses: from each start of its clock to the stop after it. */
export function brewedSeconds(journal: readonly Entry[]): number {
  const stops = timesOf(journal, 'STOP');
  const ran = timesOf(journal, 'START').map(
    (start) => (stops.find((at) => at >= start) ?? NaN) - start,
  );
  return ran.reduce((sum, ms) => sum + ms, 0) / 1_000;
}

/** Grams as a brew stores them. */
export function tenths(grams: number): number {
  return Number(grams.toFixed(1));
}

/**
 * Where a stored brew differs from what the scale gave while it ran: a reading that is missing or
 * has another weight or time, and a weight that never came. Empty when all of it is right.
 */
export function recordingFaults(
  given: readonly Reading[],
  stored: readonly Reading[],
): string[] {
  if (given.length === 0) {
    return [
      'no reading came while the brew ran, so there was nothing to store',
    ];
  }
  const left = [...stored];
  const faults: string[] = [];
  const since = (at: number) => `after ${at - given[0].at} ms`;
  for (const { at, grams } of given) {
    const i = left.findIndex((entry) => Math.abs(entry.at - at) <= SAME_MS);
    const [entry] = i < 0 ? [] : left.splice(i, 1);
    if (entry?.grams !== tenths(grams)) {
      const instead = entry ? `${entry.grams} g is` : 'nothing is';
      faults.push(`${since(at)}: ${tenths(grams)} g came, ${instead} stored`);
    }
  }
  for (const { at, grams } of left) {
    faults.push(`${since(at)}: ${grams} g is stored, but never came`);
  }
  return faults;
}

/**
 * Milliseconds from the first reading of at least `grams` to the start of the brew. Missing when no
 * brew began, and when one began before any reading was that heavy.
 */
export function startAfterWeight(
  journal: readonly Entry[],
  grams: number,
): number | undefined {
  const weighed = journal.findIndex(
    (entry) => 'grams' in entry && entry.grams >= grams,
  );
  const started = journal.findIndex(
    (entry) => 'order' in entry && entry.order === 'START',
  );
  return weighed >= 0 && weighed < started
    ? journal[started].at - journal[weighed].at
    : undefined;
}

/** The readings from which on the scale shows nothing but 0 g, give or take half a gram. */
export function lastAtZero(readings: readonly Reading[]): Reading[] {
  const loaded = readings.map(({ grams }) => Math.abs(grams) >= 0.5);
  return readings.slice(loaded.lastIndexOf(true) + 1);
}

/** The longest time without a reading, also before the first one and after the last. */
export function longestSilence(
  readings: readonly Reading[],
  from: number,
  to: number,
): number {
  return Math.max(...gaps([from, ...timesWithin(readings, from, to), to]));
}

/** How the readings come: how often, how evenly and between which weights. */
export function stream(
  readings: readonly Reading[],
  from: number,
  to: number,
): Record<string, number> {
  const times = timesWithin(readings, from, to);
  const between = gaps(times).sort((a, b) => a - b);
  const grams = readings.map((reading) => reading.grams);
  return {
    readings: times.length,
    perSecond: tenths(times.length / ((to - from) / 1000)),
    medianGapMs: between[Math.floor(between.length / 2)],
    longestGapMs: longestSilence(readings, from, to),
    // Held back by the radio and handed over with the one before.
    gapsUnder50ms: between.filter((gap) => gap < 50).length,
    lowestGrams: Math.min(...grams),
    highestGrams: Math.max(...grams),
  };
}

/** Milliseconds until the app had its scale and its first weight; what has not come yet is missing. */
export interface Connecting {
  readonly connectedAfterMs?: number;
  readonly firstReadingAfterMs?: number;
}

/** How long it takes from `from` until the app has its scale, and then its first weight. */
export function connecting(
  journal: readonly Entry[],
  from: number,
): Connecting {
  const later = journal.filter(({ at }) => at >= from);
  const connected = timesOf(later, 'connected').at(0);
  const first = readingsOf(later).find(
    ({ at }) => connected !== undefined && at >= connected,
  );
  return {
    connectedAfterMs: connected && connected - from,
    firstReadingAfterMs: first && first.at - from,
  };
}

/** Why the app has no weight of its scale yet, in words for a test that waits for one in vain. */
export function whyNoWeight(journal: readonly Entry[]): string {
  return linksOf(journal).at(-1) === 'connected'
    ? 'the scale is connected but sends nothing'
    : 'the scale is not connected';
}

function timesWithin(
  readings: readonly Reading[],
  from: number,
  to: number,
): number[] {
  return readings.map(({ at }) => at).filter((at) => at >= from && at <= to);
}

function gaps(times: readonly number[]): number[] {
  return times.slice(1).map((at, i) => at - times[i]);
}
