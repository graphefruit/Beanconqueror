import type { BrewBarAction } from '../../../interfaces/brew/brew-bar';
import { sessionActionOf } from '../../../stores/brews/brew-bar-rules';
import type { Told } from './told';

/** What a key of the bar tells; undefined for one that only the bar of the older form has. */
export function keyTold(key: BrewBarAction): Told | undefined {
  const action = sessionActionOf(key);
  if (action) {
    return { do: 'press', action };
  }
  switch (key) {
    case 'save':
      return { do: 'save' };
    case 'import':
      return { do: 'open', sheet: 'import' };
    default:
      return undefined;
  }
}
