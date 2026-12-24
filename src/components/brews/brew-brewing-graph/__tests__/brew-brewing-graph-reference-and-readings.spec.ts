import { signal } from '@angular/core';

import {
  linkScale,
  SayingScale,
} from '../../../../brew-session/__tests__/linked-scale';
import { Brew } from '../../../../classes/brew/brew';
import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { ReferenceGraph } from '../../../../classes/brew/referenceGraph';
import { REFERENCE_GRAPH_TYPE } from '../../../../enums/brews/referenceGraphType';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { recorderWith } from './recorder-with';

const toFixedIfNecessary = (value: number, digits: number): number =>
  +Number(value).toFixed(digits);

describe('BrewBrewingGraphComponent reference graph', () => {
  let component: BrewBrewingGraphComponent;
  let data: Brew;
  let redrawGraph: jasmine.Spy;
  let loadReference: jasmine.Spy;
  let chosen: unknown;

  beforeEach(() => {
    data = new Brew();
    redrawGraph = jasmine.createSpy('redrawGraph');
    loadReference = jasmine.createSpy('loadReference').and.resolveTo(true);
    chosen = undefined;
    component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype),
      {
        data,
        redrawGraph,
        loadReference,
        seriesDefs: signal([]),
        hiddenSeries: signal(new Set()),
        modalController: {
          create: () =>
            Promise.resolve({
              present: () => Promise.resolve(),
              onWillDismiss: () => Promise.resolve({ data: chosen }),
            }),
        },
      },
    ) as BrewBrewingGraphComponent;
  });

  it('takes a saved graph as the reference', async () => {
    chosen = {
      graph: { config: { uuid: 'graph-1' }, flow_profile: 'graph-1.json' },
    };

    await component.chooseGraphToSetAsReference();

    expect(loadReference).toHaveBeenCalledOnceWith('graph-1.json');
    expect(data.reference_flow_profile.type).toBe(REFERENCE_GRAPH_TYPE.GRAPH);
    expect(data.reference_flow_profile.uuid).toBe('graph-1');
    expect(redrawGraph).toHaveBeenCalledTimes(1);
  });

  it('keeps the reference when the chosen graph cannot be read', async () => {
    const before = data.reference_flow_profile;
    loadReference.and.resolveTo(false);
    chosen = {
      graph: { config: { uuid: 'graph-1' }, flow_profile: 'graph-1.json' },
    };

    await component.chooseGraphToSetAsReference();

    expect(data.reference_flow_profile).toBe(before);
    expect(redrawGraph).not.toHaveBeenCalled();
  });

  it('removes the reference', async () => {
    data.reference_flow_profile = Object.assign(new ReferenceGraph(), {
      type: REFERENCE_GRAPH_TYPE.BREW,
      uuid: 'brew-1',
    });
    chosen = { reset: true };

    await component.chooseGraphToSetAsReference();

    expect(data.reference_flow_profile).toEqual(new ReferenceGraph());
    expect(component.reference_profile_raw).toEqual(new BrewFlow());
    expect(redrawGraph).toHaveBeenCalledTimes(1);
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
