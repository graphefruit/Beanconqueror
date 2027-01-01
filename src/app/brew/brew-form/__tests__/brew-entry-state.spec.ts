import { TestBed } from '@angular/core/testing';

import { PreparationDeviceType } from '../../../../enums/preparationDevice/preparationDeviceType';
import { SanremoYOUMode } from '../../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import type { IBrew } from '../../../../interfaces/brew/iBrew';
import {
  bean,
  brewAt,
  BREWS,
  espresso,
  kitchen,
  mill,
  settings,
  v60,
  written,
  type Kitchen,
} from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import { shotWith } from '../../../../stores/brews/__tests__/played-brew';
import type { DraftChange } from '../../../../stores/brews/brew-draft';
import { HeldBrew } from './held-brew';

const { SANREMO_YOU, METICULOUS, XENIA, MOVE2 } = PreparationDeviceType;

const at = (seconds: number, milliseconds = 0) => ({ seconds, milliseconds });

/** A stored espresso with all that it has measured. */
const STORED = {
  ...brewAt(50, {
    bean: 'kenya',
    method_of_preparation: 'espresso',
    mill: 'niche',
    grind_size: '14',
    grind_weight: 18,
    brew_time: 28,
    coffee_first_drip_time: 6,
    brew_beverage_quantity: 36.4,
    tds: 9.5,
  }),
  flow_profile: 'brews/50.json',
  attachments: [],
} as unknown as IBrew;

/** An espresso that is emptied of all that was filled in. */
function emptyEspresso(stored: Partial<Kitchen> = {}): HeldBrew {
  const brew = new HeldBrew(
    { by: 'method', method: 'espresso' },
    kitchen({ settings: settings(false), ...stored }),
  );
  return brew;
}

function pourOver(stored: Partial<Kitchen> = {}): HeldBrew {
  return new HeldBrew(
    { by: 'method', method: 'v60' },
    kitchen({ settings: settings(false), ...stored }),
  );
}

describe('what a field shows from the opening of a brew to its end', () => {
  it('is what the scale measures over what was typed, and that again after a reset', () => {
    const brew = emptyEspresso();
    brew.editor.type('brew_beverage_quantity', '40');
    expect(brew.text('brew_beverage_quantity')).toBe('40');

    brew.brews({ beverage: 36.4 });
    expect(brew.text('brew_beverage_quantity')).toBe('36,4');

    brew.session.reset();
    expect(brew.text('brew_beverage_quantity')).toBe('40');
  });

  it('is an amount corrected after the shot, until the scale goes on counting or it is thrown away', () => {
    const brew = emptyEspresso();
    brew.editor.type('brew_beverage_quantity', '40');
    brew.brews({ beverage: 36.4 });
    brew.editor.type('brew_beverage_quantity', '36,2');
    expect(brew.text('brew_beverage_quantity')).toBe('36,2');

    brew.session.resume();
    brew.measures({ beverage: 38 });
    expect(brew.text('brew_beverage_quantity')).toBe('38');

    brew.session.stop();
    brew.editor.type('brew_beverage_quantity', '36,2');
    brew.session.reset();
    expect(brew.text('brew_beverage_quantity')).toBe('40');

    expect(brew.undoesReset()).toBeTrue();
    expect(brew.text('brew_beverage_quantity')).toBe('36,2');
    expect(brew.session.state().phase).toBe('done');
  });

  it('is what was entered in a result that the shot has not measured; the next brew asks for it again', () => {
    const brew = pourOver();
    expect(brew.state.plan().wants.bloom).toBeTrue();
    brew.brews({});

    brew.editor.type('coffee_blooming_time', '40');
    brew.editor.put('brew_quantity', { brew_quantity: 221 }, 'measured');

    expect(brew.texts('coffee_blooming_time', 'brew_quantity')).toEqual([
      '0:40,0',
      '221',
    ]);
    expect(brew.state.plan().wants.bloom).toBeFalse();

    brew.session.reset();

    expect(brew.texts('coffee_blooming_time', 'brew_quantity')).toEqual([
      '',
      '',
    ]);
    expect(brew.state.plan().wants.bloom).toBeTrue();
  });

  it('is the TDS typed after the shot, which goes with "Reset" and comes back with "Undo"', () => {
    const brew = emptyEspresso();
    brew.brews({ beverage: 36 });
    brew.editor.type('tds', '9,5');

    brew.session.reset();
    expect(brew.text('tds')).toBe('');

    brew.undoesReset();
    expect(brew.text('tds')).toBe('9,5');
  });

  it('is grind size, dose and temperature typed after the shot also for the next one, but not where the machine has told it', () => {
    const brew = emptyEspresso();
    brew.brews({ temperature: 93.4 });
    expect(brew.text('brew_temperature')).toBe('93,4');

    brew.editor.type('grind_size', '14');
    brew.editor.type('grind_weight', '18,2');
    brew.editor.type('brew_temperature', '92');
    expect(brew.text('brew_temperature')).toBe('92');

    brew.session.reset();

    expect(
      brew.texts('grind_size', 'grind_weight', 'brew_temperature'),
    ).toEqual(['14', '18,2', '']);
  });

  it('is the first drip that somebody has put right over the splash that the scale has found', () => {
    const brew = emptyEspresso();
    brew.session.start();
    brew.measures({ firstDrip: at(4) });
    brew.editor.type('coffee_first_drip_time', '7');

    expect(brew.text('coffee_first_drip_time')).toBe('0:07,0');

    brew.session.stop();
    expect(brew.state.asBrew().coffee_first_drip_time).toBe(7);
  });

  it('is the water that was poured in place of what was wanted', () => {
    const brew = pourOver();
    brew.editor.type('brew_quantity', '250');

    brew.brews({ water: 247.3 });

    expect(brew.text('brew_quantity')).toBe('247,3');
    expect(brew.state.asBrew().brew_quantity).toBe(247.3);
    // The target of the bar.
    expect(brew.state.entry().draft.values.brew_quantity).toBe(250);
  });

  it('is a bloom taken over from the last brew, until one is taken in this', () => {
    const taken = {
      brews: [
        brewAt(10, {
          bean: 'kenya',
          method_of_preparation: 'v60',
          mill: 'comandante',
          coffee_blooming_time: 40,
        }),
      ],
      settings: settings(true),
    };

    const without = pourOver(taken);
    expect(without.state.plan().wants.bloom).toBeTrue();
    without.brews({ water: 250 });
    expect(without.text('coffee_blooming_time')).toBe('0:40,0');
    expect(without.state.asBrew().coffee_blooming_time).toBe(40);

    TestBed.resetTestingModule();
    const measured = pourOver(taken);
    measured.brews({ water: 250, bloom: at(35) });
    expect(measured.text('coffee_blooming_time')).toBe('0:35,0');
  });

  it('is an amount typed in the shot, as nothing measures it', () => {
    const brew = emptyEspresso();
    brew.session.start();
    brew.editor.type('brew_beverage_quantity', '35');
    brew.session.stop();

    expect(brew.text('brew_beverage_quantity')).toBe('35');
    expect(brew.state.asBrew().brew_beverage_quantity).toBe(35);
  });

  it('is nothing where somebody has cleared it, also over what was measured, and a typed 0 is one', () => {
    const brew = emptyEspresso();
    brew.brews({ beverage: 36.4 });

    brew.editor.type('brew_beverage_quantity', '');
    brew.editor.type('grind_weight', '0');

    expect(brew.texts('brew_beverage_quantity', 'grind_weight')).toEqual([
      '',
      '0',
    ]);
    expect(brew.state.asBrew().brew_beverage_quantity).toBe(0);
  });

  it('is the time of the clock, from one that somebody has typed on', () => {
    const brew = emptyEspresso();
    expect(brew.text('brew_time')).toBe('');

    brew.editor.type('brew_time', '4,5');
    expect(brew.session.clock.now()).toEqual(at(4, 500));
    expect(brew.text('brew_time')).toBe('0:04,5');

    brew.editor.type('brew_time', '4,7');
    expect(brew.text('brew_time')).toBe('0:04,7');

    brew.session.start();
    brew.session.clock.set(at(12));
    expect(brew.text('brew_time')).toBe('0:12,0');

    brew.session.stop();
    brew.editor.type('brew_time', '28');
    // The session corrects the time of its shot by itself.
    expect(brew.session.shotSoFar().measured.time).toEqual(at(28));
    expect(brew.text('brew_time')).toBe('0:28,0');

    brew.session.reset();
    expect(brew.text('brew_time')).toBe('');
  });
});

