import assert from 'node:assert/strict';
import { test } from 'node:test';

import { compare, type ElementMeasure } from './compare.ts';

const ROW: ElementMeasure = {
  x: 16,
  y: 120,
  width: 288,
  height: 56,
  paddingTop: 8,
  paddingRight: 16,
  paddingBottom: 8,
  paddingLeft: 16,
  gapAfter: 0,
  fontSize: 15,
  fontWeight: '400',
  color: 'rgb(33, 25, 20)',
  background: 'rgb(255, 255, 255)',
};

test('the same measures differ in nothing', () => {
  assert.deepEqual(compare({ row: ROW }, { row: { ...ROW } }), []);
});

test('lengths within the tolerance are equal, beyond it they differ', () => {
  const frame = { row: { ...ROW, height: 58, paddingLeft: 12.5, gapAfter: 3 } };
  assert.deepEqual(compare({ row: ROW }, frame), [
    { element: 'row', property: 'paddingLeft', app: 16, frame: 12.5 },
    { element: 'row', property: 'gapAfter', app: 0, frame: 3 },
  ]);
  assert.deepEqual(compare({ row: ROW }, frame, 4), []);
});

test('another weight or colour is a difference', () => {
  const frame = {
    row: { ...ROW, fontWeight: '600', background: 'rgb(245, 240, 234)' },
  };
  assert.deepEqual(compare({ row: ROW }, frame), [
    { element: 'row', property: 'fontWeight', app: '400', frame: '600' },
    {
      element: 'row',
      property: 'background',
      app: 'rgb(255, 255, 255)',
      frame: 'rgb(245, 240, 234)',
    },
  ]);
});

test('colours a rounding step apart are the same', () => {
  const app = { row: { ...ROW, color: 'rgba(33, 25, 20, 1)' } };
  assert.deepEqual(
    compare(app, { row: { ...ROW, color: 'rgb(34, 24, 21)' } }),
    [],
  );
  assert.deepEqual(
    compare(app, { row: { ...ROW, color: 'rgba(33, 25, 20, 0.5)' } }),
    [
      {
        element: 'row',
        property: 'color',
        app: 'rgba(33, 25, 20, 1)',
        frame: 'rgba(33, 25, 20, 0.5)',
      },
    ],
  );
});

test('a last child against a gap is a difference', () => {
  assert.deepEqual(compare({ row: { ...ROW, gapAfter: null } }, { row: ROW }), [
    { element: 'row', property: 'gapAfter', app: null, frame: 0 },
  ]);
});

test('an element only one side shows is reported once', () => {
  assert.deepEqual(compare({ row: ROW, chip: null }, { row: ROW }), []);
  assert.deepEqual(compare({ row: ROW }, { row: ROW, search: ROW }), [
    { element: 'search', property: 'present', app: 'missing', frame: 'shown' },
  ]);
  assert.deepEqual(compare({ row: null }, { row: ROW }), [
    { element: 'row', property: 'present', app: 'missing', frame: 'shown' },
  ]);
});
