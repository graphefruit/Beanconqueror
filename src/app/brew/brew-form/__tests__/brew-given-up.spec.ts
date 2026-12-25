import { PreparationDeviceType } from '../../../../enums/preparationDevice/preparationDeviceType';
import {
  brewAt,
  BREWS,
  espresso,
  kitchen,
  v60,
} from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import { shotWith } from '../../../../stores/brews/__tests__/played-brew';
import { newParams } from '../../machines/new-params';
import { HeldBrew } from './held-brew';

const { XENIA, METICULOUS } = PreparationDeviceType;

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

  it('leaves its clocks standing, each at the time that it had', () => {
    const brew = espressoBrew();
    brew.editor.type('mill_timer', '8');
    brew.editor.pressClock('mill_timer', 'start');

    brew.editor.beginAnew();

    expect(brew.state.clocks.running()).toEqual({});
    expect(brew.text('mill_timer')).toBe('');
    expect(brew.state.isBegun()).toBeFalse();

    brew.editor.takeBack('anew');
    expect(brew.text('mill_timer')).toBe('0:08,0');
    expect(brew.state.clocks.running()).toEqual({});
  });

  it('stays as it is while it is under way, and its clocks go on', () => {
    const brew = espressoBrew();
    brew.editor.pressClock('mill_timer', 'start');
    brew.session.start();
    const { uuid } = brew.state.entry();

    brew.editor.beginAnew();

    expect(brew.state.entry().uuid).toBe(uuid);
    expect(Object.keys(brew.state.clocks.running())).toEqual(['mill_timer']);
  });

  it('stays away while the new one is under way', () => {
    const brew = espressoBrew();
    brew.editor.type('note', 'for guests');
    brew.editor.beginAnew();
    const { uuid } = brew.state.entry();

    brew.session.wait('machine');
    expect(brew.editor.takeBack('anew')).toBeFalse();
    expect(brew.state.entry().uuid).toBe(uuid);

    brew.session.reset();
    expect(brew.editor.takeBack('anew')).toBeTrue();
    expect(brew.text('note')).toBe('for guests');
  });

  describe('at a machine', () => {
    const openedAt = (
      type: PreparationDeviceType,
      ...params: readonly object[]
    ) => {
      const method = { connectedPreparationDevice: { type } } as object;
      const brews = params.map((one, at) => ({
        ...brewAt(50 + at, { ...BREWS[2] }),
        preparationDeviceBrew: { type, params: one },
      }));
      return {
        brews,
        stored: kitchen({ methods: [espresso(method), v60()], brews }),
      };
    };
    const chosen = ({ state }: HeldBrew) =>
      state.entry().machine?.params as Record<string, unknown>;
    const scripts = new Map<number, string>([
      [3, 'Long pull'],
      [4, 'Bloom'],
      [5, 'Turbo'],
    ]);
    const SCRIPT = {
      ...newParams(XENIA),
      scriptStartId: 3,
      scriptAtWeightReachedNumber: 36,
    };

    it('comes back with what was chosen there, though the machine has told of itself since', () => {
      const { stored } = openedAt(XENIA, SCRIPT);
      const brew = new HeldBrew({ by: 'method', method: 'espresso' }, stored);
      brew.machine.answers(XENIA, scripts);
      brew.editor.setParams({ ...SCRIPT, scriptStartId: 5 });
      brew.editor.setTarget('41');

      brew.editor.beginAnew();
      expect(chosen(brew)).toEqual(jasmine.objectContaining(SCRIPT));

      brew.editor.takeBack('anew');
      expect(chosen(brew)).toEqual(
        jasmine.objectContaining({
          scriptStartId: 5,
          scriptAtWeightReachedNumber: 41,
        }),
      );
      expect(brew.state.entry().stopFrom).toBe('own');
    });

    it('comes back with a profile that was chosen in place of one that is gone', () => {
      const { stored } = openedAt(METICULOUS, { chosenProfileId: 'gone' });
      const brew = new HeldBrew({ by: 'method', method: 'espresso' }, stored);
      brew.machine.answers(METICULOUS, new Map([['classic', 'Classic']]));
      brew.editor.setParams({ chosenProfileId: 'classic' });

      brew.editor.beginAnew();
      expect(chosen(brew).chosenProfileId).toBe('');

      brew.editor.takeBack('anew');
      expect(chosen(brew).chosenProfileId).toBe('classic');
      expect(brew.state.isChoiceGone()).toBeFalse();
    });

    it('has what the machine tells only then as if it had been open all the time', () => {
      const { brews, stored } = openedAt(
        XENIA,
        { ...SCRIPT, scriptStartId: 4 },
        SCRIPT,
      );
      const brew = new HeldBrew({ by: 'repeat', brew: brews[0] }, stored);
      brew.editor.beginAnew();

      brew.machine.answers(XENIA, scripts);
      expect(chosen(brew).scriptStartId).toBe(3);

      brew.editor.takeBack('anew');
      expect(chosen(brew).scriptStartId).toBe(4);
      expect(brew.state.isBegun()).toBeFalse();
    });

    it('says what is gone there, also where only the new one was open as the machine told it', () => {
      const { stored } = openedAt(METICULOUS, { chosenProfileId: 'gone' });
      const brew = new HeldBrew({ by: 'method', method: 'espresso' }, stored);
      brew.editor.beginAnew();
      brew.machine.answers(METICULOUS, new Map([['classic', 'Classic']]));

      brew.editor.takeBack('anew');

      expect(chosen(brew).chosenProfileId).toBe('');
      expect(brew.state.isChoiceGone()).toBeTrue();
    });

    it('keeps what was chosen for the new one, as any other value', () => {
      const { stored } = openedAt(METICULOUS, { chosenProfileId: 'gone' });
      const brew = new HeldBrew({ by: 'method', method: 'espresso' }, stored);
      brew.machine.answers(METICULOUS, new Map([['classic', 'Classic']]));
      brew.editor.beginAnew();
      brew.editor.setParams({ chosenProfileId: 'classic' });

      brew.editor.takeBack('anew');

      expect(chosen(brew).chosenProfileId).toBe('classic');
    });
  });
});