describe('the moments that are marked in a brew', () => {
  it('are those that were taken in it, typed or put right, but none of an earlier one', () => {
    const brew = pourOver({
      brews: [
        brewAt(10, {
          bean: 'kenya',
          method_of_preparation: 'v60',
          mill: 'comandante',
          coffee_blooming_time: 40,
          coffee_first_drip_time: 6,
        }),
      ],
      settings: settings(true),
    });
    expect(brew.text('coffee_blooming_time')).toBe('0:40,0');
    expect(brew.state.moments()).toEqual({});

    brew.session.start();
    brew.measures({ bloom: at(35), firstDrip: at(4) });
    brew.editor.type('coffee_first_drip_time', '7');

    expect(brew.state.moments()).toEqual({ bloom: at(35), firstDrip: at(7) });
  });
});

describe('a choice in the form of a brew', () => {
  const NAMED: Record<DraftChange['of'], string> = {
    bean_type: 'bean',
    method_of_preparation: 'method',
    mill: 'grinder',
    source: 'source',
  };
  const changed = ({ state }: HeldBrew) => {
    const { change } = state.entry().draft;
    return (
      change &&
      `${NAMED[change.of]}: ${change.fields.map(({ field, became }) => `${field} ${became}`).join(', ')}`
    );
  };

  it('of a bean, a grinder, a method or a source brings what goes with it, and only the last one is taken back', () => {
    const brew = new HeldBrew({ by: 'method', method: 'espresso' });
    expect(written(brew.state.entry())).toBe(
      'kenya, espresso, niche: 14, 18 g, 93 °C',
    );

    brew.editor.chooseBean('brazil');
    expect(written(brew.state.entry())).toBe(
      'brazil, espresso, niche: 13, 18 g, 93 °C',
    );
    expect(changed(brew)).toBe('bean: grind_size changed');

    brew.editor.chooseMethod('v60');
    expect(written(brew.state.entry())).toBe(
      'brazil, v60, comandante: 24, 15 g, 94 °C, 250 g of water',
    );

    brew.editor.chooseMill('niche');
    expect(written(brew.state.entry())).toBe(
      'brazil, v60, niche: 15 g, 94 °C, 250 g of water',
    );
    expect(changed(brew)).toBe('grinder: grind_size emptied');

    const BEFORE = 'brazil, v60, comandante: 24, 15 g, 94 °C, 250 g of water';
    brew.editor.undoChoice();
    expect(changed(brew)).toBeUndefined();
    brew.editor.undoChoice();
    expect(written(brew.state.entry())).toBe(BEFORE);

    brew.editor.chooseSource(BREWS[2]);
    expect(changed(brew)).toMatch(/^source: /);
    brew.editor.undoChoice();
    expect(written(brew.state.entry())).toBe(BEFORE);
    expect(changed(brew)).toBeUndefined();
  });

  it('is none where the same is chosen again', () => {
    const brew = new HeldBrew({ by: 'method', method: 'espresso' });

    brew.editor.chooseBean('kenya');
    brew.editor.chooseMethod('espresso');

    expect(changed(brew)).toBeUndefined();
    expect(brew.state.isBegun()).toBeFalse();
  });

  it('lays the settings of a machine aside with its method, and brings them back', () => {
    const lever = { connectedPreparationDevice: { type: SANREMO_YOU } };
    const params = {
      selectedMode: SanremoYOUMode.PROFILE_P1_CONTROLLING,
      stopAtWeight: 36,
    };
    const last = {
      ...BREWS[2],
      preparationDeviceBrew: { type: SANREMO_YOU, params },
    };
    const brew = new HeldBrew(
      { by: 'method', method: 'espresso' },
      kitchen({ methods: [espresso(lever as object), v60()], brews: [last] }),
    );
    expect(brew.state.entry().machine?.type).toBe(SANREMO_YOU);
    brew.editor.setTarget('38');
    expect(brew.state.plan().choice).toEqual({
      type: SANREMO_YOU,
      params: jasmine.objectContaining({ stopAtWeight: 38 }),
    } as never);

    brew.editor.chooseMethod('v60');
    expect(brew.state.plan().choice).toBeUndefined();

    brew.editor.undoChoice();
    expect(brew.state.plan().choice?.params).toEqual(
      jasmine.objectContaining({ stopAtWeight: 38 }),
    );
  });

  it('put right after the start brings nothing; what was only taken over for the other one goes with "Reset"', () => {
    const brew = new HeldBrew({ by: 'method', method: 'espresso' });
    brew.brews({ beverage: 36 });

    brew.editor.chooseMill('comandante');

    expect(written(brew.state.entry())).toBe(
      'kenya, espresso, comandante: 14, 18 g, 93 °C',
    );

    brew.session.reset();
    expect(brew.text('grind_size')).toBe('');

    brew.undoesReset();
    expect(brew.text('grind_size')).toBe('14');

    // A typed one stays, marked as that of the other grinder.
    brew.session.reset();
    brew.editor.chooseMill('niche');
    brew.editor.type('grind_size', '15');
    brew.brews({ beverage: 36 });
    brew.editor.chooseMill('comandante');
    brew.session.reset();
    expect(brew.text('grind_size')).toBe('15');
    expect(brew.state.entry().draft.origins.grind_size?.grindOf?.mill).toBe(
      'niche',
    );
  });

  it('of a method leaves what the brew was made with once the shot is over, and begins anew with the next', () => {
    const methods = [
      espresso({ connectedPreparationDevice: { type: SANREMO_YOU } } as object),
      v60({ connectedPreparationDevice: { type: MOVE2 } } as object),
    ];
    const brew = new HeldBrew(
      { by: 'method', method: 'espresso' },
      kitchen({ methods }),
    );
    brew.brews({ beverage: 36 });
    const made = brew.state.entry().machine;

    brew.editor.chooseMethod('v60');
    brew.machine.answers(MOVE2);

    expect(brew.state.entry().machine).toBeUndefined();
    expect(brew.state.asBrew().preparationDeviceBrew.type).not.toBe(MOVE2);

    brew.editor.chooseMethod('espresso');
    expect(brew.state.entry().machine).toEqual(made);

    brew.editor.chooseMethod('v60');
    brew.session.reset();
    expect(brew.state.entry().machine?.type).toBe(MOVE2);
  });

  it('is not made from the tap on "Start" to the end of the shot, whatever chooser is still open', () => {
    const methods = [
      espresso({ connectedPreparationDevice: { type: SANREMO_YOU } } as object),
      v60({ connectedPreparationDevice: { type: MOVE2 } } as object),
    ];
    const brew = new HeldBrew(
      { by: 'method', method: 'espresso' },
      kitchen({ methods }),
    );
    brew.editor.chooseBean('brazil');
    const chooses = () => [
      brew.editor.chooseBean('kenya'),
      brew.editor.chooseMethod('v60'),
      brew.editor.chooseMill('comandante'),
      brew.editor.chooseSource(BREWS[2]),
      brew.editor.addBean('kenya'),
      brew.editor.removeBean(0),
      brew.editor.undoChoice(),
    ];
    const now = () => [brew.state.entry(), brew.state.plan()];

    const before = now();
    brew.session.state.set({ phase: 'starting' });
    expect(chooses()).not.toContain(true);
    brew.session.state.set({ phase: 'waiting', for: 'machine' });
    expect(chooses()).not.toContain(true);
    expect(now()).toEqual(before);

    brew.session.start('scaleButton');
    const started = now();
    expect(chooses()).not.toContain(true);
    expect(now()).toEqual(started);

    brew.session.stop();
    expect(brew.editor.chooseMethod('v60')).toBeTrue();
    expect(brew.state.method()).toBe('v60');
  });

  describe('of a method without a field for the brew time', () => {
    const WITHOUT = {
      use_custom_parameters: true,
      manage_parameters: {
        ...espresso().manage_parameters,
        brew_time: false,
      },
    };
    const opened = () =>
      new HeldBrew(
        { by: 'method', method: 'v60' },
        kitchen({ methods: [espresso(WITHOUT), v60()] }),
      );
    const dropped = ({ state }: HeldBrew) =>
      state
        .entry()
        .draft.change?.fields.find(({ field }) => field === 'brew_time');

    it('sets a typed time back, names it, and gives it back with "Undo"', () => {
      const brew = opened();
      brew.editor.type('brew_time', '4:00');

      brew.editor.chooseMethod('espresso');

      expect(brew.session.clock.now()).toEqual(at(0));
      expect(dropped(brew)).toEqual({
        field: 'brew_time',
        became: 'dropped',
        before: { brew_time: 240, brew_time_milliseconds: 0 },
        after: { brew_time: 0, brew_time_milliseconds: 0 },
      });

      brew.editor.undoChoice();

      expect(brew.session.clock.now()).toEqual(at(240));
      expect(brew.text('brew_time')).toBe('4:00,0');
      expect(brew.from('brew_time')).toBe('measured');
    });

    it('names nothing where no time was typed, or only a 0', () => {
      const brew = opened();
      brew.editor.chooseMethod('espresso');
      expect(dropped(brew)).toBeUndefined();
      brew.editor.undoChoice();

      brew.editor.type('brew_time', '0');
      brew.editor.chooseMethod('espresso');
      expect(dropped(brew)).toBeUndefined();
    });

    it('takes a time along that was typed for the method in between', () => {
      const brew = opened();
      brew.editor.chooseMethod('espresso');
      brew.editor.chooseMethod('v60');
      brew.editor.type('brew_time', '3:00');

      // Back to the method that has no field for it.
      brew.editor.undoChoice();

      expect(brew.session.clock.now()).toEqual(at(0));
    });
  });

  it('put right after the shot can be taken back like any other', () => {
    const stand = { name: 'stand', archived: false, config: { uuid: 'stand' } };
    const methods = [espresso(), v60({ tools: [stand] } as never)];
    const brew = new HeldBrew(
      { by: 'method', method: 'v60' },
      kitchen({ methods }),
    );
    brew.editor.put('method_of_preparation_tool', {
      method_of_preparation_tools: ['stand'],
    });
    brew.brews({ water: 250 });

    brew.editor.chooseMethod('espresso');
    expect(changed(brew)).toBe('method: method_of_preparation_tool emptied');

    expect(brew.editor.undoChoice()).toBeTrue();
    const { values } = brew.state.entry().draft;
    expect(values.method_of_preparation).toBe('v60');
    expect(values.method_of_preparation_tools).toEqual(['stand']);
    expect(brew.text('brew_quantity')).toBe('250');
  });

  it('leaves after any other one exactly what the first has left, before the shot and after it', () => {
    const CHOICES: Record<string, (brew: HeldBrew) => void> = {
      bean: ({ editor }) => editor.chooseBean('brazil'),
      method: ({ editor }) => editor.chooseMethod('v60'),
      mill: ({ editor }) => editor.chooseMill('comandante'),
      source: ({ editor }) => editor.chooseSource(BREWS[2]),
    };
    for (const isOver of [false, true]) {
      for (const [first, choose] of Object.entries(CHOICES)) {
        for (const [second, chooseNext] of Object.entries(CHOICES)) {
          const brew = new HeldBrew({ by: 'method', method: 'espresso' });
          if (isOver) {
            brew.brews({ water: 36 });
          }
          choose(brew);
          const { draft, machine } = brew.state.entry();
          chooseNext(brew);
          const context = `${first}, then ${second}, ${isOver ? 'after' : 'before'} the shot`;
          // One that was there already is no other choice.
          if (brew.state.entry().draft.change?.before === draft) {
            brew.editor.undoChoice();
            const now = brew.state.entry();
            expect(now.draft.values).withContext(context).toEqual(draft.values);
            expect(now.machine).withContext(context).toEqual(machine);
            expect(changed(brew)).withContext(context).toBeUndefined();
          }
          TestBed.resetTestingModule();
        }
      }
    }
  });

  it('of one bean can be taken back after one more was added, and only that', () => {
    const brew = new HeldBrew({ by: 'method', method: 'espresso' });
    brew.editor.addBean('brazil');
    brew.editor.chooseBean('peru', 1);
    brew.editor.addBean('sidamo');
    brew.editor.type('grind_weight', '3', 2);
    brew.editor.undoChoice();
    expect(
      brew.state.entry().draft.values.bean_parts?.map(({ bean }) => bean),
    ).toEqual(['kenya', 'brazil', 'sidamo']);
  });

  it('does not come back with values that were emptied, and never costs a shot that was thrown away', () => {
    const brew = new HeldBrew({ by: 'method', method: 'espresso' });
    brew.editor.chooseMill('comandante');
    brew.editor.emptyPrefilled();
    expect(brew.editor.takeBack('emptied')).toBeTrue();
    expect(changed(brew)).toBeUndefined();

    brew.brews({ water: 36 });
    brew.editor.beginAnew();
  });

  it('of several beans changes the first one, or only the one of its place', () => {
    const brew = new HeldBrew({ by: 'method', method: 'espresso' });

    brew.editor.addBean('brazil');
    brew.editor.type('grind_weight', '10', 0);
    brew.editor.type('grind_weight', '8', 1);
    expect(written(brew.state.entry())).toBe(
      'kenya 10 g + brazil 8 g, espresso, niche: 14, 18 g, 93 °C',
    );
    expect(changed(brew)).toBeUndefined();

    brew.editor.chooseBean('peru', 1);
    expect(brew.state.entry().draft.values.bean_parts?.[1].bean).toBe('peru');
    // Nothing goes with it, but it can be taken back.
    expect(changed(brew)).toBe('bean: ');

    brew.editor.chooseBean('brazil', 1);
    brew.editor.removeBean(0);
    expect(written(brew.state.entry())).toBe(
      'brazil, espresso, niche: 13, 8 g, 93 °C',
    );
    expect(changed(brew)).toBe(
      'bean: grind_size changed, grind_weight changed',
    );

    // Nothing follows one more bean, so the last choice is not that of the first any more.
    brew.editor.addBean('kenya');
    expect(changed(brew)).toBeUndefined();
    brew.editor.undoChoice();
    expect(brew.state.entry().draft.values.bean).toBe('brazil');
  });

  it('of several beans takes one out, whose dose is back with "Undo"', () => {
    for (const [at, without] of [
      [0, 'brazil, espresso, niche: 13, 8 g, 93 °C'],
      [1, 'kenya, espresso, niche: 14, 10 g, 93 °C'],
    ] as const) {
      const brew = new HeldBrew({ by: 'method', method: 'espresso' });
      brew.editor.addBean('brazil');
      brew.editor.type('grind_weight', '10', 0);
      brew.editor.type('grind_weight', '8', 1);
      const both = written(brew.state.entry());

      brew.editor.removeBean(at);
      expect(written(brew.state.entry())).toBe(without);
      expect(changed(brew)).toContain('grind_weight changed');

      brew.editor.undoChoice();
      expect(written(brew.state.entry())).toBe(both);
      TestBed.resetTestingModule();
    }
  });
});

