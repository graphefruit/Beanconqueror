import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  contractViolations,
  type ScreenFacts,
} from './support/a11y-contract-rules.ts';

const KEPT: ScreenFacts = {
  h1: ['Grinders'],
  items: [{ name: 'Hand grinder', listItems: 1, menus: 1 }],
  chips: [
    { name: 'Scale', role: null, focusable: false },
    { name: 'Weight', role: 'button', focusable: true },
  ],
  expandables: [{ name: 'Beans of the group', role: 'button' }],
};

const contract = { heading: 'Grinders', items: ['Hand grinder'] };

function violations(facts: Partial<ScreenFacts>): string[] {
  return contractViolations({ ...KEPT, ...facts }, contract);
}

describe('screen contract', () => {
  test('a screen that keeps it has no violations', () => {
    assert.deepEqual(violations({}), []);
  });

  test('wants exactly one level-1 heading with the screen name', () => {
    assert.match(violations({ h1: [] })[0], /One level-1 heading/);
    assert.equal(violations({ h1: ['Grinders', 'Grinders'] }).length, 1);
    assert.equal(violations({ h1: ['Water'] }).length, 1);
  });

  test('wants each entry as a listitem of a list with its menu', () => {
    assert.deepEqual(
      violations({ items: [{ name: 'Hand grinder', listItems: 0, menus: 1 }] }),
      ['"Hand grinder" is not one listitem of a list'],
    );
    assert.deepEqual(
      violations({ items: [{ name: 'Hand grinder', listItems: 1, menus: 0 }] }),
      ['"Hand grinder" has no button "More actions for Hand grinder"'],
    );
    assert.equal(violations({ items: [] }).length, 2);
  });

  test('wants a chip that can be used to be a named button', () => {
    assert.deepEqual(
      violations({ chips: [{ name: 'Weight', role: null, focusable: true }] }),
      ['Chip "Weight" can be focused but is no button'],
    );
    assert.deepEqual(
      violations({
        chips: [{ name: 'Weight', role: 'button', focusable: false }],
      }),
      ['Chip button "Weight" cannot be reached with Tab'],
    );
    assert.deepEqual(
      violations({ chips: [{ name: '', role: 'button', focusable: true }] }),
      ['Chip with role button has no name'],
    );
  });

  test('wants what opens and closes to be a button', () => {
    assert.deepEqual(
      violations({ expandables: [{ name: 'Details', role: 'region' }] }),
      ['"Details" opens and closes but is a region, not a button'],
    );
  });
});
