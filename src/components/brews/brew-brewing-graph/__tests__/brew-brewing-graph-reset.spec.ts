import { SayingScale } from '../../../../brew-session/__tests__/linked-scale';
import { SessionByHand } from '../../../../brew-session/__tests__/session-by-hand';
import { BREW_FORM, STORED_BREW } from '../../../../brew-session/brew-modes';
import { Brew } from '../../../../classes/brew/brew';
import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { useRunningClock } from '../../../../test-utils/fake-clock';
import type { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { graphOn } from './graph-on';

/** What is thrown away is in the specs of the session, and what the form does with its brew in its own. */
describe('BrewBrewingGraphComponent once its brew was thrown away', () => {
  useRunningClock();

  let hand: SessionByHand;
  let readReference: jasmine.Spy;
  let redrawGraph: jasmine.Spy;

  afterEach(() => hand.run.dispose());

  /** The graph of a stored brew, or of a new one. */
  function open(isEdit: boolean): void {
    hand = new SessionByHand({ mode: isEdit ? STORED_BREW : BREW_FORM });
    const flow = new BrewFlow();
    flow.weight.push({ actual_weight: 12 } as never);
    hand.run.load({ measured: {}, flow });
    const component = graphOn(hand, { isEdit, data: new Brew() });
    spyOn(component, 'attachToTextToSpeechChange').and.stub();
    redrawGraph = spyOn(component, 'redrawGraph').and.stub();
    readReference = spyOn(
      component as BrewBrewingGraphComponent & {
        readReferenceFlowProfile(brew: Brew): Promise<void>;
      },
      'readReferenceFlowProfile',
    ).and.resolveTo();
  }

  it('is drawn anew once, for a stored brew with the graph to compare with', async () => {
    open(true);
    hand.connect(new SayingScale());

    await hand.run.reset();

    expect(readReference).toHaveBeenCalledTimes(1);
    expect(redrawGraph).toHaveBeenCalledOnceWith();
    expect(readReference).toHaveBeenCalledBefore(redrawGraph);
  });

  it('keeps the graph to compare with of a new brew, which is stored nowhere yet', async () => {
    open(false);
    hand.connect(new SayingScale());

    await hand.run.reset();

    expect(readReference).not.toHaveBeenCalled();
    expect(redrawGraph).toHaveBeenCalledTimes(1);
  });
});
