import { SessionByHand } from '../../../../brew-session/__tests__/session-by-hand';
import { useFakeClock } from '../../../../test-utils/fake-clock';
import type { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { graphOn } from './graph-on';

describe('BrewBrewingGraphComponent time axis on timer ticks', () => {
  useFakeClock();

  let hand: SessionByHand;
  let component: BrewBrewingGraphComponent;
  let updateChart: jasmine.Spy;

  beforeEach(() => {
    hand = new SessionByHand();
    component = graphOn(hand);
    updateChart = spyOn(component, 'updateChart').and.stub();
  });

  afterEach(() => hand.run.dispose());

  const showAt = (seconds: number) =>
    hand.run.clock.set({ seconds, milliseconds: 0 });

  it('moves the axis once per timer second while no sample comes', () => {
    hand.run.clock.start();
    showAt(21);
    component.moveTimeAxis();
    // Ticks of the milliseconds display fall within the same second.
    component.moveTimeAxis();
    showAt(22);
    component.moveTimeAxis();

    expect(updateChart).toHaveBeenCalledTimes(2);
  });

  it('leaves the axis to the samples while they come', () => {
    hand.run.clock.start();
    hand.chart.append('pressure', 21.5, 9);
    showAt(22);
    component.moveTimeAxis();

    expect(updateChart).not.toHaveBeenCalled();
  });

  it('does nothing while the timer stands', () => {
    showAt(30);
    component.moveTimeAxis();

    expect(updateChart).not.toHaveBeenCalled();
  });
});