describe('what a brew has at its machine', () => {
  const machine = (type: PreparationDeviceType) => ({
    connectedPreparationDevice: { type },
  });
  const brewed = (type: PreparationDeviceType, params: object) => ({
    ...BREWS[2],
    preparationDeviceBrew: { type, params },
  });
  const openedAt = (type: PreparationDeviceType, params: object) =>
    new HeldBrew(
      { by: 'method', method: 'espresso' },
      kitchen({
        methods: [espresso(machine(type) as object), v60()],
        brews: [brewed(type, params)],
      }),
    );

  it('is looked at in the very turn in which that answers, and says what is gone until something is chosen', () => {
    const brew = openedAt(METICULOUS, { chosenProfileId: 'gone' });
    brew.machine.searches(METICULOUS);
    expect(brew.state.plan().choice?.params).toEqual({
      chosenProfileId: 'gone',
    });
    expect(brew.state.isChoiceGone()).toBeFalse();

    brew.machine.answers(METICULOUS, new Map([['classic', 'Classic']]));

    expect(brew.state.plan().choice?.params).toEqual({ chosenProfileId: '' });
    expect(brew.state.isChoiceGone()).toBeTrue();
    // Nobody has entered that.
    expect(brew.state.isBegun()).toBeFalse();

    brew.editor.type('grind_weight', '18,5');
    expect(brew.state.isChoiceGone()).toBeTrue();

    brew.editor.setParams({ chosenProfileId: 'classic' });
    expect(brew.state.isChoiceGone()).toBeFalse();
  });

  it('stays once it has answered, also while it is out of reach again', () => {
    const chosen = { scriptStartId: 3, scriptAtWeightReachedNumber: 36 };
    const brew = openedAt(XENIA, chosen);
    expect(brew.state.plan().choice).toBeUndefined();

    brew.machine.answers(XENIA, new Map([[3, 'Long pull']]));
    expect(brew.state.plan().choice?.params).toEqual(
      jasmine.objectContaining(chosen),
    );

    brew.machine.goesOutOfReach();
    expect(brew.state.plan().choice?.params).toEqual(
      jasmine.objectContaining(chosen),
    );
  });

  it('comes also with an answer in the shot, but not after it', () => {
    const inShot = openedAt(XENIA, { scriptStartId: 3 });
    inShot.session.start();
    inShot.machine.answers(XENIA);
    inShot.session.stop();
    expect(inShot.state.entry().machine?.type).toBe(XENIA);

    TestBed.resetTestingModule();
    const after = openedAt(XENIA, { scriptStartId: 3 });
    after.brews({ beverage: 36 });
    after.machine.answers(XENIA);
    expect(after.state.entry().machine).toBeUndefined();
  });

  it('is not asked from the machine of the method before', () => {
    const brew = openedAt(XENIA, { scriptStartId: 3 });
    brew.machine.answers(XENIA);

    brew.editor.chooseMethod('v60');

    expect(brew.state.entry().machine).toBeUndefined();
    expect(brew.state.entry().aside?.type).toBe(XENIA);
  });

  it('has the weight that is typed on the plate, or that of the last brew again', () => {
    const { PROFILE_P1_CONTROLLING } = SanremoYOUMode;
    const brew = openedAt(SANREMO_YOU, {
      selectedMode: PROFILE_P1_CONTROLLING,
      stopAtWeight: 36,
    });
    expect(brew.state.target()).toBe('machine');

    brew.editor.setTarget('38,5');
    expect(brew.state.entry().machine?.params).toEqual(
      jasmine.objectContaining({ stopAtWeight: 38.5 }),
    );

    brew.editor.takeStartStop();
    expect(brew.state.entry().machine?.params).toEqual(
      jasmine.objectContaining({ stopAtWeight: 36 }),
    );
  });

  it('has its own weight back with the choice that has offered another one', () => {
    const { PROFILE_P1_CONTROLLING, PROFILE_P2_CONTROLLING } = SanremoYOUMode;
    const P1 = { selectedMode: PROFILE_P1_CONTROLLING, stopAtWeight: 36 };
    const brew = openedAt(SANREMO_YOU, P1);
    const expectChosen = (params: object, stopFrom: string) => {
      const { machine: at, stopFrom: from } = brew.state.entry();
      expect(at?.params).toEqual(jasmine.objectContaining(params));
      expect(from).toBe(stopFrom as typeof from);
    };
    brew.editor.setTarget('40');

    brew.editor.chooseBean('brazil');
    expectChosen({ ...P1, stopAtWeight: 40 }, 'own');
    brew.editor.takeStartStop();
    expectChosen(P1, 'last');
    brew.editor.undoChoice();
    expectChosen({ ...P1, stopAtWeight: 40 }, 'own');

    // What was chosen at the machine since stays.
    brew.editor.chooseBean('brazil');
    const P2 = { ...P1, selectedMode: PROFILE_P2_CONTROLLING };
    brew.editor.setParams({ ...P2, stopAtWeight: 40 } as never);
    brew.editor.takeStartStop();
    const { machine: taken } = brew.state.entry();
    brew.editor.undoChoice();
    expect(brew.state.entry().machine).toEqual(taken);
  });

  it('is none where the webhook ends the shot, whose weight goes by itself', () => {
    const brew = new HeldBrew({ by: 'method', method: 'espresso' }, kitchen(), {
      brew_by_weight_webhook: { active: true, url: 'http://plug.local' },
    } as never);
    expect(brew.state.target()).toBe('webhook');

    brew.editor.setTarget('40');
    expect(brew.state.plan().beverage).toBe(40);
    // What came out is still to be weighed.
    expect(brew.text('brew_beverage_quantity')).toBe('');

    brew.editor.setTarget('');
    expect(brew.state.plan().beverage).toBe(0);
  });

  it('is none at a filter, whose target is its water', () => {
    const brew = pourOver();

    brew.editor.setTarget('300');

    expect(brew.state.target()).toBe('water');
    expect(brew.text('brew_quantity')).toBe('300');
  });
});

