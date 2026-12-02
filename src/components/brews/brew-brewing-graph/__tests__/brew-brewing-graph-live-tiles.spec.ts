import { Subject } from 'rxjs';

import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { itKnownWrong } from '../../../../test-utils/known-wrong';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';

/** The average flow and the live pressure tile above the graph. */
describe('BrewBrewingGraphComponent live tiles', () => {
  let component: BrewBrewingGraphComponent;
  let tile: HTMLElement;
  let pressureGraph: Subject<{ pressure: number }>;
  let brewComponent: {
    maximizeFlowGraphIsShown: boolean;
    brewPressureGraphSubject: Subject<{ pressure: number }>;
  };
  let pressureDevice: { updateZero: jasmine.Spy } | undefined;
  let connected: boolean;

  beforeEach(() => {
    tile = document.createElement('div');
    pressureGraph = new Subject();
    brewComponent = {
      maximizeFlowGraphIsShown: false,
      brewPressureGraphSubject: pressureGraph,
    };
    pressureDevice = {
      updateZero: jasmine.createSpy('updateZero').and.resolveTo(),
    };
    connected = true;
    component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype),
      {
        flow_profile_raw: new BrewFlow(),
        pressureEl: { nativeElement: tile },
        brewComponent,
        bleManager: { getPressureDevice: () => pressureDevice },
        pressureDeviceConnected: () => connected,
      },
    );
  });

  describe('average flow', () => {
    const withFlows = (...values: number[]) => {
      const internals = component as unknown as { flow_profile_raw: BrewFlow };
      internals.flow_profile_raw.waterFlow = values.map((value) => ({
        value,
      })) as never;
      return component.getAvgFlow();
    };

    it('is the mean of the flows per second above 0', () => {
      expect(withFlows(0, 2, 0, 4, 3, 0)).toBe(3);
    });

    it('is 0 without any flow above 0', () => {
      expect(withFlows()).toBe(0);
      expect(withFlows(0, 0, -1)).toBe(0);
    });
  });

  describe('pressure', () => {
    itKnownWrong(
      'shows the live pressure with its unit bar',
      "shows the bare number, '0' instead of '0 bar'",
      () => {
        component.setActualPressureInformation(0);

        expect(tile.textContent).toBe('0 bar');
      },
    );

    it('hands the live pressure to the maximized graph while it is open', () => {
      const shown: number[] = [];
      pressureGraph.subscribe((event) => shown.push(event.pressure));

      component.setActualPressureInformation(8.5);
      brewComponent.maximizeFlowGraphIsShown = true;
      component.setActualPressureInformation(9);

      expect(shown).toEqual([9]);
    });

    it('sets a connected pressure sensor to zero when the tile is tapped', () => {
      component.resetPressure();

      expect(pressureDevice.updateZero).toHaveBeenCalledTimes(1);
    });

    it('does nothing on a tap without a connected pressure sensor', () => {
      connected = false;

      component.resetPressure();

      expect(pressureDevice.updateZero).not.toHaveBeenCalled();
    });

    it('carries on when the sensor cannot be set to zero', () => {
      pressureDevice.updateZero.and.throwError('gone');

      expect(() => component.resetPressure()).not.toThrow();
    });
  });
});
