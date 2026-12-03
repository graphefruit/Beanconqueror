import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { JSONReport, JSONReportSuite } from '@playwright/test/reporter';

/**
 * Prints the PWTEST_SHARD_WEIGHTS of one job group of the CI matrix from the test durations of
 * its shards, e.g. for the Chromium shards in Berlin time:
 *
 *   gh run download <run> -p 'e2e-durations-chromium-berlin-*' -D durations
 *   node e2e/tools/shard-weights.ts 4 durations
 *
 * Playwright cuts the shards by test count in run order; the weights are the counts that give
 * every shard about the same test time. A file in serial mode moves as a whole with its first
 * test, so its shard can end up a little longer.
 */

interface TimedTest {
  project: number;
  file: string;
  /** Line, column and first appearance of each describe block and of the test itself. */
  position: number[];
  duration: number;
}

/** Playwright reads the test folder sorted by name, one folder level at a time. */
function compareFiles(a: string, b: string): number {
  const left = a.split('/');
  const right = b.split('/');
  for (let i = 0; i < Math.min(left.length, right.length); i++) {
    const order = left[i].localeCompare(right[i]);
    if (order !== 0) {
      return order;
    }
  }
  return left.length - right.length;
}

function comparePositions(a: readonly number[], b: readonly number[]): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a[i] !== b[i]) {
      return a[i] - b[i];
    }
  }
  return a.length - b.length;
}

/**
 * The tests of the shard reports of one job group, given in shard order, in the order Playwright
 * cuts them: by project, file and place in the file. The describe blocks of a loop share their
 * lines; the shard order tells which came first.
 */
export function testsInRunOrder(reports: readonly JSONReport[]): TimedTest[] {
  const projects = reports[0]?.config.projects.map(({ name }) => name) ?? [];
  const seen = new Map<string, number>();
  const tests: TimedTest[] = [];
  const visit = (suite: JSONReportSuite, path: string, position: number[]) => {
    for (const spec of suite.specs) {
      for (const test of spec.tests) {
        // Playwright gives skipped tests no place in a shard.
        if (test.expectedStatus === 'skipped') {
          continue;
        }
        tests.push({
          project: projects.indexOf(test.projectName),
          file: spec.file,
          position: [...position, spec.line, spec.column, 0],
          duration: test.results.reduce(
            (sum, { duration }) => sum + duration,
            0,
          ),
        });
      }
    }
    for (const child of suite.suites ?? []) {
      const childPath = `${path}\0${child.title}`;
      if (!seen.has(childPath)) {
        seen.set(childPath, seen.size);
      }
      const order = seen.get(childPath) ?? 0;
      visit(child, childPath, [...position, child.line, child.column, order]);
    }
  };
  for (const report of reports) {
    for (const file of report.suites) {
      visit(file, file.file, []);
    }
  }
  return tests.sort(
    (a, b) =>
      a.project - b.project ||
      compareFiles(a.file, b.file) ||
      comparePositions(a.position, b.position),
  );
}

/** Test counts per shard: each cut lies after the test that ends nearest to its even share. */
export function shardWeights(
  durations: readonly number[],
  shards: number,
): number[] {
  const total = durations.reduce((sum, duration) => sum + duration, 0);
  const ends: number[] = [];
  let sum = 0;
  for (const duration of durations) {
    ends.push((sum += duration));
  }
  const cuts = [0];
  for (let shard = 1; shard < shards; shard++) {
    const share = (total * shard) / shards;
    let cut = ends.findIndex((end) => end >= share) + 1;
    if (cut > 1 && share - ends[cut - 2] < ends[cut - 1] - share) {
      cut--;
    }
    // Every shard keeps a test: an empty one fails with "No tests found".
    const lowest = cuts[shard - 1] + 1;
    const highest = durations.length - (shards - shard);
    cuts.push(Math.min(Math.max(cut, lowest), highest));
  }
  cuts.push(durations.length);
  return cuts.slice(1).map((cut, shard) => cut - cuts[shard]);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [shards, folder] = process.argv.slice(2);
  // One folder per artifact; their names end with the job index, so they sort in shard order.
  const reports = readdirSync(folder)
    .sort()
    .map(
      (artifact) =>
        JSON.parse(
          readFileSync(join(folder, artifact, 'test-durations.json'), 'utf8'),
        ) as JSONReport,
    );
  const tests = testsInRunOrder(reports);
  const weights = shardWeights(
    tests.map(({ duration }) => duration),
    Number(shards),
  );
  console.log(weights.join(':'));
}
