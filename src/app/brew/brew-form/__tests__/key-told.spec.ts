import type { BrewBarAction } from '../../../../interfaces/brew/brew-bar';
import { keyTold } from '../key-told';
import type { Told } from '../told';

describe('what a key of the bar tells', () => {
  const CASES: readonly (readonly [BrewBarAction, Told | undefined])[] = [
    ['start', { do: 'press', action: 'start' }],
    ['finish', { do: 'press', action: 'finish' }],
    ['drip', { do: 'press', action: 'firstDrip' }],
    ['save', { do: 'save' }],
    ['import', { do: 'open', sheet: 'import' }],
    ['rate', undefined],
  ];
  for (const [key, told] of CASES) {
    it(`is ${told ? told.do : 'nothing'} for "${key}"`, () => {
      expect(keyTold(key)).toEqual(told);
    });
  }
});
