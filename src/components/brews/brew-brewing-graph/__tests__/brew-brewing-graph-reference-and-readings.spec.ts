import {
  linkScale,
  SayingScale,
} from '../../../../brew-session/__tests__/linked-scale';
import { Brew } from '../../../../classes/brew/brew';
import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { ReferenceGraph } from '../../../../classes/brew/referenceGraph';
import { REFERENCE_GRAPH_TYPE } from '../../../../enums/brews/referenceGraphType';
import { ReferenceChoiceSheetComponent } from '../../reference-choice/reference-choice-sheet.component';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { recorderWith } from './recorder-with';

const toFixedIfNecessary = (value: number, digits: number): number =>
  +Number(value).toFixed(digits);

describe('BrewBrewingGraphComponent reference graph', () => {
  let component: BrewBrewingGraphComponent;
  let data: Brew;
  let redrawGraph: jasmine.Spy;
  let loadReference: jasmine.Spy;
  let addGraph: jasmine.Spy;
  let answers: unknown[];
  let open: jasmine.Spy;

  beforeEach(() => {
    data = new Brew();
    data.config.uuid = 'now';
    redrawGraph = jasmine.createSpy('redrawGraph');
    loadReference = jasmine.createSpy('loadReference').and.resolveTo(true);
    addGraph = jasmine.createSpy('addGraph').and.resolveTo();
    answers = [];
    open = spyOn(ReferenceChoiceSheetComponent, 'open').and.callFake(() =>
      Promise.resolve(answers.shift() as undefined),
    );
    component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype),
      {
        data,
        redrawGraph,
        loadReference,
        modalController: {},
        platform: { is: () => false },
        uiGraphHelper: { addGraph },
        flowReader: {
          referencePath: (reference: { uuid: string }) =>
            `graphs/${reference.uuid}.json`,
        },
      },
    ) as BrewBrewingGraphComponent;
  });

  it('takes a saved graph as the reference at once', async () => {
    answers = [{ role: 'chosen', key: 'graph:graph-1', name: 'Turbo' }];

    await component.chooseGraphToSetAsReference();

    expect(loadReference).toHaveBeenCalledOnceWith('graphs/graph-1.json');
    expect(data.reference_flow_profile.type).toBe(REFERENCE_GRAPH_TYPE.GRAPH);
    expect(data.reference_flow_profile.uuid).toBe('graph-1');
    expect(redrawGraph).toHaveBeenCalledTimes(1);
  });

  it('opens the choice with the reference saved and the brew for the suggestions', async () => {
    data.reference_flow_profile = Object.assign(new ReferenceGraph(), {
      type: REFERENCE_GRAPH_TYPE.BREW,
      uuid: 'brew-1',
    });

    await component.chooseGraphToSetAsReference();

    expect(open.calls.mostRecent().args[2]).toEqual(
      jasmine.objectContaining({
        current: 'brew:brew-1',
        for: jasmine.objectContaining({ uuid: 'now' }),
      }),
    );
  });

  it('keeps the reference when the chosen graph cannot be read', async () => {
    const before = data.reference_flow_profile;
    loadReference.and.resolveTo(false);
    answers = [{ role: 'chosen', key: 'graph:graph-1', name: 'Turbo' }];

    await component.chooseGraphToSetAsReference();

    expect(data.reference_flow_profile).toBe(before);
    expect(redrawGraph).not.toHaveBeenCalled();
  });

  it('removes the reference with "None"', async () => {
    data.reference_flow_profile = Object.assign(new ReferenceGraph(), {
      type: REFERENCE_GRAPH_TYPE.BREW,
      uuid: 'brew-1',
    });
    answers = [{ role: 'chosen', key: 'none', name: '' }];

    await component.chooseGraphToSetAsReference();

    expect(data.reference_flow_profile).toEqual(new ReferenceGraph());
    expect(component.reference_profile_raw).toEqual(new BrewFlow());
    expect(redrawGraph).toHaveBeenCalledTimes(1);
  });

  it('opens the choice again after a curve was added', async () => {
    answers = [{ role: 'add' }, undefined];

    await component.chooseGraphToSetAsReference();

    expect(addGraph).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledTimes(2);
  });

  it('changes nothing when the choice is closed', async () => {
    const before = data.reference_flow_profile;

    await component.chooseGraphToSetAsReference();

    expect(data.reference_flow_profile).toBe(before);
    expect(redrawGraph).not.toHaveBeenCalled();
  });
});

/** The live tiles read the scale and the flow, and show 0 while nothing comes. */
describe('BrewBrewingGraphComponent live readings', () => {
  let component: BrewBrewingGraphComponent;

  beforeEach(() => {
    component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype),
      {
        ...recorderWith(),
        uiHelper: { toFixedIfNecessary },
        scaleLink: linkScale(null).link,
      },
    ) as BrewBrewingGraphComponent;
  });

  it('reads the weight of the scale with one decimal', () => {
    const scale = new SayingScale();
    Object.assign(component, { scaleLink: linkScale(scale).link });
    scale.weigh(18.34);

    expect(component.getActualScaleWeight()).toBe(18.3);
  });

  it('reads 0 g without a scale', () => {
    expect(component.getActualScaleWeight()).toBe(0);
  });

  it('reads the latest flow of both series with two decimals', () => {
    component.flow_profile_raw.realtimeFlow.push(
      { flow_value: 1 } as never,
      { flow_value: 2.346 } as never,
    );
    component.flow_profile_raw.realtimeFlowSecond.push({
      flow_value: 0.504,
    } as never);

    expect(component.getActualSmoothedWeightPerSecond()).toBe(2.35);
    expect(component.getActualSmoothedWeightSecondPerSecond()).toBe(0.5);
  });

  it('reads no flow before the first value', () => {
    expect(component.getActualSmoothedWeightPerSecond()).toBe(0);
    expect(component.getActualSmoothedWeightSecondPerSecond()).toBe(0);
  });
});
