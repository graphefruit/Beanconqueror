import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { preparationCounts } from '../../../stores/preparations/preparation-rules';
import { OrderBrewParameter } from '../../parameter/orderBrewParameter';
import { PreparationDeviceType } from '../../preparationDevice';
import { Preparation } from '../preparation';
import { PreparationTool } from '../preparationTool';

const { ESPRESSO, POUR_OVER, FULL_IMMERSION, PERCOLATION } =
  PREPARATION_STYLE_TYPE;

/** The brew style a new method of each type starts with. */
const STYLE_OF_TYPE: Record<PREPARATION_TYPES, PREPARATION_STYLE_TYPE> = {
  CUSTOM_PREPARATION: ESPRESSO,
  METICULOUS: ESPRESSO,
  SANREMO_YOU: ESPRESSO,
  MOVE2: ESPRESSO,
  XENIA: ESPRESSO,
  GAGGIMATE: ESPRESSO,
  GAGGIUINO: ESPRESSO,
  AEROPRESS: FULL_IMMERSION,
  V60: POUR_OVER,
  CHEMEX: POUR_OVER,
  BIALETTI: PERCOLATION,
  PORTAFILTER: ESPRESSO,
  KALITA_WAVE: POUR_OVER,
  FRENCH_PRESS: FULL_IMMERSION,
  TURKISH: FULL_IMMERSION,
  AEROPRESS_INVERTED: FULL_IMMERSION,
  DRIPPER: POUR_OVER,
  DELTER_PRESS: POUR_OVER,
  COLD_BREW: FULL_IMMERSION,
  BLUE_DRIPPER: POUR_OVER,
  GINA: POUR_OVER,
  KONO: POUR_OVER,
  ORIGAMI: POUR_OVER,
  CAFELAT: ESPRESSO,
  OREA: POUR_OVER,
  COLD_DRIP: PERCOLATION,
  HAND_LEVER: ESPRESSO,
  FLAIR: ESPRESSO,
  APRIL_BREWER: POUR_OVER,
  ESPRO_BLOOM: POUR_OVER,
  FELLOW_STAGG: POUR_OVER,
  HSIAO_50: POUR_OVER,
  KARLSBADER_KANNE: POUR_OVER,
  MOCCA_MASTER: PERCOLATION,
  SIPHON: FULL_IMMERSION,
  CAFEC_FLOWER: POUR_OVER,
  DECEMBER_DRIPPER: POUR_OVER,
  DECENT_ESPRESSO: ESPRESSO,
  HARIO_SWITCH: FULL_IMMERSION,
  HARIO_WOODNECK: POUR_OVER,
  RATIO_SIX_COFFEE_BREWER: PERCOLATION,
  ROK: ESPRESSO,
  TORNADO_DUO: POUR_OVER,
  TRICOLATE: POUR_OVER,
  XBLOOM: POUR_OVER,
  MELITTA: POUR_OVER,
  CLEVER_DRIPPER: FULL_IMMERSION,
  FILTER_MACHINE: PERCOLATION,
};

