import { BrewBrewingGraphComponent } from '../../brew-brewing-graph/brew-brewing-graph.component';
import { BrewBrewingComponent } from '../brew-brewing.component';

describe('BrewBrewingComponent graph devices following the method', () => {
  type Follow = (now: {
    graph: BrewBrewingGraphComponent | undefined;
    espresso: boolean;
  }) => void;

  let instance: jasmine.Spy;
  let preparationChanged: jasmine.Spy;

  function graphSpy(): BrewBrewingGraphComponent {
    instance = jasmine.createSpy('instance').and.resolveTo();
    preparationChanged = jasmine
      .createSpy('preparationChanged')
      .and.resolveTo();
    return {
      instance,
      preparationChanged,
    } as unknown as BrewBrewingGraphComponent;
  }

  function brewing(
    connected: { graph: BrewBrewingGraphComponent; espresso: boolean } | null,
  ): Follow {
    const component = Object.assign(
      Object.create(BrewBrewingComponent.prototype),
      { graphDevices: connected ?? undefined },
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

    expect(preparationChanged).toHaveBeenCalledTimes(1);
    expect(instance).not.toHaveBeenCalled();
  });

  it('switches back when espresso becomes filter', () => {
    const graph = graphSpy();
    const follow = brewing({ graph, espresso: true });

    follow({ graph, espresso: false });

    expect(preparationChanged).toHaveBeenCalledTimes(1);
  });

  it('connects the graph that the previous method hid', () => {
    const graph = graphSpy();
    const follow = brewing({ graph: undefined, espresso: false });

    follow({ graph: undefined, espresso: true });
    follow({ graph, espresso: true });

    expect(instance).toHaveBeenCalledTimes(1);
    expect(preparationChanged).not.toHaveBeenCalled();
  });

  it('waits for the form to connect the devices on opening', () => {
    const graph = graphSpy();
    const follow = brewing(null);

    follow({ graph, espresso: true });

    expect(instance).not.toHaveBeenCalled();
    expect(preparationChanged).not.toHaveBeenCalled();
  });
});
