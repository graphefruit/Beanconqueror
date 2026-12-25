import type { IBrew } from '../../../interfaces/brew/iBrew';
import type { BrewWay } from '../brew-entry-open-rules';
import { resetText } from '../reset-text-rules';
import { ChoosingBrew } from './choosing-brew';
import { brewAt, BREWS, kitchen } from './kitchen-to-brew-in';

const MADE = brewAt(50, {
  ...BREWS[2],
  grind_size: '14.5',
  mill_timer: 8,
});

describe('the message of a shot that was thrown away', () => {
  /** What it says once somebody has put something right after the shot. */
  const after = (
    corrects: (brew: ChoosingBrew) => ChoosingBrew,
    way: BrewWay = { by: 'method', method: 'espresso' },
  ) => {
    const brew = new ChoosingBrew(way, kitchen({ brews: [MADE] }));
    corrects(way.by === 'edit' ? brew : brew.brews({ beverage: 36 }));
    const before = brew.moment();
    return resetText(before, brew.resets().after);
  };

  it('says that the measurements are gone, and that nothing else is', () => {
    expect(after((brew) => brew)).toEqual({
      key: 'BREW_RESET.DONE',
      params: {},
    });
    // What somebody has typed for the next try stays, whatever grinder it was for.
    expect(
      after((brew) =>
        brew
          .types('grind_size', '15')
          .types('mill_timer', '0:09')
          .mill('comandante'),
      ).key,
    ).toBe('BREW_RESET.DONE');
  });

  it('names the grind settings that went with the grinder which was put right', () => {
    expect(after((brew) => brew.mill('comandante'))).toEqual({
      key: 'BREW_RESET.DONE_CLEARED_FOR',
      params: { names: 'Mahlgrad 14.5 und Mühlen Timer 0:08', mill: 'niche' },
    });
  });

  it('names no grinder for one that was only ground for another method', () => {
    expect(after((brew) => brew.method('v60'))).toEqual({
      key: 'BREW_RESET.DONE_CLEARED',
      params: { names: 'Mahlgrad 14.5' },
    });
  });

  it('says of a stored brew that it can be recorded anew', () => {
    const edit: BrewWay = { by: 'edit', brew: MADE as unknown as IBrew };
    expect(after((brew) => brew, edit)).toEqual({
      key: 'BREW_RESET.ANEW',
      params: {},
    });
  });
});
