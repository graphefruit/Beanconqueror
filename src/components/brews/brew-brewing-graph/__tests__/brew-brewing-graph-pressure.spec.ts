import { SessionByHand } from '../../../../brew-session/__tests__/session-by-hand';
import { useFakeClock } from '../../../../test-utils/fake-clock';
import type { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { graphOn } from './graph-on';

/** What the pressure sensor is told then is in the specs of whole brews and of SensorLinks. */
describe('BrewBrewingGraphComponent when another method is chosen', () => {
  useFakeClock();

  let hand: SessionByHand;
  let component: BrewBrewingGraphComponent;
  let setUIParams: jasmine.Spy;
  let redrawGraph: jasmine.Spy;

  beforeEach(() => {
    hand = new SessionByHand();
    component = graphOn(hand);
    setUIParams = spyOn<any>(component, 'setUIParams').and.stub();
    redrawGraph = spyOn(component, 'redrawGraph').and.stub();
  });

  afterEach(() => hand.run.dispose());

  it('draws the empty graph anew, whose pressure is there for an espresso only', () => {
    component.preparationChanged();
    expect(redrawGraph).toHaveBeenCalledTimes(1);
    expect(setUIParams).toHaveBeenCalledTimes(1);
  });

  it('keeps drawing a running brew as it is', () => {
    hand.run.clock.start();
    component.preparationChanged();
    expect(redrawGraph).not.toHaveBeenCalled();
    expect(setUIParams).toHaveBeenCalledTimes(1);
  });
});
