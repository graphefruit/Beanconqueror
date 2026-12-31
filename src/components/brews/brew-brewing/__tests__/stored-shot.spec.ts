import { SessionByHand } from '../../../../brew-session/__tests__/session-by-hand';
import { STORED_BREW } from '../../../../brew-session/brew-modes';
import type { Shot } from '../../../../brew-session/brew-session';
import { Brew } from '../../../../classes/brew/brew';
import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { MeticulousDevice } from '../../../../classes/preparationDevice/meticulous/meticulousDevice';
import { flowWithMetric } from '../../brew-brewing-graph/__tests__/flow-with-metric';
import { loadStoredShot } from '../stored-shot';

/** A Meticulous shot stored before its samples had brew times. */
function legacyMeticulousFlow(): BrewFlow {
  const flow = MeticulousDevice.returnBrewFlowForShotData(
    [100, 1350, 30125].map((time, index) => ({
      time,
      shot: { weight: index * 12, pressure: 9, gravimetric_flow: 2 },
    })),
  );
  for (const samples of [flow.weight, flow.pressureFlow, flow.realtimeFlow]) {
    samples.forEach((sample) => (sample.brew_time = ''));
  }
  return flow;
}

const STORED_GRAPH = 'brews/brew-1_flow_profile.json';

describe('loadStoredShot', () => {
  let hand: SessionByHand;
  let brew: Brew;
  let read: jasmine.Spy<(path: string) => Promise<BrewFlow | null>>;
  let showErrorToast: jasmine.Spy;

  beforeEach(() => {
    hand = new SessionByHand({ mode: STORED_BREW });
    brew = new Brew();
    brew.config.uuid = 'brew-1';
    brew.flow_profile = STORED_GRAPH;
    read = jasmine.createSpy('read').and.resolveTo(flowWithMetric());
    showErrorToast = jasmine.createSpy('showErrorToast').and.resolveTo();
  });

  afterEach(() => hand.run.dispose());

  const load = () =>
    loadStoredShot(brew, hand.run, {
      flowReader: { read },
      uiToast: { showErrorToast },
    });
  const recorded = () => hand.run.shotSoFar().flow;

  for (const [name, stored] of [
    ['a brew with custom metrics', flowWithMetric()],
    ['a legacy Meticulous shot', legacyMeticulousFlow()],
  ] as const) {
    it(`leaves the graph of ${name} as it is in its file, so that it is saved unchanged`, async () => {
      const file = JSON.stringify(stored);
      read.and.resolveTo(JSON.parse(file) as BrewFlow);

      await load();

      expect(read).toHaveBeenCalledOnceWith(STORED_GRAPH);
      expect(hand.chart.length('weight')).toBe(stored.weight.length);
      expect(hand.run.hasData()).toBeTrue();
      expect(JSON.stringify(recorded())).toBe(file);
    });
  }

  for (const file of [STORED_GRAPH, '']) {
    it(`is of a brew that is over, ${file ? 'with' : 'also without'} a graph, and has the time of its field by then`, async () => {
      Object.assign(brew, { flow_profile: file, brew_time: 30 });

      const isLoaded = load();
      if (file) {
        brew.brew_time = 25;
      }
      await isLoaded;

      expect(hand.run.state()).toEqual({
        phase: 'done',
        shot: jasmine.objectContaining({
          measured: { time: { seconds: file ? 25 : 30, milliseconds: 0 } },
          stoppedBy: null,
        }) as unknown as Shot,
      });
    });
  }

  it('reports a graph that cannot be read and keeps it out of the save', async () => {
    read.and.resolveTo(null);

    await load();

    expect(showErrorToast).toHaveBeenCalledOnceWith('BREW_GRAPH_NOT_READ');
    expect(recorded()).toEqual(new BrewFlow());
    expect(hand.run.hasData()).toBeFalse();
  });

  it('asks for no graph where the brew has none, and says nothing', async () => {
    brew.flow_profile = '';
    await load();
    expect(read).not.toHaveBeenCalled();
    expect(showErrorToast).not.toHaveBeenCalled();
  });
});