describe('the start of a brew', () => {
  it('takes along what is still typed in a field, as it was meant before it', () => {
    const brew = emptyEspresso();
    brew.beforeStart = () => brew.editor.type('coffee_blooming_time', '5');

    brew.session.start('scaleWeight');

    expect(brew.state.plan().wants.bloom).toBeFalse();
    brew.session.stop();
    brew.session.reset();
    // It was typed for the brew and not into the result of the shot.
    expect(brew.text('coffee_blooming_time')).toBe('0:05,0');
  });

  it('asks nobody as a wait begins that is only the first part of it', () => {
    const brew = emptyEspresso();
    const asked: string[] = [];
    brew.beforeStart = () => asked.push(brew.session.state().phase);

    brew.session.wait('scale');
    brew.session.start('scaleWeight');
    brew.session.mark('firstDrip');

    expect(asked).toEqual(['waiting', 'running']);
  });

  it('leaves nothing to take back, and nothing follows a choice from then on', () => {
    const brew = new HeldBrew({ by: 'method', method: 'espresso' });
    brew.editor.chooseBean('brazil');
    brew.editor.emptyPrefilled();

    brew.session.start();

    expect(brew.state.undos()).toEqual({});
    brew.editor.undoChoice();
    expect(brew.state.entry().draft.values.bean).toBe('brazil');
    expect(brew.state.entry().draft.brewed).toBeTrue();
  });

  it('that a machine only reports later has no mark that was corrected by then', () => {
    const brew = emptyEspresso();
    brew.session.start('machine');
    brew.editor.type('coffee_first_drip_time', '7');

    brew.session.tell({ kind: 'countsAnew' });

    expect(brew.text('coffee_first_drip_time')).toBe('');
  });
});

