import { PreparationDeviceType } from '../../../../enums/preparationDevice/preparationDeviceType';
import type { BrewEntry } from '../../../../stores/brews/brew-entry';
import type { MachineFacts } from '../../machines/machine-face';
import { machineView } from '../machine-view';

const FACTS: MachineFacts = {
  connected: true,
  isGone: false,
  isWeighed: true,
  hasFirstDrip: true,
};
const WORDS = { t: (key: string) => key, language: 'en' };

describe('what the machine of a brew shows in the form', () => {
  it('is nothing for a brew without one', () => {
    expect(machineView({}, FACTS, WORDS)).toEqual({});
  });

  it('is what its face gives, each only where that has it', () => {
    const machine = {
      type: PreparationDeviceType.SANREMO_YOU,
      params: {},
    } as BrewEntry['machine'];

    const view = machineView({ machine }, FACTS, WORDS);

    expect(Object.values(view).every((part) => part !== undefined)).toBeTrue();
  });
});
