import moment from 'moment';

/**
 * The numbers of the barista statistics, as pure functions of store data with
 * the time as a parameter. Every function goes through the shots once, so the
 * statistics stay fast with tens of thousands of shots.
 */

export interface StatsShot {
  readonly desired_beverage_quantity: number;
  readonly brew_beverage_quantity: number;
  readonly water_volume_intake: number;
  readonly brew_time: number;
  readonly pressure_profile: string;
  readonly config: { readonly unix_timestamp: number };
}

export type StatsSegment = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'ALL_TIME';

/** The charts of the barista statistics, each a card of the statistics. */
export type BaristaCardId =
  'barista.accuracy' | 'barista.timeline' | 'barista.averages';

export interface ShotTotals {
  readonly count: number;
  /** Mean distance between the weight aimed at and the weight in the cup. */
  readonly averageOffset: number;
  /** Percent of the shots within 0.5 g of the weight aimed at. */
  readonly hitRate: number;
  readonly waterIntake: number;
  readonly liquidProduced: number;
  readonly averageTime: number;
}

/** Shots per accuracy: perfect, excellent, good, miss. */
export type AccuracyCounts = readonly [number, number, number, number];

/** The shots of one pressure profile per time bucket. */
export interface ProfileCounts {
  readonly profile: string;
  readonly counts: readonly number[];
  readonly total: number;
  /** The bucket with the most shots, the first of equal ones. */
  readonly top: number;
}

/** Shots per pressure profile and time bucket of the window. */
export interface ProfileTimeline {
  /** Start of each bucket, in unix seconds. */
  readonly at: readonly number[];
  /** The profiles with shots in the buckets. */
  readonly profiles: readonly ProfileCounts[];
  readonly total: number;
}

/**
 * The ratios of the profiles from low to high, by their index; profiles
 * without a ratio are left out. `same` when every profile has one and all
 * are equal; `none` when there are fewer than two different ones.
 */
export type RatioSpan =
  | { readonly kind: 'none' }
  | { readonly kind: 'same'; readonly ratio: number }
  | { readonly kind: 'span'; readonly low: number; readonly high: number };

/** Per pressure profile: mean water, mean beverage and their ratio. */
export interface ProfileAverages {
  readonly profiles: readonly string[];
  readonly water: readonly number[];
  readonly beverage: readonly number[];
  /** Water per beverage; 0 where water or beverage is missing. */
  readonly ratio: readonly number[];
  readonly span: RatioSpan;
}

export interface WindowStats {
  /** The shots of the current day, week or month, or all of them. */
  readonly totals: ShotTotals;
  readonly accuracy: AccuracyCounts;
  /** The charts cover 14 days, 8 weeks, 6 months, or all months. */
  readonly timeline: ProfileTimeline;
  readonly averages: ProfileAverages;
}

const STANDARD_PROFILES = ['P1', 'P2', 'P3', 'M'];

function offset(shot: StatsShot): number {
  return Math.abs(shot.desired_beverage_quantity - shot.brew_beverage_quantity);
}

export function shotTotals(shots: readonly StatsShot[]): ShotTotals {
  const count = shots.length;
  if (count === 0) {
    return {
      count,
      averageOffset: 0,
      hitRate: 0,
      waterIntake: 0,
      liquidProduced: 0,
      averageTime: 0,
    };
  }
  let offsetSum = 0;
  let hits = 0;
  let water = 0;
  let liquid = 0;
  let time = 0;
  for (const shot of shots) {
    const distance = offset(shot);
    offsetSum += distance;
    if (distance <= 0.5) {
      hits++;
    }
    water += shot.water_volume_intake || 0;
    liquid += shot.brew_beverage_quantity || 0;
    time += shot.brew_time || 0;
  }
  return {
    count,
    averageOffset: offsetSum / count,
    hitRate: (hits / count) * 100,
    waterIntake: water,
    liquidProduced: liquid,
    averageTime: time / count,
  };
}

export function accuracyCounts(shots: readonly StatsShot[]): AccuracyCounts {
  const counts: [number, number, number, number] = [0, 0, 0, 0];
  for (const shot of shots) {
    const distance = offset(shot);
    const bucket =
      distance <= 0.2 ? 0 : distance <= 0.5 ? 1 : distance <= 1.0 ? 2 : 3;
    counts[bucket]++;
  }
  return counts;
}

/** The profiles of the shots: P1, P2, P3 and M first, the others as they come. */
function profilesOf(shots: readonly StatsShot[]): string[] {
  const found = new Set<string>();
  for (const shot of shots) {
    if (shot.pressure_profile) {
      found.add(shot.pressure_profile);
    }
  }
  return [
    ...STANDARD_PROFILES.filter((profile) => found.has(profile)),
    ...[...found].filter((profile) => !STANDARD_PROFILES.includes(profile)),
  ];
}

export function ratioSpan(ratios: readonly number[]): RatioSpan {
  const known = ratios.flatMap((ratio, index) => (ratio > 0 ? [index] : []));
  if (known.length === 0) {
    return { kind: 'none' };
  }
  let low = known[0];
  let high = known[0];
  for (const index of known) {
    low = ratios[index] < ratios[low] ? index : low;
    high = ratios[index] > ratios[high] ? index : high;
  }
  if (ratios[low] !== ratios[high]) {
    return { kind: 'span', low, high };
  }
  return known.length === ratios.length && ratios.length > 1
    ? { kind: 'same', ratio: ratios[low] }
    : { kind: 'none' };
}