describe('a shot that is thrown away', () => {
  it('can be had back until the next brew begins, also after a wait and a time that was reset', () => {
    const brew = emptyEspresso();
    brew.brews({ beverage: 36 });
    brew.session.reset();

    brew.session.wait('scale');
    brew.session.reset();
    expect(brew.state.undos().reset).toBeDefined();

    brew.session.start();
    expect(brew.state.undos().reset).toBeUndefined();
    expect(brew.undoesReset()).toBeFalse();
  });

  it('comes back beside the grind size that was typed for the next one', () => {
    const brew = emptyEspresso();
    brew.editor.type('grind_size', '14');
    brew.brews({ beverage: 36 });
    brew.session.reset();

    brew.editor.type('grind_size', '15');
    brew.undoesReset();

    expect(brew.texts('grind_size', 'brew_beverage_quantity')).toEqual([
      '15',
      '36',
    ]);
  });

  it('stays where it is while a brew waits, as the session takes none then', () => {
    const brew = emptyEspresso();
    brew.brews({ beverage: 36 });
    brew.session.reset();
    brew.session.wait('scale');
    const { entry } = brew.state;
    const before = entry();

    expect(brew.undoesReset()).toBeFalse();
    expect(entry()).toBe(before);
  });

  it('leaves no mark of a time that was typed before the start', () => {
    const brew = emptyEspresso();
    brew.editor.type('brew_time', '4');

    brew.session.reset();

    expect(brew.text('brew_time')).toBe('');
    expect(brew.state.isBegun()).toBeFalse();
  });
});

