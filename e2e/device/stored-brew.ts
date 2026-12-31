import type { Page } from '@playwright/test';

import { storedBrews } from '../support/brew-list';
import type { SyntheticBrew } from '../support/synthetic-data';
import type { Reading } from './scale-evaluation';

/** A brew as it lies on the phone: its entry in the database and its graph from the file. */
export interface StoredBrew {
  readonly entry: SyntheticBrew;
  readonly weights: Reading[];
  /** The weights as the scale smooths them, which the flow is worked out from. */
  readonly smoothed: Reading[];
  /** Seconds that each pause took. */
  readonly pauses: number[];
}

/** The brew that was saved last. */
export async function lastBrew(page: Page): Promise<StoredBrew> {
  const entry = (await storedBrews(page)).at(-1);
  if (!entry?.flow_profile) {
    throw new Error('The last brew was stored without a graph');
  }
  return { entry, ...(await page.evaluate(readGraph, entry.flow_profile)) };
}

/** Runs in the page. */
async function readGraph(path: string): Promise<Omit<StoredBrew, 'entry'>> {
  const { Capacitor } = window as unknown as {
    Capacitor: {
      nativePromise(
        plugin: string,
        method: string,
        options: object,
      ): Promise<{ data: string }>;
    };
  };
  const file = await Capacitor.nativePromise('Filesystem', 'readFile', {
    path,
    directory: 'DATA',
    encoding: 'utf8',
  });
  const graph = JSON.parse(file.data) as {
    weight: {
      timestamp: string;
      actual_weight: number;
      actual_smoothed_weight: number;
    }[];
    pauses?: { duration: number }[];
  };
  // The graph has times of the day only; one that is still to come was yesterday's.
  const now = Date.now();
  const timeOf = (timestamp: string) => {
    const [h, min, s] = timestamp.split(':').map(Number);
    const at = new Date(now).setHours(h, min, 0, Math.round(s * 1000));
    return at > now ? at - 24 * 3_600_000 : at;
  };
  const series = (of: 'actual_weight' | 'actual_smoothed_weight') =>
    graph.weight.map((each) => ({
      at: timeOf(each.timestamp),
      grams: each[of],
    }));
  return {
    weights: series('actual_weight'),
    smoothed: series('actual_smoothed_weight'),
    pauses: (graph.pauses ?? []).map(({ duration }) => duration),
  };
}