export function profileAverages(shots: readonly StatsShot[]): ProfileAverages {
  const sums = new Map<string, { n: number; water: number; liquid: number }>();
  for (const shot of shots) {
    const sum = sums.get(shot.pressure_profile) ?? {
      n: 0,
      water: 0,
      liquid: 0,
    };
    sum.n++;
    sum.water += shot.water_volume_intake || 0;
    sum.liquid += shot.brew_beverage_quantity || 0;
    sums.set(shot.pressure_profile, sum);
  }
  const profiles = profilesOf(shots);
  const rows = profiles.map(
    (profile) => sums.get(profile) ?? { n: 1, water: 0, liquid: 0 },
  );
  const ratio = rows.map((row) =>
    row.liquid > 0 ? Math.round((row.water / row.liquid) * 100) / 100 : 0,
  );
  return {
    profiles,
    water: rows.map((row) => Math.round((row.water / row.n) * 10) / 10),
    beverage: rows.map((row) => Math.round((row.liquid / row.n) * 10) / 10),
    ratio,
    span: ratioSpan(ratio),
  };
}

/** Start of each bucket and, last, the end of the window, in unix seconds. */
function bucketBounds(
  segment: StatsSegment,
  start: moment.Moment,
  now: moment.Moment,
): number[] {
  const [unit, count]: [moment.unitOfTime.DurationConstructor, number] =
    segment === 'DAILY'
      ? ['days', 14]
      : segment === 'WEEKLY'
        ? ['weeks', 8]
        : [
            'months',
            segment === 'MONTHLY'
              ? 6
              : moment(now).startOf('month').diff(start, 'months') + 1,
          ];
  const bounds: number[] = [];
  for (let i = 0; count > 0 && i <= count; i++) {
    bounds.push(moment(start).add(i, unit).unix());
  }
  return bounds;
}

/** The bucket of a time, or -1 outside the window. */
function bucketOf(bounds: readonly number[], at: number): number {
  if (
    bounds.length === 0 ||
    at < bounds[0] ||
    at >= bounds[bounds.length - 1]
  ) {
    return -1;
  }
  let low = 0;
  let high = bounds.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (at >= bounds[middle]) {
      low = middle;
    } else {
      high = middle;
    }
  }
  return low;
}

export function profileTimeline(
  shots: readonly StatsShot[],
  segment: StatsSegment,
  start: moment.Moment,
  now: moment.Moment,
): ProfileTimeline {
  const bounds = bucketBounds(segment, start, now);
  const at = bounds.slice(0, -1);
  const counts = new Map<string, number[]>(
    profilesOf(shots).map((profile) => [profile, at.map(() => 0)]),
  );
  for (const shot of shots) {
    const row = counts.get(shot.pressure_profile);
    const bucket = bucketOf(bounds, shot.config.unix_timestamp);
    if (row && bucket >= 0) {
      row[bucket]++;
    }
  }
  const profiles = [...counts]
    .map(([profile, row]) => ({
      profile,
      counts: row,
      total: row.reduce((sum, count) => sum + count, 0),
      top: row.indexOf(Math.max(...row)),
    }))
    .filter((row) => row.total > 0);
  return {
    at,
    profiles,
    total: profiles.reduce((sum, row) => sum + row.total, 0),
  };
}

/** Where the charts of a segment begin; all time begins with the oldest shot's month. */
function chartStart(
  segment: StatsSegment,
  shots: readonly StatsShot[],
  now: moment.Moment,
): moment.Moment {
  switch (segment) {
    case 'DAILY':
      return moment(now).subtract(13, 'days').startOf('day');
    case 'WEEKLY':
      return moment(now).subtract(7, 'weeks').startOf('isoWeek');
    case 'MONTHLY':
      return moment(now).subtract(5, 'months').startOf('month');
    default: {
      let oldest = shots[0].config.unix_timestamp;
      for (const shot of shots) {
        oldest = Math.min(oldest, shot.config.unix_timestamp);
      }
      return moment.unix(oldest).startOf('month');
    }
  }
}

/** Where the numbers of a segment begin: the current day, week or month. */
function totalsStart(segment: StatsSegment, now: moment.Moment): number {
  switch (segment) {
    case 'DAILY':
      return moment(now).startOf('day').unix();
    case 'WEEKLY':
      return moment(now).startOf('isoWeek').unix();
    case 'MONTHLY':
      return moment(now).startOf('month').unix();
    default:
      return -Infinity;
  }
}

/** The numbers and charts of one time window at `now` (unix milliseconds). */
export function windowStats(
  shots: readonly StatsShot[],
  segment: StatsSegment,
  now: number,
): WindowStats {
  if (shots.length === 0) {
    return {
      totals: shotTotals([]),
      accuracy: [0, 0, 0, 0],
      timeline: { at: [], profiles: [], total: 0 },
      averages: profileAverages([]),
    };
  }
  const at = moment(now);
  const start = chartStart(segment, shots, at);
  const fromChart = segment === 'ALL_TIME' ? -Infinity : start.unix();
  const fromTotals = totalsStart(segment, at);
  const charted = shots.filter(
    (shot) => shot.config.unix_timestamp >= fromChart,
  );
  const counted = shots.filter(
    (shot) => shot.config.unix_timestamp >= fromTotals,
  );
  return {
    totals: shotTotals(counted),
    accuracy: accuracyCounts(counted),
    timeline: profileTimeline(charted, segment, start, at),
    averages: profileAverages(charted),
  };
}