describe('a stored brew', () => {
  const opened = () =>
    new HeldBrew(
      { by: 'edit', brew: STORED },
      kitchen({ brews: [{ ...STORED }] }),
    );
  const RESULT = [
    'brew_time',
    'coffee_first_drip_time',
    'brew_beverage_quantity',
    'tds',
  ] as const;

  it('lies in the session with what it has measured, and nothing of it counts as begun', () => {
    const brew = opened();

    expect(brew.session.state().phase).toBe('done');
    expect(brew.texts(...RESULT)).toEqual(['0:28,0', '0:06,0', '36,4', '9,5']);
    expect(brew.state.isBegun()).toBeFalse();
  });

  it('keeps all of it when its curve comes later', () => {
    const brew = opened();
    const { measured } = brew.session.shotSoFar();

    brew.session.load({ ...brew.session.shotSoFar(), measured });

    expect(brew.texts(...RESULT)).toEqual(['0:28,0', '0:06,0', '36,4', '9,5']);
    expect(brew.state.isBegun()).toBeFalse();
  });

  it('is empty of it once it is recorded anew, and has it back with "Undo"', () => {
    const brew = opened();

    brew.session.reset();

    expect(brew.texts(...RESULT)).toEqual(['', '', '', '']);
    expect(brew.state.entry().stored.flow_profile).toBe('');
    expect(brew.text('grind_weight')).toBe('18');

    brew.undoesReset();

    expect(brew.texts(...RESULT)).toEqual(['0:28,0', '0:06,0', '36,4', '9,5']);
    expect(brew.state.entry().stored.flow_profile).toBe('brews/50.json');
    expect(brew.state.isBegun()).toBeFalse();
  });

  it('keeps its shot, with a time that was put right, where the method goes that had a field for it', () => {
    const { manage_parameters } = espresso();
    const withoutTime = espresso({
      use_custom_parameters: true,
      manage_parameters: { ...manage_parameters, brew_time: false },
    });
    const brew = new HeldBrew(
      { by: 'edit', brew: STORED },
      kitchen({ methods: [withoutTime, v60()], brews: [{ ...STORED }] }),
    );
    brew.editor.chooseMethod('v60');
    brew.editor.type('brew_time', '30');

    brew.editor.undoChoice();

    expect(brew.session.state().phase).toBe('done');
    expect(brew.texts('brew_time', 'brew_beverage_quantity')).toEqual([
      '0:30,0',
      '36,4',
    ]);
  });

  it('keeps what was corrected since when another choice is taken back', () => {
    const brew = opened();
    brew.editor.chooseBean('brazil');
    brew.editor.type('brew_beverage_quantity', '35');

    brew.editor.undoChoice();

    expect(brew.state.entry().draft.values.bean).toBe('kenya');
    expect(brew.text('brew_beverage_quantity')).toBe('35');
  });
});

