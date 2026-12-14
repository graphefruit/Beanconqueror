import { Brew } from '../../../../classes/brew/brew';
import { BrewBrewingComponent } from '../brew-brewing.component';

describe('BrewBrewingComponent small actions', () => {
  function brewing(fields: Record<string, unknown>): BrewBrewingComponent {
    return Object.assign(
      Object.create(BrewBrewingComponent.prototype),
      fields,
    ) as BrewBrewingComponent;
  }

  describe('rating pin', () => {
    const component = brewing({});

    it('shows the rating with at most two decimals', () => {
      expect(component.pinFormatter(3.456)).toBe('3.46');
      expect(component.pinFormatter('4')).toBe('4');
    });

    it('shows 0 for a value that is no number', () => {
      expect(component.pinFormatter('')).toBe('0');
      expect(component.pinFormatter(undefined)).toBe('0');
    });
  });

  describe('pressure profile link', () => {
    it('opens a given link outside the app and nothing without one', () => {
      const uiHelper = jasmine.createSpyObj('UIHelper', [
        'openExternalWebpage',
      ]);
      const component = brewing({ uiHelper });

      component.openURL('https://example.org/profile');
      component.openURL('');

      expect(uiHelper.openExternalWebpage).toHaveBeenCalledOnceWith(
        'https://example.org/profile',
      );
    });
  });

  describe('changing the method', () => {
    let data: Brew;
    let device: { instancePreparationDevice: jasmine.Spy };
    let graph: { redrawGraph: jasmine.Spy };
    let checkChanges: jasmine.Spy;

    function component(
      timerRunning: boolean | undefined,
    ): BrewBrewingComponent {
      data = new Brew();
      data.method_of_preparation_tools = ['tool-a', 'tool-b'];
      device = {
        instancePreparationDevice: jasmine
          .createSpy('instancePreparationDevice')
          .and.resolveTo(),
      };
      graph = { redrawGraph: jasmine.createSpy('redrawGraph') };
      const result = brewing({
        data,
        brewBrewingPreparationDeviceEl: device,
        brewBrewingGraphEl: graph,
        timer:
          timerRunning === undefined
            ? undefined
            : { isTimerRunning: () => timerRunning },
      });
      checkChanges = spyOn(result, 'checkChanges');
      return result;
    }

    beforeEach(() => jasmine.clock().install());
    afterEach(() => jasmine.clock().uninstall());

    it('empties the tools, connects the device of the method and redraws the graph', async () => {
      component(false).resetPreparationTools();

      jasmine.clock().tick(150);
      await Promise.resolve();

      expect(data.method_of_preparation_tools).toEqual([]);
      expect(device.instancePreparationDevice).toHaveBeenCalledTimes(1);
      expect(checkChanges).toHaveBeenCalledTimes(1);
      expect(graph.redrawGraph).toHaveBeenCalledTimes(1);
    });

    it('leaves the graph of a running brew alone', async () => {
      component(true).resetPreparationTools();

      jasmine.clock().tick(150);
      await Promise.resolve();

      expect(graph.redrawGraph).not.toHaveBeenCalled();
    });

    it('still updates the form when the device cannot connect', async () => {
      const form = component(false);
      device.instancePreparationDevice.and.rejectWith(new Error('offline'));
      form.resetPreparationTools();

      jasmine.clock().tick(150);
      await Promise.resolve();
      await Promise.resolve();

      expect(checkChanges).toHaveBeenCalledTimes(1);
    });
  });
});
