import { BREW_QUANTITY_TYPES_ENUM } from '../../../enums/brews/brewQuantityTypes';
import { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import { SanremoYOUMode } from '../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import type { IBrew } from '../../../interfaces/brew/iBrew';
import { beanPartsOfBrew } from '../brew-bean-rules';
import type { BrewWay } from '../brew-entry-open-rules';
import { filledFrom } from '../brew-entry-source-rules';
import { seenChange, type SeenChange } from '../changed-value-rules';
import { ChoosingBrew } from './choosing-brew';
import {
  brewAt,
  BREWS,
  espresso,
  kitchen,
  mill,
  repeats,
  settings,
  tool,
  v60,
  type Kitchen,
} from './kitchen-to-brew-in';

const ESPRESSO: BrewWay = { by: 'method', method: 'espresso' };
const V60: BrewWay = { by: 'method', method: 'v60' };

/** "grind_size: 14 → 26 Klicks", "grind_weight: 18 g stays, 16 g instead". */
function told(seen: SeenChange | undefined): string[] {
  const text = ({ text: value, unit }: { text: string; unit?: string }) =>
    `${value || '–'} ${value ? (unit ?? '') : ''}`.trim();
  return [
    ...(seen?.bringsMill ? ['with its grinder'] : []),
    ...(seen?.changed ?? []).map(
      ({ of, before, became, now }) =>
        `${of}: ${text(before)} → ${became === 'changed' ? text(now) : became}`,
    ),
    ...(seen?.kept ?? []).map(
      ({ of, by, now, hint, instead }) =>
        `${of}: ${text(now)} stays, ${[by, hint, instead && `${text(instead)} instead`].filter(Boolean).join(', ')}`,
    ),
  ];
}

const CLICKS = { kind: 'clicks', step: 1, min: 0, max: 60 } as const;
const NUMBERS = { kind: 'number', step: 0.5, min: 0, max: 50 } as const;
const MILLS = [mill('comandante', { grind_scale: CLICKS }), mill('niche')];

describe('what the last choice has changed in the form of a brew', () => {
  const after = (
    choose: (brew: ChoosingBrew) => ChoosingBrew,
    way: BrewWay = ESPRESSO,
    stored: Partial<Kitchen> = {},
  ) =>
    told(
      choose(new ChoosingBrew(way, kitchen({ mills: MILLS, ...stored }))).seen,
    );

  it('is each value as it stood there and as it stands there now, with another method', () => {
    expect(after((brew) => brew.method('v60'))).toEqual([
      'with its grinder',
      'grind_size: 14 → 26 Klicks',
      'grind_weight: 18 g → 16 g',
      'brew_quantity: – → 260 g',
      'brew_temperature: 93 °C → 96 °C',
    ]);
    expect(after((brew) => brew.method('espresso'), V60)).toEqual([
      'with its grinder',
      'grind_size: 26 Klicks → 14',
      'grind_weight: 16 g → 18 g',
      'brew_quantity: 260 g → dropped',
      'brew_temperature: 96 °C → 93 °C',
    ]);
  });

  it('is the method alone, where it has the same grinder', () => {
    const brews = [
      ...BREWS,
      brewAt(50, {
        ...BREWS[3],
        mill: 'niche',
        grind_size: '22',
        brew_temperature: 93,
      }),
    ];

    expect(after((brew) => brew.method('v60'), ESPRESSO, { brews })).toEqual([
      'grind_size: 14 → 22',
      'grind_weight: 18 g → 16 g',
      'brew_quantity: – → 260 g',
    ]);
  });

  it('leaves what somebody has typed or weighed, and offers the other value only for the first', () => {
    const choose = (brew: ChoosingBrew) =>
      brew
        .types('grind_weight', '18,5')
        .gets('brew_temperature', { brew_temperature: 91 }, 'measured')
        .method('v60');

    expect(after(choose)).toEqual([
      'with its grinder',
      'grind_size: 14 → 26 Klicks',
      'brew_quantity: – → 260 g',
      'grind_weight: 18,5 g stays, own, 16 g instead',
      'brew_temperature: 91 °C stays, measured',
    ]);
  });

  it('is the grind size with another bean, or the offer for one that somebody has typed', () => {
    expect(after((brew) => brew.bean('brazil'))).toEqual([
      'grind_size: 14 → 13',
    ]);
    expect(
      after((brew) => brew.types('grind_size', '15').bean('brazil')),
    ).toEqual(['grind_size: 15 stays, own, 13 instead']);
  });

  it('is what another grinder brings, or takes away as nobody has used it for this method', () => {
    const brews = [
      ...BREWS,
      brewAt(5, {
        ...BREWS[2],
        mill: 'comandante',
        grind_size: '11',
        mill_speed: 90,
      }),
    ];
    const other = (brew: ChoosingBrew) => brew.mill('comandante');

    expect(after(other, ESPRESSO, { brews })).toEqual([
      'grind_size: 14 → 11 Klicks',
      'mill_speed: – → 90 U/min',
    ]);
    expect(after(other)).toEqual(['grind_size: 14 → emptied']);
  });

  it('says of a typed grind size that it is for the grinder before, once', () => {
    const brews = [
      ...BREWS,
      brewAt(5, { ...BREWS[2], mill: 'comandante', grind_size: '11' }),
    ];

    expect(
      after(
        (brew) => brew.types('grind_size', '15').mill('comandante'),
        ESPRESSO,
        { brews },
      ),
    ).toEqual([
      'grind_size: 15 stays, own, von dir · für niche, 11 Klicks instead',
    ]);
  });

  it('is nothing where only a grind size stays that was typed for the grinder before', () => {
    const own = (brew: ChoosingBrew) =>
      brew.types('grind_size', '15').mill('comandante');
    expect(after(own)).toEqual([]);

    // But beside something else it says whose it is, as nobody should brew with it.
    const timed = [brewAt(50, { ...BREWS[2], mill_timer: 9 })];
    expect(after(own, ESPRESSO, { brews: timed })).toEqual([
      'mill_timer: 0:09 → emptied',
      'grind_size: 15 stays, own, von dir · für niche',
    ]);
    // Nor is the same number any other one, however it is written.
    const same = brewAt(5, {
      ...BREWS[2],
      mill: 'comandante',
      grind_size: '15.0',
    });
    expect(after(own, ESPRESSO, { brews: [...timed, same] })).toEqual([
      'mill_timer: 0:09 → emptied',
      'grind_size: 15 stays, own, von dir · für niche',
    ]);
  });

  it('is what other burrs of the same grinder bring', () => {
    const burrs = ['niche', 'ssp'].map((uuid) => ({
      name: uuid,
      archived: false,
      config: { uuid, unix_timestamp: 1 },
    }));
    const stored = {
      mills: [mill('niche', { burrs })],
      brews: [
        BREWS[2],
        brewAt(20, { ...BREWS[2], mill_burr: 'ssp', grind_size: '31' }),
      ],
    };

    expect(
      after((brew) => brew.mill('niche', 'ssp'), ESPRESSO, stored),
    ).toEqual(['grind_size: 14 → 31']);
  });

  it('is what another earlier brew has', () => {
    const older = brewAt(5, {
      ...BREWS[2],
      grind_size: '15',
      grind_weight: 17,
      mill: 'comandante',
    });

    expect(after((brew) => brew.source(older))).toEqual([
      'with its grinder',
      'grind_size: 14 → 15 Klicks',
      'grind_weight: 18 g → 17 g',
    ]);
    expect(after((brew) => brew.source(BREWS[2]))).toEqual([]);
  });

  it('is another source also where only an offer is new, or nothing at all', () => {
    const at = (made: number, grind_size: string) =>
      brewAt(made, { ...BREWS[2], grind_size });
    const [last, finer, same] = [at(30, '14'), at(20, '12'), at(10, '14')];
    const stored = { brews: [last, finer, same] };
    const brewing = () => new ChoosingBrew(ESPRESSO, kitchen(stored));
    const from = ({ entry }: ChoosingBrew) => filledFrom(entry.draft).brew;

    const typed = brewing().types('grind_size', '13').source(finer);
    expect(from(typed)).toBe('at 20');
    expect(told(typed.seen)).toEqual(['grind_size: 13 stays, own, 12 instead']);

    const alike = brewing().source(same);
    expect(from(alike)).toBe('at 10');
    expect(alike.seen).toBeUndefined();
    expect(from(alike.undoes())).toBe('at 30');
  });

  it('is nothing where nobody can see a difference', () => {
    const same = [BREWS[2], brewAt(50, { ...BREWS[2], bean: 'brazil' })];
    expect(
      after((brew) => brew.bean('kenya'), ESPRESSO, { brews: same }),
    ).toEqual([]);

    // The same time but for milliseconds that the app does not show, and the same setting.
    const alike = [
      brewAt(50, { ...BREWS[2], mill_timer: 9, grind_size: '14' }),
      brewAt(40, {
        ...BREWS[0],
        mill_timer: 9,
        mill_timer_milliseconds: 340,
        grind_size: '14.0',
      }),
    ];
    const stored = {
      brews: alike,
      mills: [mill('niche', { grind_scale: NUMBERS })],
    };
    expect(after((brew) => brew.bean('brazil'), ESPRESSO, stored)).toEqual([]);
    expect(
      after(
        (brew) => brew.types('grind_size', '14').bean('brazil'),
        ESPRESSO,
        stored,
      ),
    ).toEqual([]);
  });

  it('is an amount in another unit, but not the same number on another scale', () => {
    const { ML } = BREW_QUANTITY_TYPES_ENUM;
    const brews = [
      brewAt(50, { ...BREWS[3], grind_size: '26' }),
      brewAt(40, {
        ...BREWS[3],
        mill: 'niche',
        grind_size: '26.0',
        brew_quantity_type: ML,
      }),
    ];
    const mills = [MILLS[0], mill('niche', { grind_scale: NUMBERS })];

    expect(
      after((brew) => brew.source(brews[1]), V60, { brews, mills }),
    ).toEqual(['with its grinder', 'brew_quantity: 260 g → 260 ml']);
  });

  it('is nothing of a field that the form does not have', () => {
    const hidden = { ...settings(true) };
    hidden.manage_parameters = {
      ...hidden.manage_parameters,
      brew_temperature: false,
      grind_weight: false,
    };

    expect(
      after((brew) => brew.method('v60'), ESPRESSO, { settings: hidden }),
    ).toEqual([
      'with its grinder',
      'grind_size: 14 → 26 Klicks',
      'brew_quantity: – → 260 g',
    ]);
  });

  it('is only the grind size while nothing is filled in with the other method', () => {
    const single = {
      settings: settings(false),
      methods: [espresso({ prefills: true }), v60()],
    };

    expect(after((brew) => brew.method('v60'), ESPRESSO, single)).toEqual([
      'grind_size: 14 → emptied',
    ]);
    expect(
      after((brew) => brew.method('v60'), ESPRESSO, {
        settings: settings(false),
      }),
    ).toEqual([]);
  });

  it('is the grind size alone in a repeated brew, whose recipe stays', () => {
    expect(
      after((brew) => brew.method('v60').mill('comandante'), {
        by: 'repeat',
        brew: BREWS[2],
      }),
    ).toEqual(['grind_size: – → 26 Klicks']);
  });

  it('is a time that was typed and has no field any more', () => {
    const { manage_parameters } = espresso({ prefills: true });
    const methods = [
      espresso({
        use_custom_parameters: true,
        manage_parameters: { ...manage_parameters, brew_time: false },
      }),
      v60(),
    ];
    const typed = new ChoosingBrew(V60, kitchen({ mills: MILLS, methods }))
      .types('brew_time', '4:00')
      .method('espresso');

    expect(told(typed.seen)).toContain('brew_time: 4:00 → dropped');
  });

  it('is the dose as well, where a bean is taken out of several', () => {
    const blend = (brew: ChoosingBrew, second = 'brazil') =>
      brew
        .adds(second)
        .types('grind_weight', '10', 0)
        .types('grind_weight', '8', 1);

    expect(after((brew) => blend(brew).takesOut(0))).toEqual([
      'grind_size: 14 → 13',
      'grind_weight: 18 g → 8 g',
    ]);
    expect(after((brew) => blend(brew).takesOut(1))).toEqual([
      'grind_weight: 18 g → 10 g',
    ]);
    // Another bean has the dose of the one before.
    expect(after((brew) => blend(brew, 'peru').bean('brazil', 0))).toEqual([
      'grind_size: 14 → 13',
    ]);
    expect(after((brew) => blend(brew).bean('peru', 1))).toEqual([]);
  });

  it('leaves out what was entered since, and tells of an offer that was taken', () => {
    const typed = (brew: ChoosingBrew) =>
      brew.types('grind_weight', '18,5').method('v60');

    expect(
      after((brew) => typed(brew).types('grind_size', '27')),
    ).not.toContain(jasmine.stringContaining('grind_size'));
    expect(after((brew) => typed(brew).takes('grind_weight'))).toContain(
      'grind_weight: 18,5 g → 16 g',
    );
  });

  describe('in a brew that is stored, or whose shot is over', () => {
    const methods = [
      espresso({ tools: [tool('tamper'), tool('scale')] }),
      v60(),
    ];
    const made = {
      ...BREWS[2],
      method_of_preparation_tools: ['tamper', 'scale'],
    } as unknown as IBrew;
    const stored = { methods, mills: MILLS, brews: [made as object] } as never;

    it('is what goes with its method', () => {
      const TOOLS = 'method_of_preparation_tool: tamper, scale → emptied';
      const edit: BrewWay = { by: 'edit', brew: made };

      expect(after((brew) => brew.method('v60'), edit, stored)).toEqual([
        TOOLS,
      ]);
      expect(
        after(
          (brew) => brew.brews({ beverage: 36 }).method('v60'),
          ESPRESSO,
          stored,
        ),
      ).toEqual([TOOLS]);
      // A grind size that was only taken over is not one that somebody has entered.
      expect(
        after(
          (brew) =>
            brew.brews({ beverage: 36 }).mill('comandante').method('v60'),
          ESPRESSO,
          stored,
        ),
      ).toEqual([TOOLS]);
    });

    it('is nothing with another bean or grinder, as nothing follows', () => {
      const edit: BrewWay = { by: 'edit', brew: made };

      expect(after((brew) => brew.bean('brazil'), edit, stored)).toEqual([]);
      expect(after((brew) => brew.mill('comandante'), edit, stored)).toEqual(
        [],
      );
    });
  });

  it('is what nobody stores any more after the shot, as its field has gone', () => {
    const shot = { beverage: 36 };
    const noTemperature = v60({
      use_custom_parameters: true,
      manage_parameters: {
        ...settings(true).manage_parameters,
        brew_temperature: false,
      },
    });
    const warm = (brew: ChoosingBrew) =>
      brew.types('brew_temperature', '92').brews(shot).method('v60');
    expect(
      after(warm, ESPRESSO, { methods: [espresso(), noTemperature] }),
    ).toEqual(['brew_temperature: 92 °C → dropped']);

    const mills = [mill('comandante', { has_timer: false }), mill('niche')];
    const timed = (brew: ChoosingBrew) =>
      brew.types('mill_timer', '0:09').brews(shot).mill('comandante');
    expect(after(timed, ESPRESSO, { mills })).toEqual([
      jasmine.stringMatching(/^mill_timer: .*dropped$/) as never,
    ]);
  });

  it('is the dose of the bean that is left of several, where the form has that again', () => {
    const noDose = v60({
      use_custom_parameters: true,
      manage_parameters: {
        ...settings(true).manage_parameters,
        grind_weight: false,
      },
    });
    const back = (brew: ChoosingBrew) =>
      brew
        .bean('kenya')
        .adds('brazil')
        .types('grind_weight', '7', 0)
        .types('grind_weight', '5', 1)
        .method('v60')
        .takesOut(1)
        .method('espresso');

    const stored = { methods: [espresso(), noDose], brews: [] };
    expect(after(back, ESPRESSO, stored)).toEqual(['grind_weight: – → 7 g']);
  });

  it('is not what somebody has entered since in a field that came with the choice', () => {
    const stored = { brews: [] };
    const typed = (brew: ChoosingBrew) =>
      brew.method('v60').types('brew_quantity', '250').types('note', 'sweet');

    expect(after(typed, ESPRESSO, stored)).toEqual([]);
  });

  it('is nothing of a clock that counts right now', () => {
    const timed = [brewAt(50, { ...BREWS[2], mill_timer: 9 })];
    const brew = new ChoosingBrew(
      ESPRESSO,
      kitchen({ mills: MILLS, brews: timed }),
    ).mill('comandante');
    const { facts } = brew;
    const ticking = new Set(['mill_timer'] as const);

    expect(told(brew.seen)).toContain('mill_timer: 0:09 → emptied');
    expect(
      told(
        seenChange({
          ...facts,
          now: { ...facts.now, facts: { ...facts.now.facts, ticking } },
        }),
      ),
    ).toEqual(['grind_size: 14 → emptied']);
  });

  it('is told no more once the brew has started that was chosen for', () => {
    expect(
      after((brew) => brew.method('v60').brews({ beverage: 250 })),
    ).toEqual([]);
    expect(after((brew) => brew.method('v60').imports(250))).toEqual([]);
  });

  it('is nothing as long as nothing was chosen, and after an undo', () => {
    expect(after((brew) => brew)).toEqual([]);
    expect(after((brew) => brew.method('v60').undoes())).toEqual([]);
  });

  describe('of the weight that the brew is stopped at', () => {
    const { SANREMO_YOU } = PreparationDeviceType;
    const { PROFILE_P1_CONTROLLING } = SanremoYOUMode;
    const machine = (stopWeightStart: string, brewStopAtWeightP1 = 36) => ({
      connectedPreparationDevice: {
        type: SANREMO_YOU,
        url: '',
        customParams: { stopWeightStart, brewStopAtWeightP1 },
      },
    });
    const stoppedAt = (at: number, bean: string, stopAtWeight: number) =>
      brewAt(at, {
        ...BREWS[2],
        bean,
        grind_size: '14',
        method_of_preparation_tools: ['tamper'],
        ...({
          preparationDeviceBrew: {
            type: SANREMO_YOU,
            params: { selectedMode: PROFILE_P1_CONTROLLING, stopAtWeight },
          },
        } as object),
      });
    const at = (start: string, fixed?: number): Partial<Kitchen> => ({
      methods: [
        espresso({
          ...machine(start, fixed),
          tools: [tool('tamper')],
        } as object),
        v60(),
      ],
      brews: [stoppedAt(50, 'kenya', 40), stoppedAt(40, 'brazil', 34)],
    });

    it('is the one of the other bean, or none with a method without a machine', () => {
      expect(
        after((brew) => brew.bean('brazil'), ESPRESSO, at('bean')),
      ).toEqual(['stop: 40 g → 34 g']);
      expect(after((brew) => brew.method('v60'), ESPRESSO, at('bean'))).toEqual(
        [
          'grind_size: 14 → emptied',
          'grind_weight: 18 g → emptied',
          'brew_temperature: 93 °C → emptied',
          'stop: 40 g → dropped',
          'method_of_preparation_tool: tamper → emptied',
        ],
      );
      expect(
        after((brew) => brew.method('espresso'), V60, at('bean')),
      ).toContain('stop: – → 34 g');
    });

    it('is told without a typed grind size that the other bean has as well, written otherwise', () => {
      const stored = at('bean');
      const [last, other] = stored.brews;
      const alike = {
        ...stored,
        mills: [mill('niche', { grind_scale: NUMBERS })],
        brews: [last, { ...other, grind_size: '14.0' }],
      };
      const choose = (brew: ChoosingBrew) =>
        brew.types('grind_size', '14').bean('brazil');

      expect(after(choose, ESPRESSO, alike)).toEqual(['stop: 40 g → 34 g']);
    });

    it('is off where the bean has none, or its machine', () => {
      const off = { ...at('bean'), brews: [stoppedAt(50, 'kenya', 40)] };
      const none = {
        ...off,
        methods: [espresso(machine('bean', 0) as object), v60()],
      };

      expect(after((brew) => brew.bean('brazil'), ESPRESSO, off)).toEqual([
        'stop: 40 g → 36 g',
      ]);
      expect(after((brew) => brew.bean('brazil'), ESPRESSO, none)).toEqual([
        'stop: 40 g → off',
      ]);
    });

    it('stays as it was typed, beside the one of the bean', () => {
      const typed = (brew: ChoosingBrew) => brew.stopsAt('38,5').bean('brazil');

      expect(after(typed, ESPRESSO, at('bean'))).toEqual([
        'stop: 38,5 g stays, own, 34 g instead',
      ]);
      expect(
        after((brew) => typed(brew).takes('stop'), ESPRESSO, at('bean')),
      ).toEqual(['stop: 38,5 g → 34 g']);
      // Once another one was typed the choice has nothing to do with it any more.
      expect(
        after(
          (brew) => typed(brew).stopsAt('39').takes('stop'),
          ESPRESSO,
          at('bean'),
        ),
      ).toEqual([]);
      expect(
        after((brew) => typed(brew).stopsAt('39'), ESPRESSO, at('bean')),
      ).toEqual([]);
      for (const since of ['39', '40']) {
        expect(
          after(
            (brew) => brew.bean('brazil').stopsAt(since),
            ESPRESSO,
            at('bean'),
          ),
        ).toEqual([]);
      }
    });

    it('comes back as it was typed, whatever else was set at the machine since', () => {
      const brew = new ChoosingBrew(ESPRESSO, kitchen(at('bean')))
        .stopsAt('38,5')
        .bean('brazil')
        .setsAtMachine({ lag_time: 1 })
        .takes('stop');
      expect(told(brew.seen)).toEqual(['stop: 38,5 g → 34 g']);

      const { entry, stop } = brew.undoes();
      expect([stop, entry.stopFrom]).toEqual([38.5, 'own']);
      expect(entry.machine.params).toEqual(
        jasmine.objectContaining({ lag_time: 1 }),
      );
    });

    it('is not taken any more once the brew is under way', () => {
      const brew = new ChoosingBrew(ESPRESSO, kitchen(at('bean')))
        .stopsAt('38,5')
        .bean('brazil')
        .brews({ beverage: 30 })
        .takes('stop');

      expect(brew.stop).toBe(38.5);
    });

    it('goes neither by the grinder nor by another bean than the first', () => {
      const typed = (brew: ChoosingBrew) => brew.stopsAt('38,5');
      expect(
        after((brew) => typed(brew).mill('comandante'), ESPRESSO, at('bean')),
      ).toEqual(['grind_size: 14 → emptied']);
      expect(
        after(
          (brew) =>
            typed(brew)
              .adds('brazil')
              .types('grind_weight', '10', 0)
              .types('grind_weight', '8', 1)
              .takesOut(1),
          ESPRESSO,
          at('bean'),
        ),
      ).toEqual(['grind_weight: 18 g → 10 g']);
    });

    it('stays that of a repeated brew, whatever bean it is made with', () => {
      const stored = at('bean');
      const way: BrewWay = { by: 'repeat', brew: stored.brews[0] };

      expect(
        after((brew) => brew.stopsAt('38,5').bean('brazil'), way, stored),
      ).toEqual([]);
      expect(after((brew) => brew.bean('brazil'), way, stored)).toEqual([]);

      // Also with another method that has the same machine.
      const [first] = stored.methods;
      const lever = { ...first, name: 'lever', config: { uuid: 'lever' } };
      const both = { ...stored, methods: [first, lever as typeof first] };
      expect(
        after((brew) => brew.stopsAt('38,5').method('lever'), way, both),
      ).not.toContain(jasmine.stringContaining('stop'));
    });

    it('stays once the shot is over, and nothing is offered for that', () => {
      expect(
        after(
          (brew) => brew.stopsAt('38,5').brews({ beverage: 38 }).bean('brazil'),
          ESPRESSO,
          at('bean'),
        ),
      ).toEqual([]);
    });

    it('goes on with a webhook, which stops a filter at the same weight', () => {
      const plug = {
        webhook: {
          active: true,
          url: 'http://plug.local',
          defaultTargetWeight: 36,
        },
      };
      const brew = new ChoosingBrew(ESPRESSO, kitchen({ mills: MILLS }), plug);

      expect(told(brew.method('v60').seen)).not.toContain(
        jasmine.stringContaining('stop'),
      );
    });
  });
});

describe('the undo of a choice in a brew with several beans', () => {
  const blend = () =>
    new ChoosingBrew(ESPRESSO, kitchen({ mills: MILLS }))
      .bean('kenya')
      .adds('brazil')
      .types('grind_weight', '10', 0)
      .types('grind_weight', '8', 1);
  const doses = ({ stores }: ChoosingBrew) => [
    stores.grind_weight,
    ...beanPartsOfBrew(stores as never).map(
      ({ bean, grind_weight }) => `${bean} ${grind_weight}`,
    ),
  ];
  const CHOICES: Record<string, (brew: ChoosingBrew) => ChoosingBrew> = {
    'another grinder': (brew) => brew.mill('comandante'),
    'another method': (brew) => brew.method('v60'),
    'another grinder after the shot': (brew) =>
      brew.brews({ beverage: 36 }).mill('comandante'),
  };

  for (const [choice, chooses] of Object.entries(CHOICES)) {
    it(`leaves a weight that was typed since, and the others with it: ${choice}`, () => {
      const brew = chooses(blend()).types('grind_weight', '9', 1).undoes();

      expect(doses(brew)).toEqual([19, 'kenya 10', 'brazil 9']);
    });
  }

  it('brings only the bean back that was the choice, and leaves the weights that were typed', () => {
    const other = blend().bean('peru', 0).types('grind_weight', '12', 0);
    expect(doses(other.undoes())).toEqual([20, 'kenya 12', 'brazil 8']);

    const fewer = blend()
      .adds('peru')
      .types('grind_weight', '3', 2)
      .takesOut(0)
      .types('grind_weight', '5', 0);
    expect(doses(fewer.undoes())).toEqual([
      18,
      'kenya 10',
      'brazil 5',
      'peru 3',
    ]);
  });
});

describe('a repeated brew', () => {
  it('keeps its grind size where that is not repeated with the other method', () => {
    const stored = kitchen({
      mills: MILLS,
      settings: settings(true, {
        repeat_coffee_parameters: repeats(['grind_weight', 'mill']),
      }),
    });
    const brew = new ChoosingBrew({ by: 'repeat', brew: BREWS[2] }, stored);

    expect(told(brew.method('v60').seen)).toEqual([]);
  });
});