describe('a shot that is taken over from the machine', () => {
  const SHOT = {
    source: 'METICULOUS' as never,
    id: 7,
    timestamp: 1_700_000_000,
    profile: 'Blooming',
    flow: shotWith({}).flow,
    ms: 31_250,
    beverageQuantity: 36.2,
    grindSize: '9',
    grindWeight: 18.1,
  };

  it('has its time with a field for it, and goes with "Undo" up to the time that was typed before', () => {
    const fields = kitchen({
      settings: settings(false, {
        manage_parameters: {
          ...settings(false).manage_parameters,
          set_custom_brew_time: false,
        },
      }),
    });
    const brew = new HeldBrew({ by: 'method', method: 'espresso' }, fields);
    brew.editor.type('grind_size', '14');
    brew.editor.type('brew_time', '12');

    expect(brew.editor.takeShot(SHOT, 'brazil')).toBeTrue();

    expect(brew.state.fields()).toContain('set_custom_brew_time');
    expect(
      brew.texts('grind_size', 'brew_time', 'brew_beverage_quantity'),
    ).toEqual(['9', '0:31,2', '36,2']);
    expect(brew.state.entry().draft.values.bean).toBe('brazil');
    expect(brew.state.entry().at).toBe(1_700_000_000);

    expect(brew.editor.takeBack('imported')).toBeTrue();

    expect(brew.session.state().phase).toBe('before');
    expect(
      brew.texts('grind_size', 'brew_time', 'brew_beverage_quantity'),
    ).toEqual(['14', '0:12,0', '']);
    expect(brew.state.entry().at).toBeUndefined();
    expect(brew.state.fields()).not.toContain('set_custom_brew_time');
  });

  it('gives the recorded one back that lay there', () => {
    const brew = emptyEspresso();
    brew.brews({ beverage: 34 });
    brew.editor.takeShot(SHOT);
    brew.editor.takeShot({ ...SHOT, id: 8, beverageQuantity: 40 });
    expect(brew.text('brew_beverage_quantity')).toBe('40');

    brew.editor.takeBack('imported');

    expect(brew.text('brew_beverage_quantity')).toBe('34');
  });

  it('leaves nothing behind when it is thrown away, and all of it comes back in turn', () => {
    const brew = emptyEspresso();
    brew.editor.type('grind_size', '14');
    brew.editor.takeShot(SHOT);

    brew.session.reset();
    expect(brew.texts('grind_size', 'brew_beverage_quantity')).toEqual([
      '14',
      '',
    ]);
    expect(brew.state.entry().at).toBeUndefined();

    brew.undoesReset();
    expect(brew.texts('grind_size', 'brew_beverage_quantity')).toEqual([
      '9',
      '36,2',
    ]);

    brew.editor.takeBack('imported');
    expect(brew.text('grind_size')).toBe('14');
  });

  it('goes first where an older one is had back that was thrown away before it', () => {
    const brew = emptyEspresso();
    brew.editor.type('grind_size', '14');
    brew.brews({ beverage: 34 });
    brew.session.reset();
    brew.editor.takeShot(SHOT);

    brew.undoesReset();

    expect(brew.texts('grind_size', 'brew_beverage_quantity')).toEqual([
      '14',
      '34',
    ]);
    expect(brew.state.entry().at).toBeUndefined();
    expect(brew.state.undos()).toEqual({});
  });

  it('leaves nothing in a brew that the scale starts where it lies', () => {
    const brew = emptyEspresso();
    brew.editor.type('grind_size', '14');
    brew.editor.takeShot(SHOT);

    brew.session.start('scaleButton');

    expect(brew.text('grind_size')).toBe('14');
    expect(brew.state.entry().at).toBeUndefined();
  });

  it('is not taken while a brew runs', () => {
    const brew = emptyEspresso();
    brew.session.start();

    expect(brew.editor.takeShot(SHOT)).toBeFalse();
    expect(brew.state.undos().imported).toBeUndefined();
  });
});

describe('a brew that is emptied or given up', () => {
  it('has its values back with "Undo", and what was entered since', () => {
    const brew = new HeldBrew({ by: 'method', method: 'espresso' });
    brew.editor.emptyPrefilled();
    expect(written(brew.state.entry())).toBe('kenya, espresso, niche: nothing');

    brew.editor.type('grind_weight', '17');
    brew.editor.takeBack('emptied');

    expect(written(brew.state.entry())).toBe(
      'kenya, espresso, niche: 14, 17 g, 93 °C',
    );
    expect(brew.state.undos().emptied).toBeUndefined();
  });

  it('has nothing more to lose where somebody empties it twice', () => {
    const brew = new HeldBrew({ by: 'method', method: 'espresso' });
    brew.editor.emptyPrefilled();
    brew.editor.emptyPrefilled();

    brew.editor.takeBack('emptied');

    expect(written(brew.state.entry())).toBe(
      'kenya, espresso, niche: 14, 18 g, 93 °C',
    );
  });

  it('comes back as the brew that it was, with its time and a shot that can be had back', () => {
    const brew = new HeldBrew({ by: 'method', method: 'espresso' });
    brew.brews({ beverage: 34 });
    brew.session.reset();
    brew.editor.type('brew_time', '12');
    brew.editor.type('note', 'fruity');
    const { uuid, photos } = brew.state.entry();

    brew.editor.beginAnew();

    expect(brew.state.entry().uuid).not.toBe(uuid);
    expect(brew.texts('note', 'brew_time')).toEqual(['', '']);
    expect(brew.state.undos().reset).toBeUndefined();
    expect(brew.state.isBegun()).toBeFalse();

    brew.editor.takeBack('anew');

    expect(brew.state.entry().uuid).toBe(uuid);
    expect(brew.state.entry().photos).toBe(photos);
    expect(brew.texts('note', 'brew_time')).toEqual(['fruity', '0:12,0']);
    expect(brew.undoesReset()).toBeTrue();
    expect(brew.text('brew_beverage_quantity')).toBe('34');
  });

  it('is kept as it is for the next "+", with a time and a clock that still runs', () => {
    const stored = kitchen();
    const brew = new HeldBrew({ by: 'method', method: 'espresso' }, stored);
    expect(brew.state.kept(100).time).toBeUndefined();
    brew.editor.type('brew_time', '4:00');
    brew.editor.type('mill_timer', '12');
    brew.editor.pressClock('mill_timer', 'start');

    const kept = brew.state.kept(100);
    TestBed.resetTestingModule();
    const again = new HeldBrew({ by: 'kept', kept }, stored);

    expect(again.texts('brew_time', 'mill_timer')).toEqual([
      '4:00,0',
      '0:12,0',
    ]);
    expect(again.session.clock.now()).toEqual(at(240));
    expect(again.state.isBegun()).toBeTrue();
  });
});

