import { SessionByHand } from '../../../../brew-session/__tests__/session-by-hand';
import type { StopCause } from '../../../../brew-session/rules/machine-stop-rules';
import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import type { ISettings } from '../../../../interfaces/settings/iSettings';
import type { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { graphOn } from './graph-on';

/** A paused timer: the graph's clock runs on, so the pause is kept with the brew. */
describe('BrewBrewingGraphComponent timer pause', () => {
  let hand: SessionByHand;
  let component: BrewBrewingGraphComponent;
  let brew: {
    coffee_blooming_time?: number;
    coffee_first_drip_time?: number;
  };
  let now: number;

  function create(settings: Partial<ISettings> = {}): void {
    hand = new SessionByHand({ settings });
    hand.choose({ style: PREPARATION_STYLE_TYPE.POUR_OVER });
    hand.run.enter({ phase: 'running', startedBy: 'button' });
    component = graphOn(hand, {
      bleManager: { getScale: () => null },
      data: brew,
      brewComponent: {
        checkChanges: () => undefined,
        takeMeasured: () => undefined,
      },
    });
    const stubs = component as unknown as Record<
      'speakBrewEnd' | 'updateChart',
      () => void
    >;
    spyOn(stubs, 'speakBrewEnd').and.stub();
    spyOn(stubs, 'updateChart').and.stub();
  }

  beforeEach(() => {
    brew = {};
    now = 1_000_000;
    spyOn(Date, 'now').and.callFake(() => now);
    create({ brew_milliseconds: true });
  });

  afterEach(() => hand.run.dispose());

  const showAt = (seconds: number, milliseconds = 0) =>
    hand.run.clock.set({ seconds, milliseconds });
  const pauseFor = async (ms: number, cause: StopCause = 'button') => {
    await component.timerPaused(cause);
    now += ms;
    await component.timerResumed('button');
  };

  it('keeps where the timer paused and for how long', async () => {
    showAt(12, 300);
    await pauseFor(4500);

    const pause = { start: 12.3, duration: 4.5 };
    expect(component.flow_profile_raw.pauses).toEqual([pause]);
    expect(hand.chart.pauses).toEqual([pause]);
  });

  it('takes whole seconds when the brew records no milliseconds', async () => {
    create({ brew_milliseconds: false });
    showAt(12, 300);
    await pauseFor(2000);
    // A drip tapped in second 12 after the resume lies after the pause.
    expect(component.flow_profile_raw.pauses).toEqual([
      { start: 11.999, duration: 2 },
    ]);
  });

  it('keeps a whole-second mark set before the pause in its second before it', async () => {
    create({ brew_milliseconds: false });
    showAt(12);
    brew.coffee_first_drip_time = 12;
    await pauseFor(2000);
    expect(component.flow_profile_raw.pauses).toEqual([
      { start: 12, duration: 2 },
    ]);
  });

  it('keeps no pause for a timer that was not running or never resumes', async () => {
    hand.run.enter({ phase: 'before' });
    await pauseFor(0, 'flowEnded');
    expect(component.flow_profile_raw.pauses).toBeUndefined();

    await component.timerPaused('button');
    expect(component.flow_profile_raw.pauses).toBeUndefined();
  });

  it('ends the wait for a machine also in the graph of an older brew, whose file lacks the second weight', async () => {
    hand.run.parts.recorder.load({ weight: [] } as BrewFlow);
    hand.run.enter({ phase: 'waiting', for: 'machine' });

    await expectAsync(component.timerPaused('button')).toBeResolved();
    expect(component.awaitsShot()).toBeFalse();
  });

  it('goes on also in the graph of an older brew, whose file lacks the pressure', async () => {
    hand.run.parts.recorder.load({ weight: [] } as BrewFlow);
    await expectAsync(component.timerResumed('button')).toBeResolved();
  });

  it('drops the pauses of the run before on reset, also without samples', async () => {
    await component.timerPaused('button');
    await component.timerResumed('button');
    await component.timerReset();
    expect(component.flow_profile_raw.pauses).toBeUndefined();
    expect(hand.chart.pauses).toEqual([]);
  });
});