describe('Preparation method', () => {
  describe('brew style of its type', () => {
    it('is set for every type there is', () => {
      for (const type of Object.values(PREPARATION_TYPES)) {
        const preparation = new Preparation();
        preparation.type = type;

        expect(preparation.getPresetStyleType())
          .withContext(type)
          .toBe(STYLE_OF_TYPE[type]);
      }
    });

    it('is filter for a type the app does not know', () => {
      const preparation = new Preparation();
      preparation.type = 'GONE_TYPE' as PREPARATION_TYPES;

      expect(preparation.getPresetStyleType()).toBe(POUR_OVER);
    });
  });

  describe('loaded from storage', () => {
    function loaded(fields: Partial<IPreparation>): Preparation {
      const stored = JSON.parse(
        JSON.stringify({ ...new Preparation(), ...fields }),
      ) as Record<string, unknown>;
      for (const key of Object.keys(stored)) {
        if (!(key in fields) && key !== 'config') {
          delete stored[key];
        }
      }
      const preparation = new Preparation();
      preparation.initializeByObject(stored as unknown as IPreparation);
      return preparation;
    }

    it('keeps the views of its card as stored, and has none when they were never changed', () => {
      const view: IPreparation['card_view'] = {
        compact: ['brew_time'],
        detailed: [],
        order: ['tds'],
      };
      const preparation = loaded({ card_view: view });

      expect(preparation.card_view).toEqual(view);
      expect(JSON.parse(JSON.stringify(preparation)).card_view).toEqual(view);
      expect('card_view' in loaded({ name: 'Old V60' })).toBeFalse();
      expect('card_view' in new Preparation()).toBeFalse();
    });

    it('shows and repeats the bean feed and takes a target over when the switches were stored before the fields', () => {
      const shown = {
        brew_time: false,
      } as IPreparation['visible_list_view_parameters'];
      const repeated = {
        repeat_coffee_active: true,
      } as unknown as IPreparation['repeat_coffee_parameters'];

      const preset = {
        brew_time: false,
      } as IPreparation['default_last_coffee_parameters'];

      const preparation = loaded({
        visible_list_view_parameters: shown,
        repeat_coffee_parameters: repeated,
        default_last_coffee_parameters: preset,
      });

      expect(
        preparation.default_last_coffee_parameters.target_weight,
      ).toBeTrue();

      // No other switch is filled in: a card would show what it never has.
      expect({ ...preparation.visible_list_view_parameters } as object).toEqual(
        { brew_time: false, mill_feed: true },
      );
      expect({ ...preparation.repeat_coffee_parameters } as object).toEqual({
        repeat_coffee_active: true,
        mill_feed: true,
        target_weight: true,
      });
    });

    it('keeps the bean feed switched off', () => {
      const off = {
        mill_feed: false,
      } as IPreparation['visible_list_view_parameters'];

      const preparation = loaded({
        visible_list_view_parameters: off,
        repeat_coffee_parameters: off,
      });

      expect(preparation.visible_list_view_parameters.mill_feed).toBeFalse();
      expect(preparation.repeat_coffee_parameters.mill_feed).toBeFalse();
    });

    it('gets a connection to no machine when it was stored before machines existed', () => {
      const preparation = loaded({ name: 'Old V60' });

      expect(preparation.connectedPreparationDevice.type).toBe(
        PreparationDeviceType.NONE,
      );
      expect(preparation.connectedPreparationDevice.customParams).toEqual({});
      expect(preparation.hasDeviceConnection()).toBeFalse();
    });

    it('keeps its machine and adds empty machine settings when none were stored', () => {
      const preparation = loaded({
        connectedPreparationDevice: {
          type: PreparationDeviceType.XENIA,
          url: 'http://xenia.local',
        } as never,
      });

      expect(preparation.connectedPreparationDevice.type).toBe(
        PreparationDeviceType.XENIA,
      );
      expect(preparation.connectedPreparationDevice.url).toBe(
        'http://xenia.local',
      );
      expect(preparation.connectedPreparationDevice.customParams).toEqual({});
      expect(preparation.hasDeviceConnection()).toBeTrue();
    });

    it('keeps the stored machine settings', () => {
      const preparation = loaded({
        connectedPreparationDevice: {
          type: PreparationDeviceType.SANREMO_YOU,
          url: 'http://sanremo.local',
          customParams: { residualLagTime: 1.1 },
        } as never,
      });

      expect(
        preparation.connectedPreparationDevice.customParams.residualLagTime,
      ).toBe(1.1);
    });

    it('keeps its brew order and can name its fields', () => {
      const order = new OrderBrewParameter();
      order.before.grind_size = 1;
      order.before.grind_weight = 2;
      const preparation = loaded({ brew_order: order });

      expect(preparation.brew_order).toBeInstanceOf(OrderBrewParameter);
      expect(preparation.brew_order.before.grind_size).toBe(1);
      expect(preparation.brew_order.getLabel('grind_size')).toBe(
        'BREW_DATA_GRIND_SIZE',
      );
    });

    it('fills its standard parameters with the defaults where nothing was stored', () => {
      const preparation = loaded({
        default_last_coffee_parameters: { grind_size: false } as never,
      });

      expect(preparation.default_last_coffee_parameters.grind_size).toBeFalse();
      expect(
        preparation.default_last_coffee_parameters.coffee_first_drip_time,
      ).toBe(
        new Preparation().default_last_coffee_parameters.coffee_first_drip_time,
      );
    });

    it('is current with an archive mark that is no yes or no; only a real yes archives it', () => {
      const damaged = ['x', 'true', 1, null].map((mark) =>
        loaded({ finished: mark as unknown as boolean }),
      );

      expect(damaged.map((preparation) => preparation.finished)).toEqual([
        false,
        false,
        false,
        false,
      ]);
      expect(preparationCounts(damaged)).toEqual({ open: 4, archive: 0 });
      expect(loaded({ finished: true }).finished).toBeTrue();
    });
  });

  describe('tools', () => {
    let preparation: Preparation;

    beforeEach(() => (preparation = new Preparation()));

    it('adds a tool under its name with an id of its own', () => {
      expect(preparation.addTool('Kettle')).toBeTrue();
      expect(preparation.addTool('Kettle')).toBeTrue();

      const [first, second] = preparation.tools;
      expect(first.name).toBe('Kettle');
      expect(first.config.uuid).toBeTruthy();
      expect(first.config.uuid).not.toBe(second.config.uuid);
    });

    it('adds no tool without a name, also not one of blanks only', () => {
      expect(preparation.addTool('')).toBeFalse();
      expect(preparation.addTool('   ')).toBeFalse();

      expect(preparation.tools).toEqual([]);
    });

    it('deletes only the tool with its id when two tools share a name', () => {
      preparation.addTool('Kettle');
      preparation.addTool('Kettle');
      const [first, second] = preparation.tools;

      expect(preparation.deleteTool(second)).toBeTrue();

      expect(preparation.tools.map((tool) => tool.config.uuid)).toEqual([
        first.config.uuid,
      ]);
    });

    it('deletes nothing for a tool it does not have', () => {
      preparation.addTool('Kettle');
      const stranger = new PreparationTool();
      stranger.config.uuid = 'unknown';

      expect(preparation.deleteTool(stranger)).toBeFalse();
      expect(preparation.tools.length).toBe(1);
    });
  });
});

describe('Preparation stored by older versions with null or numbers for text', () => {
  it('reads them as text, null as the empty default, and keeps the entry', () => {
    const stored = {
      ...JSON.parse(JSON.stringify(new Preparation())),
      name: 60,
      note: null,
      finished: true,
    };
    const preparation = new Preparation();

    preparation.initializeByObject(stored as IPreparation);

    expect(preparation.name).toBe('60');
    expect(preparation.note).toBe('');
    expect(preparation.finished).toBeTrue();
    expect(stored.name).toBe(60);
    expect(stored.note).toBeNull();
  });
});