describe('the clocks of a form', () => {
  it('count on from what stands in their field, and are in the brew while they run', () => {
    const brew = emptyEspresso();
    brew.editor.type('mill_timer', '8');

    brew.editor.pressClock('mill_timer', 'start');

    expect(Object.keys(brew.state.clocks.running())).toEqual(['mill_timer']);
    expect(brew.state.asBrew().mill_timer).toBe(8);

    brew.editor.pressClock('mill_timer', 'pause');
    expect(brew.state.clocks.running()).toEqual({});
    expect(brew.text('mill_timer')).toBe('0:08,0');

    brew.editor.pressClock('mill_timer', 'reset');
    expect(brew.text('mill_timer')).toBe('');
    expect(brew.text('brew_temperature_time')).toBe('');
  });

  it('stand for a brew that is opened in the place of another one', () => {
    const brew = emptyEspresso();
    brew.editor.pressClock('mill_timer', 'start');

    brew.state.open({ by: 'method', method: 'espresso' });

    expect(brew.state.clocks.running()).toEqual({});
    expect(brew.state.isBegun()).toBeFalse();
  });
});

describe('what is set beside the fields', () => {
  it('is the grind size, a step finer or coarser from what stands there', () => {
    const niche = mill('niche', {
      grind_scale: { kind: 'number', step: 0.5, min: 0, max: 50 },
    });
    const brew = new HeldBrew(
      { by: 'method', method: 'espresso' },
      kitchen({ mills: [mill('comandante'), niche] }),
    );

    expect(brew.state.steps()).toEqual({ finer: '13.5', coarser: '14.5' });
    brew.editor.step(1);
    brew.editor.step(1);
    expect(brew.text('grind_size')).toBe('15');
    expect(brew.from('grind_size')).toBe('own');

    brew.editor.step(-1);
    expect(brew.text('grind_size')).toBe('14,5');
  });

  it('is a time, a reference, a place and one of two cups, each on its own', () => {
    const brew = emptyEspresso();
    const place = { latitude: 48, longitude: 11 } as never;

    brew.editor.setTime(1_700_000_000);
    brew.editor.setReference({ kind: 'imported' });
    brew.editor.setPlace(place);
    brew.editor.setOneOfTwoCups(true);

    const { at: time, reference, place: found } = brew.state.entry();
    expect([time, reference, found]).toEqual([
      1_700_000_000,
      { kind: 'imported' },
      place,
    ]);
    expect(brew.state.plan().oneOfTwoCups).toBeTrue();

    brew.editor.setTime(undefined);
    brew.editor.setReference(undefined);
    expect(brew.state.entry().at).toBeUndefined();
    expect(brew.state.entry().reference).toBeUndefined();
  });

  it('is a photo, though the list of them is changed in place', () => {
    const brew = emptyEspresso();
    const before = brew.state.entry();
    before.photos.attachments.push('photos/1.jpg');

    brew.editor.photosChanged();

    expect(brew.state.entry()).not.toBe(before);
    expect(brew.state.entry().photos).toBe(before.photos);
    expect(brew.state.isBegun()).toBeTrue();
  });

  it('is what a bean, a method or a grinder could have brought in place of an own value', () => {
    const brew = new HeldBrew({ by: 'method', method: 'espresso' });
    brew.editor.type('grind_weight', '20');
    brew.editor.type('brew_time', '1:00');

    brew.editor.chooseMethod('v60');
    brew.editor.takeSuggestion('grind_weight');

    expect(brew.text('grind_weight')).toBe('16');
    expect(brew.text('brew_time')).toBe('1:00,0');
  });

  describe('is the time of an earlier brew', () => {
    const opened = () => {
      const earlier = brewAt(45, {
        bean: 'kenya',
        method_of_preparation: 'v60',
        mill: 'comandante',
        brew_time: 170,
      });
      const brew = new HeldBrew(
        { by: 'method', method: 'espresso' },
        kitchen({ brews: [...BREWS, earlier] }),
      );
      brew.editor.type('brew_time', '1:00');
      return brew;
    };

    it('in place of a typed one, but only where it was offered', () => {
      const brew = opened();
      brew.editor.takeSuggestion('brew_time');
      expect(brew.text('brew_time')).toBe('1:00,0');

      brew.editor.chooseMethod('v60');
      expect(brew.text('brew_time')).toBe('1:00,0');

      brew.editor.takeSuggestion('brew_time');
      expect(brew.text('brew_time')).toBe('2:50,0');
      expect(brew.from('brew_time')).toBe('prefilled');
    });

    it('no more once the brew has begun: its shot stays, however late the offer is taken', () => {
      const brew = opened();
      brew.editor.chooseMethod('v60');
      brew.brews({ water: 250 });

      brew.editor.takeSuggestion('brew_time');

      expect(brew.session.state().phase).toBe('done');
      expect(brew.text('brew_quantity')).toBe('250');
    });
  });
});

describe('the brew of a form', () => {
  it('is opened with nothing to lose, by whatever way', () => {
    for (const way of [
      { by: 'new' },
      { by: 'bean', bean: 'brazil' },
      { by: 'repeat', brew: BREWS[0] },
      { by: 'edit', brew: STORED },
    ] as const) {
      const brew = new HeldBrew(way);
      expect(brew.state.isBegun()).withContext(way.by).toBeFalse();
      brew.editor.type('note', 'fruity');
      expect(brew.state.isBegun()).withContext(way.by).toBeTrue();
      TestBed.resetTestingModule();
    }
  });

  it('says what would be stored without what its form does not show', () => {
    const { manage_parameters } = settings(true);
    const brew = new HeldBrew(
      { by: 'method', method: 'espresso' },
      kitchen({
        beans: [bean('kenya')],
        settings: settings(true, {
          manage_parameters: { ...manage_parameters, grind_weight: false },
        }),
      }),
    );

    expect(brew.state.asBrew()).toEqual(
      jasmine.objectContaining({ bean: 'kenya', grind_weight: 0 }),
    );
  });

  it('is empty and asks for nothing until somebody has come to it', () => {
    const brew = emptyEspresso();

    expect(brew.state.measured()).toEqual({ time: at(0) });
    expect(brew.state.plan().style).toBeDefined();
  });
});
