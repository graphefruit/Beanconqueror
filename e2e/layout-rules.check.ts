import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  atCardEdge,
  clippedTexts,
  misrounded,
  onSeveralLines,
  outsideViewport,
  overflowing,
  overlapping,
  smallTargets,
} from './support/layout-rules.ts';

describe('overflowing', () => {
  test('names boxes whose content is wider, allowing a pixel of rounding', () => {
    assert.deepEqual(
      overflowing([
        { name: 'fits', scrollWidth: 320, clientWidth: 320 },
        { name: 'rounding', scrollWidth: 321, clientWidth: 320 },
        { name: 'wide', scrollWidth: 340, clientWidth: 320 },
      ]),
      ['wide'],
    );
  });
});

describe('outsideViewport', () => {
  test('names elements past either edge with their position', () => {
    assert.deepEqual(
      outsideViewport(
        [
          { name: 'inside', left: 0, right: 320 },
          { name: 'rounding', left: -0.5, right: 320.8 },
          { name: 'start', left: -12, right: 100 },
          { name: 'end', left: 200, right: 352.4 },
        ],
        320,
      ),
      ['start (-12–100)', 'end (200–352)'],
    );
  });
});

describe('clippedTexts', () => {
  const box = (
    name: string,
    contentWidth: number,
    visibleWidth: number,
    ellipsis = false,
  ) => ({ name, contentWidth, visibleWidth, ellipsis });

  test('names cut texts unless an ellipsis is intended', () => {
    assert.deepEqual(
      clippedTexts([
        box('cut', 400, 300),
        box('shortened', 400, 300, true),
        box('rounding', 301, 300),
        box('whole', 300, 300),
      ]),
      ['cut'],
    );
  });
});

describe('smallTargets', () => {
  const target = (
    name: string,
    width: number,
    height: number,
    inline = false,
  ) => ({
    name,
    width,
    height,
    inline,
  });

  test('names controls below the minimum in either direction with their size', () => {
    assert.deepEqual(
      smallTargets(
        [
          target('large', 48, 48),
          target('rounded up', 43.6, 44),
          target('flat', 120, 36),
          target('narrow', 30.2, 48),
        ],
        44,
      ),
      ['flat (120×36)', 'narrow (30×48)'],
    );
  });

  test('passes links in running text and excused controls', () => {
    assert.deepEqual(
      smallTargets(
        [
          target('Impressum', 60, 20, true),
          target('Clear search', 24, 24),
          target('Close', 24, 24),
        ],
        44,
        [{ name: /^Clear search$/, reason: 'part of the larger search field' }],
      ),
      ['Close (24×24)'],
    );
  });
});

describe('atCardEdge', () => {
  test('names row contents too close to either card edge with both distances', () => {
    assert.deepEqual(
      atCardEdge(
        [
          { name: 'inset', start: 16, end: 16 },
          { name: 'rounding', start: 15.6, end: 40 },
          { name: 'start', start: 0, end: 16 },
          { name: 'end', start: 16, end: 1.2 },
        ],
        16,
      ),
      ['start (0/16)', 'end (16/1)'],
    );
  });
});

describe('onSeveralLines', () => {
  test('names texts whose boxes start on different lines, allowing a pixel of rounding', () => {
    assert.deepEqual(
      onSeveralLines([
        { name: 'one line', tops: [10, 10, 10] },
        { name: 'rounding', tops: [10, 10.8] },
        { name: 'broken', tops: [10, 42] },
      ]),
      ['broken (2 boxes)'],
    );
  });
});

describe('misrounded', () => {
  test('names rows of a card whose corners do not follow it, and passes a card of one row', () => {
    assert.deepEqual(
      misrounded([
        { name: 'first', top: true, bottom: false },
        { name: 'middle', top: true, bottom: true },
        { name: 'last', top: false, bottom: true },
      ]),
      ['middle (top/bottom)'],
    );
    assert.deepEqual(
      misrounded([{ name: 'only', top: true, bottom: true }]),
      [],
    );
    assert.deepEqual(
      misrounded([
        { name: 'first', top: false, bottom: false },
        { name: 'last', top: false, bottom: false },
      ]),
      ['first (-/-)', 'last (-/-)'],
    );
  });

  test('wants no row rounded at its top below the heading of the card', () => {
    const rows = [
      { name: 'first', top: false, bottom: false },
      { name: 'last', top: false, bottom: true },
    ];
    assert.deepEqual(misrounded(rows, true), []);
    assert.deepEqual(misrounded(rows), ['first (-/-)']);
  });
});

describe('overlapping', () => {
  test('names boxes lying on each other, allowing half a pixel, not boxes side by side', () => {
    const box = (name: string, left: number, right: number) => ({
      name,
      left,
      right,
      top: 0,
      bottom: 44,
    });
    assert.deepEqual(
      overlapping([
        box('−', 0, 44),
        box('value', 44.4, 120),
        box('✕', 100, 144),
        box('+', 144, 188),
      ]),
      ['value on ✕'],
    );
  });
});
