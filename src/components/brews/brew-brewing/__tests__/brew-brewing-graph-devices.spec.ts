import { BrewBrewingGraphComponent } from '../../brew-brewing-graph/brew-brewing-graph.component';
import { BrewBrewingComponent } from '../brew-brewing.component';

describe('BrewBrewingComponent graph devices following the method', () => {
  type Follow = (now: {
    graph: BrewBrewingGraphComponent | undefined;
    espresso: boolean;
  }) => void;

  let opens: jasmine.Spy;
  let redrawUnlessRuns: jasmine.Spy;

  beforeEach(() => (opens = jasmine.createSpy('openBrew').and.resolveTo()));

  function graphSpy(): BrewBrewingGraphComponent {
    redrawUnlessRuns = jasmine.createSpy('redrawUnlessRuns');
    return { redrawUnlessRuns } as unknown as BrewBrewingGraphComponent;
  }

  function brewing(
    connected: { graph: BrewBrewingGraphComponent; espresso: boolean } | null,
  ): Follow {
    const component = Object.assign(
      Object.create(BrewBrewingComponent.prototype),
      { graphDevices: connected ?? undefined, openBrew: opens },
    ) as BrewBrewingComponent;
    return (now) => {
      component['followGraphDevices'](now);
    };
  }

  it('switches the pressure sensor when filter becomes espresso', () => {
    const graph = graphSpy();
    const follow = brewing({ graph, espresso: false });

    follow({ graph, espresso: true });
    // Rendering again with the same method changes nothing more.
    follow({ graph, espresso: true });

    expect(redrawUnlessRuns).toHaveBeenCalledTimes(1);
    expect(opens).not.toHaveBeenCalled();
  });

  it('switches back when espresso becomes filter', () => {
    const graph = graphSpy();
    const follow = brewing({ graph, espresso: true });

    follow({ graph, espresso: false });

    expect(redrawUnlessRuns).toHaveBeenCalledTimes(1);
  });

  it('connects the graph that the previous method hid', () => {
    const graph = graphSpy();
    const follow = brewing({ graph: undefined, espresso: false });

    follow({ graph: undefined, espresso: true });
    follow({ graph, espresso: true });

    expect(opens).toHaveBeenCalledOnceWith(graph);
    expect(redrawUnlessRuns).not.toHaveBeenCalled();
  });

  it('waits for the form to connect the devices on opening', () => {
    const graph = graphSpy();
    const follow = brewing(null);

    follow({ graph, espresso: true });

    expect(opens).not.toHaveBeenCalled();
    expect(redrawUnlessRuns).not.toHaveBeenCalled();
  });
});
