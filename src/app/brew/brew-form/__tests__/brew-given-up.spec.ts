import { shotWith } from '../../../../stores/brews/__tests__/played-brew';
import { HeldBrew } from './held-brew';

const espressoBrew = () => new HeldBrew({ by: 'method', method: 'espresso' });

describe('a brew that is given up for a new one', () => {
  it('comes back with the shot that lay there', () => {
    const brew = espressoBrew();
    brew.brews({ beverage: 34 });
    brew.editor.type('tds', '9,5');

    brew.editor.beginAnew();
    expect(brew.session.state().phase).toBe('before');
    expect(brew.texts('brew_beverage_quantity', 'tds')).toEqual(['', '']);

    expect(brew.editor.takeBack('anew')).toBeTrue();
    expect(brew.session.state().phase).toBe('done');
    expect(brew.texts('brew_beverage_quantity', 'tds')).toEqual(['34', '9,5']);

    brew.session.reset();
    expect(brew.undoesReset()).toBeTrue();
    expect(brew.text('brew_beverage_quantity')).toBe('34');
  });

  it('comes back without the shot that the new one has taken over since', () => {
    const brew = espressoBrew();
    brew.editor.type('brew_time', '12');
    brew.editor.beginAnew();
    brew.editor.takeShot({
      source: 'METICULOUS',
      id: 7,
      timestamp: 1_700_000_000,
      profile: 'Blooming',
      flow: shotWith({}).flow,
      ms: 31_250,
      beverageQuantity: 36.2,
      grindWeight: 19,
    });
    expect(brew.text('brew_beverage_quantity')).toBe('36,2');

    brew.editor.takeBack('anew');

    expect(brew.session.state().phase).toBe('before');
    expect(
      brew.texts('grind_weight', 'brew_time', 'brew_beverage_quantity'),
    ).toEqual(['18', '0:12,0', '']);
    expect(brew.state.entry().at).toBeUndefined();
  });
});
