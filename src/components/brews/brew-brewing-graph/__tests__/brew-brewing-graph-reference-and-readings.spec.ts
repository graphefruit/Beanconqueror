import { Brew } from '../../../../classes/brew/brew';
import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { ReferenceGraph } from '../../../../classes/brew/referenceGraph';
import { REFERENCE_GRAPH_TYPE } from '../../../../enums/brews/referenceGraphType';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';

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
