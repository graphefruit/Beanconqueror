import assert from 'node:assert/strict';
import { test } from 'node:test';

import { countEagerComponents } from '../count-eager-components.mjs';

const RULE = '@angular-eslint/prefer-on-push-component-change-detection';

test('sums the suppressed OnPush errors and ignores other rules', () => {
  assert.equal(
    countEagerComponents({
      'a.component.ts': { [RULE]: { count: 1 }, 'no-var': { count: 4 } },
      'b.component.ts': { [RULE]: { count: 2 } },
      'c.service.ts': { 'no-empty': { count: 3 } },
    }),
    3,
  );
});

test('is zero when no component is suppressed', () => {
  assert.equal(countEagerComponents({}), 0);
});
