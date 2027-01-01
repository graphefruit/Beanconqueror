import { omit, pick } from 'lodash';

import { Brew } from '../../../classes/brew/brew';
import { DRAFT_KEYS, EMPTY_VALUES } from '../brew-draft';

describe('the fields of a brew draft', () => {
  it('are empty as those of a new brew, which has no target at all', () => {
    const inBrew = omit(EMPTY_VALUES, DRAFT_KEYS.target_weight);

    expect(pick(new Brew(), Object.keys(EMPTY_VALUES))).toEqual(inBrew);
  });

  it('store every value once, and none that has no empty one but parts and burrs', () => {
    const keys = Object.values(DRAFT_KEYS).flat();

    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.filter((key) => !(key in EMPTY_VALUES))).toEqual([
      'bean_parts',
      'mill_burr',
    ]);
  });
});
