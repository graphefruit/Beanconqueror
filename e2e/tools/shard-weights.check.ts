import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import type { JSONReport, JSONReportSuite } from '@playwright/test/reporter';

import { shardWeights, testsInRunOrder } from './shard-weights.ts';

type Test = [line: number, project: string, duration: number, status?: string];

function file(name: string, tests: Test[], suites: JSONReportSuite[] = []) {
  return {
    title: name,
    file: name,
    line: 0,
    column: 0,
    suites,
    specs: tests.map(([line, projectName, duration, status = 'passed']) => ({
      title: `line ${line}`,
      ok: true,
      tags: [],
      id: `${name}-${line}`,
      file: name,
      line,
      column: 3,
      tests: [
        {
          projectName,
          projectId: projectName,
          expectedStatus: status,
          status: status === 'skipped' ? 'skipped' : 'expected',
          timeout: 30_000,
          annotations: [],
          results: status === 'skipped' ? [] : [{ duration }],
        },
      ],
    })),
  } as unknown as JSONReportSuite;
}

function report(...suites: JSONReportSuite[]): JSONReport {
  return {
    config: { projects: [{ name: 'phone' }, { name: 'tablet' }] },
    suites,
  } as unknown as JSONReport;
}

describe('testsInRunOrder', () => {
  test('orders by project, then file, then position, as Playwright cuts the shards', () => {
    // Two shard reports, each with a part of the tests in its own order.
    const shard1 = report(
      file('b.spec.ts', [[3, 'phone', 30]]),
      file('a.spec.ts', [[9, 'tablet', 90]]),
    );
    const shard2 = report(
      file(
        'a.spec.ts',
        [[2, 'phone', 20]],
        [file('a.spec.ts', [[1, 'phone', 10]])],
      ),
      file('B.spec.ts', [[4, 'phone', 40]]),
    );

    assert.deepEqual(
      testsInRunOrder([shard1, shard2]).map(({ duration }) => duration),
      [10, 20, 30, 40, 90],
    );
  });

  test('keeps the tests of a loop in the order of its describe blocks', () => {
    // `for (const language of ['en', 'de']) test.describe(language, …)`: both blocks share their
    // lines; shard 1 ended inside the German block.
    const block = (title: string, tests: Test[]) => ({
      ...file('a.spec.ts', tests),
      title,
      line: 5,
      column: 3,
    });
    const shard1 = report(
      file(
        'a.spec.ts',
        [],
        [
          block('en', [
            [10, 'phone', 1],
            [20, 'phone', 2],
          ]),
          block('de', [[10, 'phone', 3]]),
        ],
      ),
    );
    const shard2 = report(
      file('a.spec.ts', [], [block('de', [[20, 'phone', 4]])]),
    );

    assert.deepEqual(
      testsInRunOrder([shard1, shard2]).map(({ duration }) => duration),
      [1, 2, 3, 4],
    );
  });

  test('leaves out skipped tests: Playwright does not count them for a shard', () => {
    const tests = testsInRunOrder([
      report(
        file('a.spec.ts', [
          [1, 'phone', 10],
          [2, 'phone', 0, 'skipped'],
        ]),
      ),
    ]);

    assert.deepEqual(
      tests.map(({ duration }) => duration),
      [10],
    );
  });
});

describe('shardWeights', () => {
  test('gives each shard the number of tests that makes the durations even', () => {
    // 100 s in total: one slow test is worth five fast ones.
    assert.deepEqual(shardWeights([10, 10, 10, 10, 10, 50], 2), [5, 1]);
    assert.deepEqual(shardWeights([40, 10, 10, 10, 10, 10, 10], 3), [1, 3, 3]);
  });

  test('cuts at the test that ends nearest to the even share', () => {
    // Even share 50 s: after the third test 45 s, after the fourth 70 s.
    assert.deepEqual(shardWeights([15, 15, 15, 25, 30], 2), [3, 2]);
  });

  test('keeps at least one test in every shard', () => {
    assert.deepEqual(shardWeights([300, 1, 1], 3), [1, 1, 1]);
  });
});
