import { Brew } from '../../../../classes/brew/brew';
import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { ReferenceGraph } from '../../../../classes/brew/referenceGraph';
import { REFERENCE_GRAPH_TYPE } from '../../../../enums/brews/referenceGraphType';
import { ReferenceChoiceSheetComponent } from '../../reference-choice/reference-choice-sheet.component';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';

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
