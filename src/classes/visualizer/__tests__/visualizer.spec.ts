import BaristamodeBrew from '../../brew/baristamodeBrew';
import { Brew, BrewInstanceHelper } from '../../brew/brew';
import { Mill } from '../../mill/mill';
import { Vessel } from '../../vessel/vessel';
import { Visualizer } from '../visualizer';

describe('Visualizer', () => {
  describe('mapBrew', () => {
    function withChangeInfo<T extends Brew | BaristamodeBrew>(_brew: T): T {
      _brew.brew_time = 27;
      _brew.config.uuid = 'brew-1';
      _brew.config.unix_timestamp = 1700000000;
      _brew.config.created_at = 1690000000000;
      _brew.config.updated_at = 1700000000000;
      _brew.config.rev = 3;
      _brew.config.updated_by = 'device-a';
      return _brew;
    }

    for (const [name, create] of [
      ['brew', () => new Brew()],
      ['barista mode brew', () => new BaristamodeBrew()],
    ] as const) {
      it(`takes the time of a ${name} but neither its id nor its change info`, () => {
        const brew = withChangeInfo(create());
        const visualizer = new Visualizer();

        visualizer.mapBrew(brew);

        expect(visualizer.brew.brew_time).toBe(27);
        const text = JSON.stringify(visualizer);
        const sent = JSON.parse(text) as { brew: { config: unknown } };
        expect(sent.brew.config).toEqual({ unix_timestamp: 1700000000 });
        expect(text).not.toContain('brew-1');
        expect(text).not.toContain('device-a');
      });
    }

    it('leaves the config of the brew as it is, also when the visualizer data changes', () => {
      const brew = withChangeInfo(new Brew());
      const before = structuredClone(brew.config);
      const visualizer = new Visualizer();

      visualizer.mapBrew(brew);
      visualizer.brew.config.unix_timestamp = 1;

      expect(visualizer.brew.config).not.toBe(brew.config);
      expect({ ...brew.config }).toEqual({ ...before });
    });

    it('sends name and empty weight of the vessel of the brew', () => {
      const brew = new Brew();
      brew.vessel = 'v1';
      const vessel = new Vessel();
      vessel.name = 'Carafe';
      vessel.weight = 238.5;
      BrewInstanceHelper.vessels.v1 = vessel;
      const visualizer = new Visualizer();

      visualizer.mapBrew(brew);
      BrewInstanceHelper.setEntryAmountBackToZero();

      expect(visualizer.brew.vessel_name).toBe('Carafe');
      expect(visualizer.brew.vessel_weight).toBe(238.5);
    });

    it('sends no vessel for a brew without one', () => {
      const visualizer = new Visualizer();

      visualizer.mapBrew(new Brew());

      expect(visualizer.brew.vessel_name).toBe('');
      expect(visualizer.brew.vessel_weight).toBe(0);
    });
  });
  describe('mapBeanShares', () => {
    it('adds the shares of several beans to the note, nothing for one bean', () => {
      const visualizer = new Visualizer();
      visualizer.mapBeanShares('');
      expect(visualizer.brew.note).toBe('');

      visualizer.mapBeanShares('A 9 g, B 9 g');
      expect(visualizer.brew.note).toBe('A 9 g, B 9 g');

      visualizer.brew.note = 'Sweet';
      visualizer.mapBeanShares('A 9 g, B 9 g');
      expect(visualizer.brew.note).toBe('Sweet\nA 9 g, B 9 g');
    });
  });

  describe('mapMill', () => {
    it('names the burrs of a brew in brackets after the grinder', () => {
      const mill = new Mill();
      mill.name = 'DF64 Gen 2';
      const visualizer = new Visualizer();

      visualizer.mapMill(mill, 'SSP MP');
      expect(visualizer.mill.name).toBe('DF64 Gen 2 (SSP MP)');

      visualizer.mapMill(mill);
      expect(visualizer.mill.name).toBe('DF64 Gen 2');
    });
  });
});
