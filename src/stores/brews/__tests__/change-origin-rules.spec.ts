import { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import { SanremoYOUMode } from '../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import type { IBrew } from '../../../interfaces/brew/iBrew';
import type { DraftField } from '../brew-draft';
import type { BrewWay } from '../brew-entry-open-rules';
import { changeOrigins, type ChangeOrigin } from '../change-origin-rules';
import { ChoosingBrew, type ChoosingSources } from './choosing-brew';
import {
  brewAt,
  BREWS,
  espresso,
  kitchen,
  list,
  mill,
  settings,
  sourcesOf,
  tool,
  v60,
  type Kitchen,
} from './kitchen-to-brew-in';

const ESPRESSO: BrewWay = { by: 'method', method: 'espresso' };

/** The method with a list of its own of what is filled in, but for these. */
const without = (...never: DraftField[]) => ({
  use_custom_parameters: true,
  prefills: true,
  default_last_coffee_parameters: {
    ...list(),
    ...Object.fromEntries(never.map((field) => [field, false])),
  },
});

describe('where the values come from that a choice has brought', () => {
  const after = (
    choose: (brew: ChoosingBrew) => ChoosingBrew,
    stored: Partial<Kitchen> = {},
    { way = ESPRESSO, vessel = '' }: { way?: BrewWay; vessel?: string } = {},
  ): readonly ChangeOrigin[] => {
    const all = kitchen(stored);
    const choice = sourcesOf(all, {
      vesselOf: (method) => (method === 'v60' ? vessel : ''),
    });
    const given: Partial<ChoosingSources> = { choice };
    const { facts, seen } = choose(new ChoosingBrew(way, all, given));
    return seen ? changeOrigins(facts, seen, choice) : [];
  };
  const OF_V60 = { by: 'brew', at: 40, isOffered: false } as const;

  it('is one earlier brew for the recipe of another method, with its grinder and grind size', () => {
    expect(after((brew) => brew.method('v60'))).toEqual([OF_V60]);
  });

  it('is that brew also where its values are empty, or only offered', () => {
    const bare = { ...BREWS[3], brew_temperature: 0, grind_size: '' };
    const brews = [BREWS[2], brewAt(40, { ...bare, mill: 'niche' })];
    expect(after((brew) => brew.method('v60'), { brews })).toContain(OF_V60);

    const typed = (brew: ChoosingBrew) =>
      brew.types('grind_weight', '17').types('brew_temperature', '90');
    const dry = brewAt(40, { ...bare, brew_temperature: 95, brew_quantity: 0 });
    expect(
      after((brew) => typed(brew).types('grind_size', '9').method('v60'), {
        brews: [BREWS[2], { ...dry, mill: 'niche' }],
      }),
    ).toEqual([{ ...OF_V60, isOffered: true }]);
  });

  it('is that brew for what it has, and for its grinder alone', () => {
    const typed = (brew: ChoosingBrew) => brew.types('grind_weight', '17');
    const same = { ...BREWS[2], method_of_preparation: 'v60' };
    const ofV60 = (values: object) => ({
      brews: [BREWS[2], brewAt(40, { ...same, ...values })],
    });

    // One value was taken over, and one is only offered.
    expect(
      after(
        (brew) => typed(brew).method('v60'),
        ofV60({ grind_weight: 16, brew_temperature: 95 }),
      ),
    ).toEqual([OF_V60]);
    // A dose is offered, but the grinder has come along.
    expect(
      after(
        (brew) => typed(brew).method('v60'),
        ofV60({ grind_weight: 16, mill: 'comandante' }),
      ),
    ).toEqual([OF_V60]);
    expect(
      after((brew) => brew.method('v60'), ofV60({ mill: 'comandante' })),
    ).toEqual([OF_V60]);
  });

  it('is not that brew where nothing of it can be seen', () => {
    const TEA = { ...BREWS[3], ...BREWS[2], method_of_preparation: 'v60' };
    const methods = [espresso({ tools: [tool('tamper')] }), v60()];
    const made = {
      ...BREWS[2],
      method_of_preparation_tools: ['tamper'],
    } as object;
    const tools = { methods, brews: [made, brewAt(40, TEA)] } as object;
    const lost = (brew: ChoosingBrew) => brew.method('v60');
    // Only the tool goes, and the water with the way back.
    expect(
      after((brew) => brew.types('brew_quantity', '260').method('v60'), tools),
    ).toEqual([]);
    expect(
      after((brew) => lost(brew).method('espresso'), {
        brews: [BREWS[2], brewAt(40, { ...TEA, brew_quantity: 260 })],
      }),
    ).toEqual([]);

    // The temperature that was weighed stays, and the grind size is that of another brew.
    const cold = { ...TEA, brew_quantity: 0, brew_temperature: 90 };
    expect(
      after(
        (brew) =>
          brew
            .mill('comandante')
            .mill('niche')
            .gets('brew_temperature', { brew_temperature: 93 })
            .method('v60'),
        {
          brews: [
            BREWS[2],
            brewAt(40, { ...cold, mill: 'comandante' }),
            brewAt(5, { ...cold, bean: 'brazil', grind_size: '22' }),
          ],
        },
      ),
    ).toEqual([{ by: 'mill', fields: ['grind_size'] }]);
  });

  it('is another one for the grind size where the grinder stays that somebody has chosen', () => {
    const brews = [
      ...BREWS,
      brewAt(5, { ...BREWS[1], mill: 'niche', grind_size: '22' }),
    ];
    const chosen = (brew: ChoosingBrew) =>
      brew.mill('comandante').mill('niche').method('v60');

    expect(after(chosen, { brews })).toEqual([
      OF_V60,
      { by: 'mill', fields: ['grind_size'] },
    ]);
  });

  it('is the last brew with a bean, else the last one with the grinder', () => {
    expect(after((brew) => brew.bean('brazil'))).toEqual([
      { by: 'bean', fields: ['grind_size'] },
    ]);
    expect(
      after((brew) => brew.bean('brazil').bean('peru'), {
        beans: [...kitchen().beans],
      }),
    ).toEqual([{ by: 'mill', fields: ['grind_size'] }]);
    // Also of one that is only offered.
    expect(
      after((brew) => brew.types('grind_size', '9').bean('brazil')),
    ).toEqual([{ by: 'bean', fields: ['grind_size'] }]);
  });

  it('is told apart for each setting of a grinder', () => {
    const on = (at: number, values: object) =>
      brewAt(at, {
        ...BREWS[2],
        mill: 'comandante',
        grind_size: '',
        ...values,
      });
    const brews = [
      BREWS[2],
      on(20, { grind_size: '11', mill_timer: 8 }),
      on(25, { bean: 'brazil', mill_speed: 90 }),
    ];

    expect(after((brew) => brew.mill('comandante'), { brews })).toEqual([
      { by: 'bean', fields: ['grind_size', 'mill_timer'] },
      { by: 'mill', fields: ['mill_speed'] },
    ]);
  });

  it('is nowhere yet with a method or a grinder that nobody has used so', () => {
    const aeropress = v60({
      name: 'aeropress',
      config: { uuid: 'aeropress', unix_timestamp: 1 },
    });
    const methods = [espresso(), v60(), aeropress];

    expect(after((brew) => brew.method('aeropress'), { methods })).toEqual([
      { by: 'noBrew' },
    ]);
    expect(after((brew) => brew.mill('comandante'))).toEqual([
      { by: 'noGrind' },
    ]);
    // The recipe is there, but no brew with it on the grinder that stays.
    expect(
      after((brew) => brew.mill('comandante').mill('niche').method('v60')),
    ).toEqual([OF_V60, { by: 'noGrind' }]);
  });

  it('says that there is none yet for whatever is empty since then, and for nothing else', () => {
    const only = { brews: [BREWS[2]] };
    const lost = (brew: ChoosingBrew) => brew.method('v60');
    const own = (brew: ChoosingBrew) =>
      brew.types('grind_weight', '18').types('brew_temperature', '93');

    expect(after((brew) => lost(own(brew)), only)).toEqual([{ by: 'noBrew' }]);
    expect(after((brew) => lost(brew.types('grind_size', '14')), only)).toEqual(
      [{ by: 'noBrew' }],
    );
    expect(
      after((brew) => brew.method('v60'), only, {
        way: { by: 'repeat', brew: BREWS[2] },
      }),
    ).toEqual([{ by: 'noBrew' }]);

    // Nothing was there before, but for the accessories that belong to the method.
    const bare = {
      methods: [espresso({ tools: [tool('tamper')] }), v60()],
      brews: [],
    };
    const tamped = (brew: ChoosingBrew) =>
      brew.gets(
        'method_of_preparation_tool',
        { method_of_preparation_tools: ['tamper'] },
        'own',
      );
    expect(after((brew) => lost(tamped(brew)), bare)).toEqual([]);
    // The dose has gone with its bean, whatever was brewed before.
    expect(
      after(
        (brew) => brew.adds('kenya').types('grind_weight', '18', 0).takesOut(0),
        bare,
      ),
    ).toEqual([]);
  });

  it('is not looked up while nothing is filled in, everywhere or with this method', () => {
    const lost = (brew: ChoosingBrew) => brew.method('v60');
    const methods = [espresso({ prefills: true }), v60()];
    const single = { settings: settings(false), methods };
    expect(after(lost, single)).toEqual([{ by: 'off', isElsewhere: true }]);

    const taken = { by: 'repeat', brew: BREWS[2] } as const;
    const off = { settings: settings(false) };
    expect(
      after((brew) => brew.mill('comandante'), off, { way: taken }),
    ).toEqual([{ by: 'noGrind' }]);
    // An own grind size is offered another one all the same.
    expect(
      after(
        (brew) =>
          brew
            .types('grind_size', '9')
            .types('mill_timer', '8')
            .method('v60')
            .mill('comandante'),
        off,
      ),
    ).toEqual([{ by: 'bean', fields: ['grind_size'] }]);
  });

  it('is not looked up for a setting that is never filled in with this method', () => {
    const methods = [espresso(), v60(without('grind_size'))];

    expect(after((brew) => brew.method('v60'), { methods })).toEqual([
      OF_V60,
      { by: 'notFilled', fields: ['grind_size'] },
    ]);
    expect(
      after((brew) => brew.types('brew_temperature', '93').method('v60'), {
        methods,
        brews: [{ ...BREWS[2], grind_weight: 0 }],
      }),
    ).toEqual([{ by: 'notFilled', fields: ['grind_size'] }]);
  });

  it('is the vessel that was used last with the method', () => {
    expect(
      after((brew) => brew.method('v60'), {}, { vessel: 'server' }),
    ).toEqual([OF_V60, { by: 'vessel' }]);

    const same = { ...BREWS[2], method_of_preparation: 'v60' };
    expect(
      after(
        (brew) => brew.method('v60'),
        { brews: [BREWS[2], brewAt(40, same)] },
        { vessel: 'server' },
      ),
    ).toEqual([{ by: 'vessel' }]);
  });

  describe('is the page of the machine for the weight that stops it', () => {
    const { SANREMO_YOU } = PreparationDeviceType;
    const { PROFILE_P1_CONTROLLING } = SanremoYOUMode;
    const connected = (stopWeightStart: string) => ({
      connectedPreparationDevice: {
        type: SANREMO_YOU,
        url: '',
        customParams: { stopWeightStart, brewStopAtWeightP1: 36 },
      },
    });
    const stoppedAt = (at: number, values: object, stopAtWeight: number) => ({
      ...brewAt(at, { ...BREWS[2], ...values }),
      preparationDeviceBrew: {
        type: SANREMO_YOU,
        params: { selectedMode: PROFILE_P1_CONTROLLING, stopAtWeight },
      },
    });
    const KENYA = stoppedAt(50, {}, 40);
    const at = (start: string) => ({
      methods: [
        espresso(connected(start) as object),
        v60(connected('fixed') as object),
        v60({
          name: 'aeropress',
          config: { uuid: 'aeropress', unix_timestamp: 1 },
        }),
      ],
      brews: [
        KENYA,
        stoppedAt(40, { bean: 'brazil' }, 34),
        stoppedAt(45, { method_of_preparation: 'v60' }, 40),
      ],
    });

    it('or the one that it offers in the place of a typed one', () => {
      const brazil = (brew: ChoosingBrew) => brew.bean('brazil');
      expect(after(brazil, at('bean'))).toEqual([{ by: 'stop', from: 'bean' }]);
      expect(after((brew) => brazil(brew.stopsAt('39')), at('fixed'))).toEqual([
        { by: 'stop', from: 'fixed' },
      ]);
    });

    it('but not where the weight stays as it is', () => {
      const same = stoppedAt(40, { bean: 'brazil', grind_size: '13' }, 40);
      expect(
        after((brew) => brew.bean('brazil'), {
          ...at('bean'),
          brews: [KENYA, same],
        }),
      ).toEqual([{ by: 'bean', fields: ['grind_size'] }]);
    });

    it('also where nothing else moves with another method', () => {
      expect(after((brew) => brew.method('v60'), at('bean'))).toEqual([
        { by: 'stop', from: 'fixed' },
      ]);
    });

    it('but not once the shot is over, when only a weight from before comes back', () => {
      const brewed = (brew: ChoosingBrew) =>
        brew.method('aeropress').brews({ beverage: 36 }).method('v60');
      const { facts, seen } = brewed(
        new ChoosingBrew(ESPRESSO, kitchen(at('bean'))),
      );

      expect(seen.changed.map(({ of, now }) => [of, now.text])).toEqual([
        ['stop', '40'],
      ]);
      expect(changeOrigins(facts, seen, sourcesOf(kitchen()))).toEqual([]);
    });

    it('but not where none stops, or the weight was typed or repeated', () => {
      expect(after((brew) => brew.method('aeropress'), at('bean'))).toEqual([
        { by: 'noBrew' },
      ]);
      const typed = (brew: ChoosingBrew) =>
        brew.stopsAt('39').method('aeropress').method('espresso');
      expect(after(typed, at('bean'))).toEqual([
        { by: 'brew', at: 50, isOffered: false },
      ]);
      expect(
        after(
          (brew) => brew.method('aeropress').method('espresso'),
          at('bean'),
          { way: { by: 'repeat', brew: KENYA } },
        ),
      ).toEqual([{ by: 'bean', fields: ['grind_size'] }]);
    });
  });

  it('needs no word where the brew itself was chosen, or nothing follows in a stored one', () => {
    const older = brewAt(5, { ...BREWS[2], grind_size: '15' });
    expect(after((brew) => brew.source(older))).toEqual([]);

    const made = {
      ...BREWS[2],
      method_of_preparation_tools: ['tamper'],
    } as unknown as IBrew;
    const methods = [espresso({ tools: [tool('tamper')] }), v60()];
    const way = { by: 'edit', brew: made } as const;
    expect(after((brew) => brew.method('v60'), { methods }, { way })).toEqual(
      [],
    );
  });
});

describe('a grinder without a brew for this method', () => {
  it('leaves only its grind size without an origin', () => {
    const timed = [brewAt(50, { ...BREWS[2], mill_timer: 9, grind_size: '' })];
    const stored = kitchen({
      brews: timed,
      mills: [mill('comandante'), mill('niche')],
    });
    const { facts, seen } = new ChoosingBrew(ESPRESSO, stored).mill(
      'comandante',
    );

    expect(seen?.changed.map(({ of }) => of)).toEqual(['mill_timer']);
    expect(changeOrigins(facts, seen, sourcesOf(stored))).toEqual([]);
  });
});
