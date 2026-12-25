import { SayingScale } from '../../../../brew-session/__tests__/linked-scale';
import { SessionByHand } from '../../../../brew-session/__tests__/session-by-hand';
import { BREW_FORM, STORED_BREW } from '../../../../brew-session/brew-modes';
import { Brew } from '../../../../classes/brew/brew';
import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { useRunningClock } from '../../../../test-utils/fake-clock';
import type { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { formOf } from './form-of';
import { graphOn } from './graph-on';

describe('BrewBrewingGraphComponent reset while editing', () => {
  useRunningClock();

  const STORED_PATH = 'brews/brew-1_flow_profile.json';
  let hand: SessionByHand;
  let component: BrewBrewingGraphComponent;
  let uiFileHelper: jasmine.SpyObj<any>;
  let readReference: jasmine.Spy;
  let redrawGraph: jasmine.Spy;

  function recordedFlow(): BrewFlow {
    const flow = new BrewFlow();
    flow.weight.push({ actual_weight: 12 } as any);
    return flow;
  }

  beforeEach(() => {
    uiFileHelper = jasmine.createSpyObj('UIFileHelper', [
      'deleteInternalFile',
      'replaceInternalFileFromText',
    ]);
    uiFileHelper.deleteInternalFile.and.resolveTo();
    open(STORED_PATH);
  });

  afterEach(() => hand.run.dispose());

  /** The graph of a brew with that file, or of a new one without any. */
  function open(flow_profile: string): void {
    hand?.run.dispose();
    hand = new SessionByHand({ mode: flow_profile ? STORED_BREW : BREW_FORM });
    hand.run.parts.recorder.load(recordedFlow());
    const data = new Brew();
    data.config.uuid = 'brew-1';
    data.flow_profile = flow_profile;
    component = graphOn(hand, {
      isEdit: flow_profile !== '',
      data,
      uiFileHelper,
      bleManager: { getScale: () => hand.devices.scale() },
      brewComponent: formOf(data),
      uiAlert: jasmine.createSpyObj('UIAlert', {
        showLoadingSpinner: Promise.resolve(),
        hideLoadingSpinner: Promise.resolve(),
      }),
    });
    spyOn(component, 'attachToTextToSpeechChange').and.stub();
    redrawGraph = spyOn(component, 'redrawGraph').and.stub();
    readReference = spyOn<any>(
      component,
      'readReferenceFlowProfile',
    ).and.resolveTo();
  }

  it('keeps the stored file when a connected scale resets the graph', async () => {
    hand.connect(new SayingScale());

    await component.timerReset();

    expect(uiFileHelper.deleteInternalFile).not.toHaveBeenCalled();
    expect(uiFileHelper.replaceInternalFileFromText).not.toHaveBeenCalled();
    // The form no longer refers to the graph, so saving removes it.
    expect(component.data.flow_profile).toBe('');
    expect(component.flow_profile_raw).toEqual(new BrewFlow());
    expect(redrawGraph).toHaveBeenCalledOnceWith();
    expect(component.hasFlowProfile()).toBeFalse();
  });

  it('keeps file and reference when nothing is connected', async () => {
    await component.timerReset();

    expect(uiFileHelper.deleteInternalFile).not.toHaveBeenCalled();
    expect(component.data.flow_profile).toBe(STORED_PATH);
    expect(component.flow_profile_raw).toEqual(new BrewFlow());
  });

  it('leaves a new brew without a file untouched', async () => {
    open('');
    hand.connect(new SayingScale());

    await component.timerReset();

    expect(uiFileHelper.deleteInternalFile).not.toHaveBeenCalled();
    expect(component.data.flow_profile).toBe('');
    expect(readReference).not.toHaveBeenCalled();
  });
});
