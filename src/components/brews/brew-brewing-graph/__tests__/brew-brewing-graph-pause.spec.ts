import { SessionByHand } from '../../../../brew-session/__tests__/session-by-hand';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import type { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { graphOn } from './graph-on';

/** What a pause is kept with, and for how long it was, is in the specs of the session. */
describe('BrewBrewingGraphComponent timer pause', () => {
  let hand: SessionByHand;
  let component: BrewBrewingGraphComponent;

  beforeEach(() => {
    hand = new SessionByHand();
    hand.choose({ style: PREPARATION_STYLE_TYPE.POUR_OVER });
    hand.run.progress.begins('button');
    component = graphOn(hand, {
      bleManager: { getScale: () => null },
      brewComponent: { checkChanges: () => undefined },
    });
    const stubs = component as unknown as Record<
      'speakBrewEnd' | 'updateChart',
      () => void
    >;
    spyOn(stubs, 'speakBrewEnd').and.stub();
    spyOn(stubs, 'updateChart').and.stub();
  });

  afterEach(() => hand.run.dispose());

  it('drops the pauses of the run before on reset, also without samples', async () => {
    hand.run.clock.start({ seconds: 3, milliseconds: 0 });
    hand.run.stop('button');
    hand.run.resume('button');
    expect(hand.chart.pauses.length).toBe(1);

    await component.timerReset();

    expect(component.flow_profile_raw.pauses).toBeUndefined();
    expect(hand.chart.pauses).toEqual([]);
  });
});
