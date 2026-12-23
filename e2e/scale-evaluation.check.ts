import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  brewedReadings,
  brewedSeconds,
  connecting,
  lastAtZero,
  longestSilence,
  recordingFaults,
  startAfterWeight,
  stepsOf,
  stream,
  whyNoWeight,
  type Entry,
  type Reading,
} from './device/scale-evaluation.ts';

/** Readings of 0.0 g, 0.5 g, 1.0 g … every 150 ms. */
const POUR: readonly Reading[] = [0, 1, 2, 3, 4].map((i) => ({
  at: 1_000 + i * 150,
  grams: i * 0.5,
}));
/** The same in the graph of a brew, which the app dates a moment later. */
const STORED = POUR.map(({ at, grams }) => ({ at: at + 3, grams }));
const storedBut = (index: number, change: (entry: Reading) => Reading[]) =>
  STORED.flatMap((entry, i) => (i === index ? change(entry) : [entry]));

describe('a stored brew', () => {
  test('has no fault when each reading is in it', () => {
    assert.deepEqual(recordingFaults(POUR, STORED), []);
  });

  test('is stored in tenths of a gram', () => {
    assert.deepEqual(
      recordingFaults([{ at: 0, grams: 1.26 }], [{ at: 0, grams: 1.3 }]),
      [],
    );
  });

  test('lacks a reading', () => {
    assert.deepEqual(
      recordingFaults(
        POUR,
        storedBut(2, () => []),
      ),
      ['after 300 ms: 1 g came, nothing is stored'],
    );
  });

  test('has another weight', () => {
    const other = storedBut(3, ({ at }) => [{ at, grams: 9.7 }]);
    assert.deepEqual(recordingFaults(POUR, other), [
      'after 450 ms: 1.5 g came, 9.7 g is stored',
    ]);
  });

  test('has another time', () => {
    const late = storedBut(4, ({ at, grams }) => [{ at: at + 100, grams }]);
    assert.equal(recordingFaults(POUR, late).length, 2);
  });

  test('has a reading twice, or one of before the brew', () => {
    assert.deepEqual(recordingFaults(POUR, [...STORED, STORED[4]]), [
      'after 603 ms: 2 g is stored, but never came',
    ]);
    assert.deepEqual(
      recordingFaults(POUR.slice(1), STORED).map((fault) => fault.slice(-22)),
      ['stored, but never came'],
    );
  });

  test('keeps two readings apart that the radio hands over at once', () => {
    const atOnce = POUR.map((reading) => ({ ...reading, at: 1_000 }));
    assert.deepEqual(recordingFaults(atOnce, atOnce), []);
    assert.equal(recordingFaults(atOnce, atOnce.slice(1)).length > 0, true);
  });

  test('says nothing when no reading came', () => {
    assert.equal(recordingFaults([], []).length, 1);
  });
});

/** What happens at a scale that starts to weigh 5 g while the app waits for a weight. */
const WAIT: readonly Entry[] = [
  { at: 1, link: 'connect' },
  { at: 20, link: 'connected' },
  { at: 30, grams: 0 },
  { at: 40, order: 'TARE' },
  { at: 50, grams: 0.1 },
  { at: 60, grams: 5 },
  { at: 61, order: 'START' },
  { at: 70, grams: 5.1 },
  { at: 80, order: 'STOP' },
  { at: 90, grams: 5.2 },
];

describe('what happened at the scale', () => {
  test('is part of a brew between its start and its stop', () => {
    assert.deepEqual(brewedReadings(WAIT), [{ at: 70, grams: 5.1 }]);
    const again: Entry[] = [
      { at: 100, order: 'START' },
      { at: 110, grams: 6 },
    ];
    assert.deepEqual(
      brewedReadings([...WAIT, ...again]).map(({ at }) => at),
      [70, 110],
    );
  });

  test('takes as long as the clock of the brew ran, without the pause', () => {
    assert.equal(brewedSeconds(WAIT), 0.019);
    const again: Entry[] = [
      { at: 5_000, order: 'START' },
      { at: 7_000, order: 'STOP' },
      { at: 9_000, order: 'STOP' },
    ];
    assert.equal(brewedSeconds([...WAIT, ...again]), 2.019);
    assert.equal(brewedSeconds(WAIT.slice(0, 8)), NaN);
  });

  test('is told in the order in which it happened', () => {
    assert.deepEqual(stepsOf(WAIT), [
      'connect',
      'connected',
      'TARE',
      'START',
      'STOP',
    ]);
  });

  test('tells how long after the first weight a brew began', () => {
    assert.equal(startAfterWeight(WAIT, 2), 1);
    const late: Entry[] = [...WAIT.slice(0, 6), { at: 400, order: 'START' }];
    assert.equal(startAfterWeight(late, 2), 340);
  });

  test('tells a start with a weight from one without', () => {
    assert.equal(startAfterWeight(WAIT, 5.1), undefined);
    assert.equal(startAfterWeight(WAIT, 50), undefined);
    assert.equal(startAfterWeight(WAIT.slice(0, 5), 2), undefined);
    assert.equal(startAfterWeight(WAIT.slice(0, 6), 2), undefined);
  });

  test('tells how long the connection and the first weight took', () => {
    assert.deepEqual(connecting(WAIT, 1), {
      connectedAfterMs: 19,
      firstReadingAfterMs: 29,
    });
    assert.deepEqual(connecting(WAIT, 25), {
      connectedAfterMs: undefined,
      firstReadingAfterMs: undefined,
    });
  });
});

describe('a scale that is waited for in vain', () => {
  test('is connected but silent', () => {
    assert.equal(
      whyNoWeight(WAIT.slice(0, 2)),
      'the scale is connected but sends nothing',
    );
  });

  test('is not connected, or not any more', () => {
    const away = 'the scale is not connected';
    assert.equal(whyNoWeight([]), away);
    assert.equal(whyNoWeight(WAIT.slice(0, 1)), away);
    assert.equal(
      whyNoWeight([...WAIT.slice(0, 2), { at: 25, link: 'lost' }]),
      away,
    );
  });
});

describe('the readings of a stretch', () => {
  test('are at zero only once nothing else comes after them', () => {
    const shown = (...grams: number[]) =>
      lastAtZero(grams.map((each, i) => ({ at: i, grams: each }))).length;
    assert.equal(shown(120, 0, 120, 120, 0.1, 0, -0.1), 3);
    assert.equal(shown(120, 0, 120), 0);
    assert.equal(shown(0, 0), 2);
  });

  test('are silent also before the first one and after the last', () => {
    assert.equal(longestSilence(POUR, 1_000, 1_600), 150);
    assert.equal(longestSilence(POUR, 600, 1_600), 400);
    assert.equal(longestSilence(POUR, 1_000, 2_600), 1_000);
    assert.equal(longestSilence([], 1_000, 16_000), 15_000);
  });

  test('are counted with their gaps', () => {
    const { perSecond, medianGapMs, highestGrams } = stream(POUR, 1_000, 2_000);
    assert.deepEqual([perSecond, medianGapMs, highestGrams], [5, 150, 2]);
  });
});
