import { Brew } from '../../../../classes/brew/brew';
import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { Preparation } from '../../../../classes/preparation/preparation';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { UIHelper } from '../../../../services/uiHelper';
import { itKnownWrong } from '../../../../test-utils/known-wrong';
import { FlowSeriesBuffer } from '../../graph/flow-series-buffer';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';

/**
 * A scale with two weights sends the second one (e.g. the cup beside the
 * dripper) on its own; the graph stores it with its realtime flow and takes it
 * as the beverage quantity of a brew that is no espresso.
 */
describe('BrewBrewingGraphComponent second scale weight', () => {
  const SAMPLE_MS = 100;

  let component: BrewBrewingGraphComponent;
  let data: Brew;
  let preparation: Preparation;
  let brewComponent: {
    measured: Set<string>;
    publishBrewRatio: jasmine.Spy;
  };
  let lastWeight: number;

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 0, 1, 8, 0, 0));
    lastWeight = 0;
    preparation = new Preparation();
    preparation.style_type = PREPARATION_STYLE_TYPE.POUR_OVER;
    data = new Brew();
    spyOn(data, 'getPreparation').and.returnValue(preparation);
    brewComponent = {
      measured: new Set<string>(),
      publishBrewRatio: jasmine.createSpy('publishBrewRatio'),
    };
    component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype),
      {
        data,
        flow_profile_raw: new BrewFlow(),
        liveBuffer: new FlowSeriesBuffer(),
        flowProfileSecondTempAll: [],
        flowTime: 4,
        flowSecondTick: 2,
        flowNCalculation: 0,
        startingFlowTime: Date.now(),
        uiHelper: Object.create(UIHelper.prototype),
        brewComponent,
      },
    );
  });

  afterEach(() => jasmine.clock().uninstall());

  const raw = () => component['flow_profile_raw'];
  const realtime = () =>
    raw().realtimeFlowSecond.map((entry) => entry.flow_value);

  function weigh(...weights: number[]): void {
    for (const weight of weights) {
      jasmine.clock().tick(SAMPLE_MS);
      component['__setFlowSecondProfile']({
        actual: weight,
        old: lastWeight,
        smoothed: weight,
        oldSmoothed: lastWeight,
        notMutatedWeight: weight,
      });
      lastWeight = weight;
    }
  }

  it('stores every reading rounded to tenths with its brew time', () => {
    weigh(12.34, 12.47);

    expect(raw().weightSecond.map((entry) => entry.actual_weight)).toEqual([
      12.3, 12.5,
    ]);
    expect(raw().weightSecond[1]).toEqual(
      jasmine.objectContaining({
        brew_time: '4.2',
        old_weight: 12.3,
        actual_smoothed_weight: 12.5,
        old_smoothed_weight: 12.3,
        not_mutated_weight: 12.5,
        timestamp: '08:00:00.200',
      }),
    );
  });

  it('takes the second weight as the beverage quantity of a brew', () => {
    weigh(0, 18.26);

    expect(data.brew_beverage_quantity).toBe(18.3);
    expect(brewComponent.measured.has('brew_beverage_quantity')).toBeTrue();
    expect(brewComponent.publishBrewRatio).toHaveBeenCalled();
  });

  it('gives the realtime flow as the change of the weight per second', () => {
    weigh(0, 0, 0.3, 0.6, 0.9);

    expect(realtime().slice(-1)[0]).toBeCloseTo(2.25, 5);
    expect(raw().realtimeFlowSecond.slice(-1)[0].timestampdelta).toBe(400);
  });

  it('counts the flow over the readings of the last second once they are known', () => {
    component['flowNCalculation'] = 4;

    weigh(0, 0, 0.3, 0.6, 0.9, 1.2);

    // From the fourth last reading: 0.9 g in 300 ms.
    expect(realtime().slice(-1)[0]).toBeCloseTo(3, 5);
  });

  it('gives a flow of 0 while the weight stands still', () => {
    weigh(20, 20, 20, 20);

    expect(realtime()).toEqual([0, 0, 0, 0]);
  });

  itKnownWrong(
    'gives no endless flow when the weight changes between the first two readings',
    'stores Infinity, as the time between them counts as 0',
    () => {
      weigh(0, 0.5, 1);

      expect(realtime().every((flow) => Number.isFinite(flow))).toBeTrue();
    },
  );
});
